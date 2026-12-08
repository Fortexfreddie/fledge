import { Body, Controller, Get, Headers, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiBody, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { archiveRoundSchema, observeRoundSchema, opaqueId, pauseRoundSchema, resetRoundSchema, resumeRoundSchema, reviseRulesSchema } from '@fledge/contracts';
import { Actor, OwnerGuard, type VerifiedActor } from '../../platform/identity';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { RoundsService } from './rounds.service';

@ApiTags('Own solo lifecycle and observations')
@ApiCookieAuth('session')
@UseGuards(OwnerGuard)
@Controller('api/v1/rounds')
export class RoundsController {
  constructor(private readonly rounds: RoundsService) {}
  @Get(':roundId')
  detail(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string) { return this.rounds.detail(actor.accountId, id); }
  @Get(':roundId/observations')
  observations(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Query() query: unknown) { return this.rounds.observationHistory(actor.accountId, id, query); }
  @Get(':roundId/rule-history')
  rules(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Query() query: unknown) { return this.rounds.ruleHistory(actor.accountId, id, query); }
  @Post(':roundId/observe')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({ schema: openApiSchema(observeRoundSchema) })
  observe(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(observeRoundSchema)) body: unknown, @Headers('idempotency-key') key: string) { return this.rounds.observe(actor.accountId, id, body, key); }
  @Post(':roundId/pause')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({ schema: openApiSchema(pauseRoundSchema) })
  pause(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(pauseRoundSchema)) body: unknown, @Headers('idempotency-key') key: string) { return this.rounds.pause(actor.accountId, id, body, key); }
  @Post(':roundId/resume')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({ schema: openApiSchema(resumeRoundSchema) })
  resume(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(resumeRoundSchema)) body: unknown, @Headers('idempotency-key') key: string) { return this.rounds.resume(actor.accountId, id, body, key); }
  @Patch(':roundId/rules')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({ schema: openApiSchema(reviseRulesSchema) })
  revise(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(reviseRulesSchema)) body: unknown, @Headers('idempotency-key') key: string) { return this.rounds.reviseRules(actor.accountId, id, body, key); }
  @Post(':roundId/archive')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Explicitly archive without liquidating; preserve actual last-known observation coverage' })
  @ApiBody({ schema: openApiSchema(archiveRoundSchema) })
  archive(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(archiveRoundSchema)) body: unknown, @Headers('idempotency-key') key: string) { return this.rounds.archive(actor.accountId, id, body, key); }
  @Post(':roundId/reset')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Archive and start a distinct selected round; never a top-up or sale' })
  @ApiBody({ schema: openApiSchema(resetRoundSchema) })
  reset(@Actor() actor: VerifiedActor, @Param('roundId', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(resetRoundSchema)) body: unknown, @Headers('idempotency-key') key: string) { return this.rounds.reset(actor.accountId, id, body, key); }
}
