import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  instrumentId, replayCatalogSchema, replayDays, replayHistorySchema, replayResultSchema, replayScenarioSchema,
  type InstrumentId, type ReplayScenario
} from '@fledge/contracts';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { ApiErrorResponse } from '../../platform/api-error-response';
import { BrowserMutationGuard } from '../auth/security';
import { LabService } from './lab.service';

const empty = new ZodPipe(z.strictObject({}));
const range = z.strictObject({ days: replayDays });

@ApiTags('Market Replay Lab — public historical scenarios')
@ApiErrorResponse(400, 'VALIDATION_ERROR for unsupported parameters or choices.')
@ApiErrorResponse(422, 'REPLAY_UNSUPPORTED for an ineligible instrument.')
@ApiErrorResponse(503, 'Market source unavailable, incompatible or rate limited.')
@Controller('api/v1/replay/lab')
export class LabController {
  constructor(private readonly lab: LabService) {}

  @Get('instruments')
  @ApiOkResponse({ schema: openApiSchema(replayCatalogSchema) })
  catalog(@Query(empty) _query: unknown) { return this.lab.catalog(); }

  @Get('instruments/:id/history')
  @ApiQuery({ name: 'days', enum: replayDays.options })
  @ApiOkResponse({ schema: openApiSchema(replayHistorySchema) })
  history(@Param('id', new ZodPipe(instrumentId)) id: InstrumentId, @Query(new ZodPipe(range)) query: z.infer<typeof range>) {
    return this.lab.history(id, query.days);
  }

  @Post('preview')
  @HttpCode(200)
  @UseGuards(BrowserMutationGuard)
  @ApiBody({ schema: openApiSchema(replayScenarioSchema) })
  @ApiOkResponse({ schema: openApiSchema(replayResultSchema) })
  @ApiErrorResponse(409, 'REPLAY_OBSERVATION_CHANGED: reload observations before another preview.')
  preview(@Query(empty) _query: unknown, @Body(new ZodPipe(replayScenarioSchema)) scenario: ReplayScenario) {
    return this.lab.preview(scenario);
  }
}
