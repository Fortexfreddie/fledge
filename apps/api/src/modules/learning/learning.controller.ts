import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  learningActionResponseSchema, learningAttemptActionSchema, learningAttemptResponseSchema, learningCourseQuerySchema,
  learningCourseResponseSchema, learningHomeResponseSchema, learningNotebookActionResponseSchema, learningNotebookActionSchema,
  learningNotebookQuerySchema, learningNotebookResponseSchema, learningPreferencesResponseSchema, learningPreferencesSchema,
  learningSampleCheckSchema, learningSampleResponseSchema, opaqueId, startLearningAttemptSchema,
  learningCatalogSchema, guestCheckSchema, guestFeedbackSchema, replayAmount, comparisonLessonSchema, dailyObservationSchema, portfolioLearningSchema, learningCardSchema
} from '@fledge/contracts';
import { z } from 'zod';
import { ApiErrorResponse } from '../../platform/api-error-response';
import { Actor, OwnerGuard, type VerifiedActor } from '../../platform/identity';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { BrowserMutationGuard } from '../auth/security';
import { catalog, checkSample, getLearningCourse, guestCheck, checkChoice } from './content';
import { comparePools, MarketMissions, recordedMovement } from './market-missions';
import { ApiError } from '../../platform/errors';
import { chartCheckSchema, chartFeedbackSchema, type ChartCheck } from '@fledge/contracts';
import { MarketService } from '../market/market.service';
import { LearningService } from './learning.service';

const emptyQuery = new ZodPipe(z.strictObject({}));
const demo = recordedMovement();
const idempotency = { name: 'Idempotency-Key', required: true, description: '8–128 characters: letters, digits, underscore, dot, colon or hyphen. Retry the same logical command with the same key and JSON.' };

@ApiTags('Public learning')
@ApiErrorResponse(400, 'VALIDATION_ERROR for unsupported fields, or LEARNING_CHOICE_INVALID for an option outside the sample question.')
@ApiErrorResponse(404, 'LEARNING_CONTENT_NOT_FOUND for an unknown content version or non-sample question.')
@Controller('api/v1/learning')
export class PublicLearningController {
  constructor(private readonly market: MarketMissions, private readonly markets: MarketService) {}

  @Get('market/chart/check')
  @ApiOkResponse({ schema: openApiSchema(chartFeedbackSchema) })
  chartCheck(@Query(new ZodPipe(chartCheckSchema)) query: ChartCheck) {
    return chartFeedbackSchema.parse(this.markets.studies.check(query));
  }

  @Get('market/movement')
  @ApiOkResponse({ schema: openApiSchema(z.array(learningCardSchema)) })
  movement(@Query(emptyQuery) _query: unknown) { return demo.cards; }

  @Get('market/movement/check')
  @ApiOkResponse({ schema: openApiSchema(guestFeedbackSchema) })
  movementCheck(@Query(new ZodPipe(guestCheckSchema)) input: z.infer<typeof guestCheckSchema>) {
    const item = demo.questions.find(q => q.question.id === input.questionId);
    if (!item || input.contentVersion !== demo.contentVersion || input.activityId !== demo.activityId) throw new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'Unknown example.');
    return guestFeedbackSchema.parse({ ...(input.choiceId ? checkChoice(item, input.choiceId) : { correct: null, feedback: item.hint }), xpAwarded: 0, persistent: false });
  }

  @Get('catalog')
  @ApiOkResponse({ schema: openApiSchema(learningCatalogSchema) })
  catalog(@Query(emptyQuery) _query: unknown) { return catalog; }

  // Public, stateless, closed answer vocabulary. No cookies, notebook text or account writes.
  @Get('practice')
  @ApiOkResponse({ schema: openApiSchema(guestFeedbackSchema) })
  practice(@Query(new ZodPipe(guestCheckSchema)) input: z.infer<typeof guestCheckSchema>) {
    return guestFeedbackSchema.parse(guestCheck(input.contentVersion, input.activityId, input.questionId, input.choiceId));
  }

  @Get('market/two-pools-v1')
  @ApiOkResponse({ schema: openApiSchema(comparisonLessonSchema) })
  comparison(@Query(new ZodPipe(z.strictObject({ amountUsd: replayAmount.optional() }))) query: { amountUsd?: string }) {
    return comparePools(query.amountUsd);
  }

  @Get('market/daily')
  @ApiOkResponse({ schema: openApiSchema(dailyObservationSchema) })
  daily(@Query(emptyQuery) _query: unknown) { return this.market.open(); }

  @Get('market/daily/check')
  @ApiOkResponse({ schema: openApiSchema(guestFeedbackSchema) })
  dailyCheck(@Query(new ZodPipe(z.strictObject({ ticket: z.uuid(), choice: z.uuid() }))) query: { ticket: string; choice: string }) {
    return guestFeedbackSchema.parse(this.market.grade(query.ticket, query.choice));
  }

  @Get('course')
  @ApiOperation({ summary: 'One version of a published course; no answer keys or learner data' })
  @ApiOkResponse({ schema: openApiSchema(learningCourseResponseSchema) })
  course(@Query(new ZodPipe(learningCourseQuerySchema)) query: z.infer<typeof learningCourseQuerySchema>) {
    return getLearningCourse(query.contentVersion);
  }

  @Post('sample/check')
  @HttpCode(200)
  @UseGuards(BrowserMutationGuard)
  @ApiOperation({ summary: 'Try the public double-spend question; feedback only, with zero persistent XP and no database requirement' })
  @ApiBody({ schema: openApiSchema(learningSampleCheckSchema) })
  @ApiOkResponse({ schema: openApiSchema(learningSampleResponseSchema) })
  @ApiErrorResponse(403, 'An allowed same-site Origin is required.')
  @ApiErrorResponse(415, 'Send this stateless browser mutation as application/json.')
  sample(@Body(new ZodPipe(learningSampleCheckSchema)) body: z.infer<typeof learningSampleCheckSchema>, @Query(emptyQuery) _query: unknown) {
    return learningSampleResponseSchema.parse(checkSample(body.contentVersion, body.questionId, body.choiceId));
  }
}

