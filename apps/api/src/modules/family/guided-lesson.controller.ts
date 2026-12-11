import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { opaqueId } from '@fledge/contracts';
import { z } from 'zod';
import { ApiErrorResponse } from '../../platform/api-error-response';
import { Actor, OwnerGuard, type VerifiedActor } from '../../platform/identity';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { replayBuyAmountSchema } from '../replay/lesson-math';
import { rayReplayDates } from '../replay/ray-market';
import { guidedLessonResponse, guidedPreviewResponse } from '../replay/replay-responses';
import { decisionDate, replayActionSchema, type ReplayAction } from '../replay/replay-workflow';
import { GuidedLessonService } from './guided-lesson.service';

const previewQuery = z.strictObject({ date: z.enum(rayReplayDates).default(decisionDate), amountUsd: replayBuyAmountSchema });
const lessonResponse = openApiSchema(guidedLessonResponse);

@ApiTags('Signed-in family lesson')
@ApiCookieAuth('session')
@UseGuards(OwnerGuard)
@ApiParam({ name: 'id', format: 'uuid' })
@ApiErrorResponse(400, 'Invalid link ID, request fields, or JSON.')
@ApiErrorResponse(401, 'AUTH_REQUIRED for a missing or invalid account session cookie.')
@ApiErrorResponse(403, 'ORIGIN_NOT_ALLOWED for an unapproved browser origin.')
@ApiErrorResponse(404, 'FAMILY_LINK_NOT_FOUND when the signed-in account lacks access to this link.')
@ApiErrorResponse(429, 'RATE_LIMITED when the request limit is reached.')
@ApiErrorResponse(503, 'DATABASE_UNAVAILABLE when the account or family record cannot be read.')
@Controller('api/v1/family/links/:id/lesson')
export class GuidedLessonController {
  constructor(private readonly lesson: GuidedLessonService) {}

  @Get()
  @ApiOperation({ summary: 'Restore a shared guided lesson for the signed-in participant' })
  @ApiOkResponse({ description: 'Both active participants can see the financial record. The learner also sees private notes and can read the archive after unlinking.', schema: lessonResponse })
  read(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string) {
    return this.lesson.read(actor.accountId, id);
  }

  @Get('preview')
  @ApiOperation({ summary: 'Preview a paper buy under the allocation limit agreed for this family link' })
  @ApiQuery({ name: 'date', enum: [...rayReplayDates], required: false, description: 'Defaults to the decision date (December 6 UTC).' })
  @ApiQuery({ name: 'amountUsd', type: String, example: '5.00', description: 'Positive USD amount in whole cents, from 0.01 through 1000000.00.' })
  @ApiOkResponse({ description: 'Allowed and allocation-blocked buys show the projected portfolio. An unaffordable buy has a null projection.', schema: openApiSchema(guidedPreviewResponse) })
  @ApiErrorResponse(409, 'LESSON_COMPLETE when this exercise already has a final decision.')
  preview(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Query(new ZodPipe(previewQuery)) query: z.infer<typeof previewQuery>) {
    return this.lesson.preview(actor.accountId, id, query.date, query.amountUsd);
  }

  @Post('actions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request, approve, decline or confirm a paper decision as a linked participant' })
  @ApiBody({ schema: openApiSchema(replayActionSchema) })
  @ApiOkResponse({ description: 'Returns the committed state for this participant. Approval leaves the portfolio unchanged until the learner confirms.', schema: lessonResponse })
  @ApiErrorResponse(403, 'FAMILY_ROLE_REQUIRED for an action belonging to the other participant. Browser writes also require an allowed same-site origin.')
  @ApiErrorResponse(409, 'GUIDED_LESSON_CHANGED requires a refresh. A completed exercise, invalid approval, changed quote, insufficient funds or a busy transaction can also prevent an action.')
  @ApiErrorResponse(413, 'PAYLOAD_TOO_LARGE for an oversized action.')
  @ApiErrorResponse(415, 'UNSUPPORTED_MEDIA_TYPE when the action does not use the required JSON content type.')
  act(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(replayActionSchema)) action: ReplayAction) {
    return this.lesson.act(actor.accountId, id, action);
  }
}
