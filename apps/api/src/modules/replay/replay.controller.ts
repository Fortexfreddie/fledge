import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { commandDigest } from '../../platform/command-digest';
import { ApiErrorResponse } from '../../platform/api-error-response';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { Clock } from '../trading/runtime';
import { quoteReplayBuy, replayBuyAmountSchema, replayPortfolio, replayTerms } from './lesson-math';
import { rayReplayDates, rayReplaySource } from './ray-market';
import { replayCreatedResponse, replayLessonResponse, replayPreviewResponse, replaySessionResponse, type ReplaySessionView } from './replay-responses';
import { ReplaySourceService } from './replay-source.service';
import { applyReplayAction, decisionDate, lessonId, lessonView, replayActionSchema, type ReplayAction } from './replay-workflow';
import { ReplayStore } from './replay.store';

const empty = z.strictObject({});
const previewQuery = z.strictObject({ date: z.enum(rayReplayDates), amountUsd: replayBuyAmountSchema });
const sessionResponse = openApiSchema(replaySessionResponse);
const missingSession = 'REPLAY_NOT_FOUND for an unknown, invalid or expired session ID, or a missing or unrelated role token.';
const persistenceUnavailable = 'DATABASE_UNAVAILABLE when replay persistence is unavailable.';

function roleToken(authorization?: string): string {
  return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1] ?? '';
}

function view({ session, role }: Awaited<ReturnType<ReplayStore['read']>>): ReplaySessionView {
  return { id: session.id, expiresAt: session.expiresAt, ...lessonView(session.state, role, session.version) };
}

@ApiTags('Historical RAY concentration lesson')
@ApiErrorResponse(403, 'ORIGIN_NOT_ALLOWED when the browser origin is outside the allowlist.')
@ApiErrorResponse(429, 'RATE_LIMITED when the request rate limit is reached.')
@Controller('api/v1/replay')
export class ReplayController {
  constructor(private readonly store: ReplayStore, private readonly market: ReplaySourceService, private readonly clock: Clock) {}

  @Get('lesson')
  @ApiOperation({ summary: 'Two completed RAY/USDC daily candles and a fictional starting portfolio' })
  @ApiOkResponse({ description: 'Both dated observations, provenance and verification status. Recorded observations remain available when the provider is unavailable.', schema: openApiSchema(replayLessonResponse) })
  @ApiErrorResponse(400, 'VALIDATION_ERROR for unexpected query fields.')
  async lesson(@Query(new ZodPipe(empty)) _query: unknown) {
    const { candles, delivery, verification, checkedAt } = await this.market.load();
    return {
      lessonId, mode: rayReplaySource.mode, title: 'How much more RAY fits?', decisionDate,
      terms: replayTerms, suggestedBuyUsd: '5.00', modeledFeesAndSlippage: false,
      source: rayReplaySource, marketData: { delivery, verification, checkedAt },
      observations: candles.map((candle) => ({ ...candle, portfolio: replayPortfolio(candle.date) }))
    };
  }

  @Get('preview')
  @ApiOperation({ summary: 'Reprice the opening holding and preview an editable practice buy for either close' })
  @ApiQuery({ name: 'date', enum: [...rayReplayDates] })
  @ApiQuery({ name: 'amountUsd', type: String, example: '5.00', description: 'Positive USD amount in whole cents, from 0.01 through 1000000.00.' })
  @ApiOkResponse({ description: 'An allowed buy and an allocation-blocked buy both include a projected portfolio. An unaffordable buy has reason INSUFFICIENT_CASH and a null projection. Previews never execute an order.', schema: openApiSchema(replayPreviewResponse) })
  @ApiErrorResponse(400, 'VALIDATION_ERROR for an unknown date, an invalid amount or unexpected query fields.')
  preview(@Query(new ZodPipe(previewQuery)) query: z.infer<typeof previewQuery>) {
    return quoteReplayBuy(query.date, query.amountUsd);
  }

  @Post('sessions')
  @ApiOperation({ summary: 'Start one fictional two-role walkthrough and return its two access tokens once' })
  @ApiBody({ schema: openApiSchema(empty) })
  @ApiCreatedResponse({ description: 'Initial learner view with its two session-specific role tokens, returned once.', schema: openApiSchema(replayCreatedResponse) })
  @ApiErrorResponse(400, 'Invalid JSON or fields in the required empty object.')
  @ApiErrorResponse(409, 'RETRY_REQUIRED when a database transaction times out or conflicts.')
  @ApiErrorResponse(413, 'PAYLOAD_TOO_LARGE when the request body exceeds the server limit.')
  @ApiErrorResponse(415, 'UNSUPPORTED_MEDIA_TYPE for unsupported request content types.')
  @ApiErrorResponse(503, persistenceUnavailable)
  async create(@Body(new ZodPipe(empty)) _body: unknown) {
    const { session, learnerToken, guardianToken } = await this.store.create();
    return { session: view({ session, role: 'learner' }), learnerToken, guardianToken };
  }

  @Get('sessions/:id')
  @ApiBearerAuth('replayRole')
  @ApiOperation({ summary: 'Read the current walkthrough from the perspective of the supplied role' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Session view for the token holder. Only the learner view includes privateContent.', schema: sessionResponse })
  @ApiErrorResponse(404, missingSession)
  @ApiErrorResponse(409, 'RETRY_REQUIRED when the database read times out.')
  @ApiErrorResponse(503, persistenceUnavailable)
  async get(@Param('id') id: string, @Headers('authorization') authorization?: string) {
    return view(await this.store.read(id, roleToken(authorization)));
  }

  @Post('sessions/:id/actions')
  @HttpCode(200)
  @ApiBearerAuth('replayRole')
  @ApiOperation({ summary: 'Make a learner decision or answer a pending request as its fictional guardian' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ schema: openApiSchema(replayActionSchema) })
  @ApiOkResponse({ description: 'Updated session view for this role. An identical retry of its latest committed action returns the same result.', schema: sessionResponse })
  @ApiErrorResponse(400, 'Invalid JSON, action type, expected version or action fields.')
  @ApiErrorResponse(403, 'REPLAY_ROLE_REQUIRED for an action belonging to the other role. ORIGIN_NOT_ALLOWED for a disallowed browser origin.')
  @ApiErrorResponse(404, missingSession)
  @ApiErrorResponse(409, 'REPLAY_CHANGED requires a refresh. A completed lesson, changed quote, request or exception status, insufficient funds or a busy database can also prevent the action.')
  @ApiErrorResponse(413, 'PAYLOAD_TOO_LARGE when the request body exceeds the server limit.')
  @ApiErrorResponse(415, 'UNSUPPORTED_MEDIA_TYPE for unsupported request content types.')
  @ApiErrorResponse(503, persistenceUnavailable)
  async act(@Param('id') id: string, @Body(new ZodPipe(replayActionSchema)) action: ReplayAction, @Headers('authorization') authorization?: string) {
    const result = await this.store.apply(id, roleToken(authorization), action.expectedVersion, commandDigest(action),
      (state, role) => applyReplayAction(state, role, action, this.clock.now()));
    return view(result);
  }
}