@ApiTags('Private daily learning')
@ApiCookieAuth('session')
@UseGuards(OwnerGuard)
@ApiErrorResponse(400, 'VALIDATION_ERROR for unsupported body/query fields, IDs, versions, keys or time zones.')
@ApiErrorResponse(401, 'AUTH_REQUIRED when the account session is missing, expired or revoked.')
@ApiErrorResponse(403, 'An allowed same-site Origin and JSON are required for mutations. Family links never authorize private learning reads.')
@ApiErrorResponse(404, 'The requested learning content, owned attempt or notebook entry was not found.')
@ApiErrorResponse(409, 'Refresh changed attempts/notes; conflicting idempotency keys, not-due reviews, expired quick challenges and a locked time zone are rejected.')
@ApiErrorResponse(413, 'The request exceeds the supported body size.')
@ApiErrorResponse(415, 'Send mutations as application/json.')
@ApiErrorResponse(429, 'The general or account request rate limit was reached.')
@ApiErrorResponse(503, 'Persistence is unavailable.')
@Controller('api/v1/learning')
export class LearningController {
  constructor(private readonly learning: LearningService) {}

  @Get('portfolio')
  @ApiOkResponse({ schema: openApiSchema(portfolioLearningSchema) })
  portfolio(@Actor() actor: VerifiedActor, @Query(emptyQuery) _query: unknown) { return this.learning.portfolio(actor.accountId); }

  @Get('home')
  @ApiOperation({ summary: 'Your story, resume point, private progress, server XP, due reviews, learning streak and wins' })
  @ApiOkResponse({ schema: openApiSchema(learningHomeResponseSchema) })
  home(@Actor() actor: VerifiedActor, @Query(emptyQuery) _query: unknown) { return this.learning.home(actor.accountId); }

  @Patch('preferences')
  @ApiHeader(idempotency)
  @ApiOperation({ summary: 'Choose an IANA time zone before the first credited learning day; UTC is the default' })
  @ApiBody({ schema: openApiSchema(learningPreferencesSchema) })
  @ApiOkResponse({ schema: openApiSchema(learningPreferencesResponseSchema) })
  preferences(@Actor() actor: VerifiedActor, @Body(new ZodPipe(learningPreferencesSchema)) body: unknown, @Headers('idempotency-key') key: string, @Query(emptyQuery) _query: unknown) {
    return this.learning.preferences(actor.accountId, body, key);
  }

  @Post('attempts')
  @HttpCode(200)
  @ApiHeader(idempotency)
  @ApiOperation({ summary: 'Start or resume a mission, challenge, due review, fresh quick challenge or notebook practice' })
  @ApiBody({ schema: openApiSchema(startLearningAttemptSchema) })
  @ApiOkResponse({ schema: openApiSchema(learningAttemptResponseSchema) })
  start(@Actor() actor: VerifiedActor, @Body(new ZodPipe(startLearningAttemptSchema)) body: unknown, @Headers('idempotency-key') key: string, @Query(emptyQuery) _query: unknown) {
    return this.learning.start(actor.accountId, body, key);
  }

  @Get('attempts/:id')
  @ApiOperation({ summary: 'Restore your pinned attempt with saved feedback; never returns answer keys' })
  @ApiOkResponse({ schema: openApiSchema(learningAttemptResponseSchema) })
  read(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Query(emptyQuery) _query: unknown) {
    return this.learning.read(actor.accountId, id);
  }

  @Post('attempts/:id/actions')
  @HttpCode(200)
  @ApiHeader(idempotency)
  @ApiOperation({ summary: 'Check an answer or request a hint; atomically save progress, unique XP and eligible daily credit' })
  @ApiBody({ schema: openApiSchema(learningAttemptActionSchema) })
  @ApiOkResponse({ schema: openApiSchema(learningActionResponseSchema) })
  act(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(learningAttemptActionSchema)) body: unknown, @Headers('idempotency-key') key: string, @Query(emptyQuery) _query: unknown) {
    return this.learning.act(actor.accountId, id, body, key);
  }

  @Get('notebook')
  @ApiOperation({ summary: 'Your private saved cards/discoveries and notes, ordered by itemId with bounded cursor pagination' })
  @ApiOkResponse({ schema: openApiSchema(learningNotebookResponseSchema) })
  notebook(@Actor() actor: VerifiedActor, @Query(new ZodPipe(learningNotebookQuerySchema)) query: unknown) {
    return this.learning.notebook(actor.accountId, query);
  }

  @Post('notebook/actions')
  @HttpCode(200)
  @ApiHeader(idempotency)
  @ApiOperation({ summary: 'Save/update/remove a private card note; no XP. Retries return the current entry and never resurrect a removed note' })
  @ApiBody({ schema: openApiSchema(learningNotebookActionSchema) })
  @ApiOkResponse({ schema: openApiSchema(learningNotebookActionResponseSchema) })
  notebookAction(@Actor() actor: VerifiedActor, @Body(new ZodPipe(learningNotebookActionSchema)) body: unknown, @Headers('idempotency-key') key: string, @Query(emptyQuery) _query: unknown) {
    return this.learning.notebookAction(actor.accountId, body, key);
  }
}
