import { Body, Controller, Get, Headers, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { confirmSchema, createRoundSchema, financialReceiptSchema, opaqueId, requestException, roundListQuerySchema, tradeCommandSchema } from '@fledge/contracts';
import { Actor, OwnerGuard, type VerifiedActor } from '../../platform/identity';
import { ApiError } from '../../platform/errors';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { TradingService } from './trading.service';
import { RoundsService } from '../rounds/rounds.service';

@ApiTags('Own solo practice — protected and live-policy gated')
@ApiCookieAuth('session')
@UseGuards(OwnerGuard)
@Controller('api/v1')
export class TradingController {
  constructor(private readonly trading: TradingService, private readonly rounds: RoundsService) {}
  @Post('family/requests')
  @ApiBody({ schema: openApiSchema(requestException) })
  ask(@Actor() actor: VerifiedActor, @Body(new ZodPipe(requestException)) body: unknown) {
    return this.trading.ask(actor.accountId, body);
  }
  @Post('rounds')
  @ApiBody({ schema: openApiSchema(createRoundSchema) })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  createRound(@Actor() actor: VerifiedActor, @Body(new ZodPipe(createRoundSchema)) body: unknown, @Headers('idempotency-key') key: string) { return this.rounds.create(actor.accountId, body, key); }

  @Get('rounds')
  list(@Actor() actor: VerifiedActor, @Query(new ZodPipe(roundListQuerySchema)) query: unknown) { return this.rounds.list(actor.accountId, query); }

  @Get('rounds/:roundId/portfolio')
  portfolio(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) roundId: string) { return this.trading.portfolioResult(actor.accountId, roundId); }

  @Get('rounds/:roundId/history')
  history(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) roundId: string, @Query() query: unknown) { return this.trading.history(actor.accountId, roundId, query); }

  @Get('receipts/:receiptId')
  @ApiOkResponse({ schema: openApiSchema(financialReceiptSchema) })
  receipt(@Actor() actor: VerifiedActor, @Param('receiptId', new ZodPipe(opaqueId)) id: string) { return this.trading.receipt(actor.accountId, id); }

  @Post('rounds/:roundId/trade-previews')
  @ApiOperation({ summary: 'Create a simulated preview; no economic mutation' })
  @ApiBody({ schema: openApiSchema(tradeCommandSchema) })
  async preview(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) roundId: string, @Body(new ZodPipe(tradeCommandSchema)) body: unknown) {
    const result = await this.trading.createPreview(actor.accountId, roundId, body);
    if (result.status === 'blocked') throw new ApiError(409, result.code, result.message);
    return result.preview;
  }

  @Post('trade-previews/:previewId/confirm')
  @ApiBody({ schema: openApiSchema(confirmSchema) })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: '8–128 allowed ASCII characters; actor/operation-scoped' })
  async confirm(@Actor() actor: VerifiedActor, @Param('previewId', new ZodPipe(opaqueId)) id: string, @Headers('idempotency-key') key: string, @Body(new ZodPipe(confirmSchema)) _body: unknown) {
    const result = await this.trading.confirm(actor.accountId, id, key);
    if (result.status === 'blocked') throw new ApiError(409, result.code, result.message);
    return result.receipt;
  }
}
