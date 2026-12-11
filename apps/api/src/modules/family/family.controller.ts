import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { instant, opaqueId, stateVersionSchema } from '@fledge/contracts';
import { z } from 'zod';
import { ApiErrorResponse } from '../../platform/api-error-response';
import { Actor, OwnerGuard, type VerifiedActor } from '../../platform/identity';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { tokenSchema } from '../auth/security';
import { lessonAllocationLimitSchema, replayTerms } from '../replay/lesson-math';
import { guidedLessonResponse } from '../replay/replay-responses';
import { lessonId } from '../replay/replay-workflow';
import { FamilyService } from './family.service';

const create = z.strictObject({ limitPercent: lessonAllocationLimitSchema.default(replayTerms.limitPercent) });
const preview = z.strictObject({ token: tokenSchema });
const confirmed = z.strictObject({ confirmed: z.literal(true) });
const accept = confirmed.extend({ token: tokenSchema, invitationId: opaqueId });
const contact = z.strictObject({ accountId: opaqueId, email: z.email() });
const invitation = z.strictObject({ id: opaqueId, limitPercent: lessonAllocationLimitSchema, createdAt: instant, expiresAt: instant });
const terms = z.strictObject({
  lessonId: z.literal(lessonId), mode: z.literal('historical-replay'), startingCashUsd: z.literal(replayTerms.startingCashUsd),
  openingBuyUsd: z.literal(replayTerms.openingBuyUsd), limitPercent: lessonAllocationLimitSchema
});
const visibility = z.strictObject({
  learnerSeesGuardianEmail: z.literal(true), guardianSeesLearnerEmailAfterAcceptance: z.literal(true),
  sharedWithGuardian: z.array(z.string()), privateToLearner: z.array(z.string()), guardianCan: z.array(z.string())
});
const consent = z.strictObject({ invitation, guardian: contact, terms, visibility });
const link = z.strictObject({ id: opaqueId, guardian: contact, learner: contact, limitPercent: lessonAllocationLimitSchema, createdAt: instant, endedAt: instant.nullable() });
const overview = z.strictObject({ asLearner: z.array(link), asGuardian: z.array(link), archived: z.array(link) });
const sharedLesson = guidedLessonResponse.options[0].shape;
const dashboard = z.strictObject({
  linkedLearners: z.array(link.extend({
    lessonVersion: stateVersionSchema, portfolio: sharedLesson.portfolio, request: sharedLesson.request,
    outcomeType: z.enum(['paper-buy', 'kept-cash']).nullable()
  })),
  openInvitations: z.array(invitation),
  pendingRequests: z.array(z.strictObject({
    linkId: opaqueId, learner: contact, limitPercent: lessonAllocationLimitSchema,
    request: sharedLesson.request.unwrap(), projectedPortfolio: sharedLesson.portfolio.nullable()
  }))
});

@ApiTags('Account family connections')
@ApiCookieAuth('session')
@ApiErrorResponse(401, 'AUTH_REQUIRED when the account session is missing, expired or revoked.')
@ApiErrorResponse(403, 'Mutation origin rejected, or FAMILY_PARENT_REQUIRED when creating an invitation from the teen starting view.')
@ApiErrorResponse(400, 'VALIDATION_ERROR for an invalid input, UUID, confirmation or extra body fields.')
@UseGuards(OwnerGuard)
@Controller('api/v1/family')
export class FamilyController {
  constructor(private readonly families: FamilyService) {}

  @Get()
  @ApiOperation({ summary: 'Recover your active family connections and the links to your archived learner lessons' })
  @ApiOkResponse({ schema: openApiSchema(overview) })
  family(@Actor() actor: VerifiedActor) { return this.families.family(actor.accountId); }

  @Post('invitations')
  @ApiOperation({ summary: 'Create a private one-use invitation with an allocation limit, valid for 72 hours' })
  @ApiBody({ schema: openApiSchema(create) })
  @ApiCreatedResponse({ description: 'Shows what the recipient will see, plus the invitation token for manual sharing. The server returns the token once.', schema: openApiSchema(consent.extend({ token: tokenSchema })) })
  invite(@Actor() actor: VerifiedActor, @Body(new ZodPipe(create)) body: z.infer<typeof create>) {
    return this.families.invite(actor.accountId, body.limitPercent);
  }

  @Post('invitations/preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'Review the inviting account email, financial terms and sharing permissions before acceptance' })
  @ApiBody({ schema: openApiSchema(preview) })
  @ApiOkResponse({ schema: openApiSchema(consent) })
  @ApiErrorResponse(404, 'FAMILY_INVITATION_UNAVAILABLE when the private code is unknown, expired, cancelled or already accepted.')
  @ApiErrorResponse(409, 'FAMILY_SELF_LINK when the same account issued the invite.')
  preview(@Actor() actor: VerifiedActor, @Body(new ZodPipe(preview)) body: z.infer<typeof preview>) {
    return this.families.preview(actor.accountId, body.token);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept the reviewed invitation and start one account-linked historical lesson' })
  @ApiBody({ schema: openApiSchema(accept) })
  @ApiOkResponse({ schema: openApiSchema(z.strictObject({ link })) })
  @ApiErrorResponse(404, 'FAMILY_INVITATION_UNAVAILABLE when the code and reviewed invitation ID do not match an available invitation.')
  @ApiErrorResponse(409, 'FAMILY_ALREADY_LINKED or FAMILY_SELF_LINK. End the existing connection before accepting a different guardian.')
  accept(@Actor() actor: VerifiedActor, @Body(new ZodPipe(accept)) body: z.infer<typeof accept>) {
    return this.families.accept(actor.accountId, body.token, body.invitationId);
  }

  @Post('invitations/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw an unused invitation that you issued' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ schema: openApiSchema(confirmed) })
  @ApiOkResponse({ schema: openApiSchema(z.strictObject({ invitationId: opaqueId, cancelledAt: instant })) })
  @ApiErrorResponse(404, 'FAMILY_INVITATION_UNAVAILABLE when the invitation does not belong to this account or can no longer be cancelled.')
  cancel(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(confirmed)) _confirmation: unknown) {
    return this.families.cancel(actor.accountId, id);
  }

  @Post('links/:id/unlink')
  @HttpCode(200)
  @ApiOperation({ summary: 'End an active connection, cancel outstanding permission and archive the lesson for the learner' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ schema: openApiSchema(confirmed) })
  @ApiOkResponse({ schema: openApiSchema(z.strictObject({ linkId: opaqueId, endedAt: instant })) })
  @ApiErrorResponse(404, 'FAMILY_LINK_NOT_FOUND if the connection is inactive or belongs to another account.')
  unlink(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(confirmed)) _confirmation: unknown) {
    return this.families.unlink(actor.accountId, id);
  }
}

@ApiTags('Parent dashboard')
@ApiCookieAuth('session')
@UseGuards(OwnerGuard)
@Controller('api/v1/parent')
export class ParentDashboardController {
  constructor(private readonly families: FamilyService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'View each actively linked learner’s practice portfolio, shared requests and pending invitations' })
  @ApiOkResponse({ schema: openApiSchema(dashboard) })
  @ApiErrorResponse(401, 'AUTH_REQUIRED when no active account session is present.')
  dashboard(@Actor() actor: VerifiedActor) { return this.families.parentDashboard(actor.accountId); }
}
