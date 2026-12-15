import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { acceptedOffer, cancelledOffer, endedLink, familyOffer, familyOverview, guidedInvitation, guidedOffer, issuedGuidance, issuedOffer, opaqueId, parentDashboard } from '@fledge/contracts';
import { z } from 'zod';
import { ApiErrorResponse } from '../../platform/api-error-response';
import { Actor, OwnerGuard, type VerifiedActor } from '../../platform/identity';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { tokenSchema } from '../auth/security';
import { lessonAllocationLimitSchema, replayTerms } from '../replay/lesson-math';
import { FamilyService } from './family.service';
import { guidedAction, guidedPractice, guidedScope, type GuidedAction } from '@fledge/contracts';
import { GuidanceService } from './guidance.service';

const create = z.union([guidedInvitation, z.strictObject({ limitPercent: lessonAllocationLimitSchema.default(replayTerms.limitPercent) })]);
const preview = z.strictObject({ token: tokenSchema });
const confirmed = z.strictObject({ confirmed: z.literal(true) });
const accept = confirmed.extend({ token: tokenSchema, invitationId: opaqueId, consent: guidedOffer.shape.consent.optional() });

@ApiTags('Account family connections')
@ApiCookieAuth('session')
@ApiErrorResponse(401, 'AUTH_REQUIRED when the account session is missing, expired or revoked.')
@ApiErrorResponse(403, 'Mutation origin rejected, or FAMILY_PARENT_REQUIRED when creating an invitation from the teen starting view.')
@ApiErrorResponse(400, 'VALIDATION_ERROR for an invalid input, UUID, confirmation or extra body fields.')
@UseGuards(OwnerGuard)
@Controller('api/v1/family')
export class FamilyController {
  constructor(private readonly families: FamilyService, private readonly guidance: GuidanceService) {}

  @Post('links/:id/practice')
  @HttpCode(200)
  @ApiOperation({ summary: 'Refresh this guided round and evaluate its loss limit' })
  @ApiOkResponse({ schema: openApiSchema(guidedPractice) })
  refresh(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(z.strictObject({}))) _body: unknown) {
    return this.guidance.refresh(actor.accountId, id);
  }

  @Post('links/:id/practice/actions')
  @HttpCode(200)
  @ApiBody({ schema: openApiSchema(guidedAction) })
  act(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(guidedAction)) body: GuidedAction) {
    return this.guidance.act(actor.accountId, id, body);
  }

  @Get()
  @ApiOperation({ summary: 'Recover your active family connections and the links to your archived learner lessons' })
  @ApiOkResponse({ schema: openApiSchema(familyOverview) })
  family(@Actor() actor: VerifiedActor) { return this.families.family(actor.accountId); }

  @Post('invitations')
  @ApiOperation({ summary: 'Propose guided-v1 practice or a historical lesson, valid for 72 hours' })
  @ApiBody({ schema: openApiSchema(create) })
  @ApiCreatedResponse({ description: 'Invitation token returned once for manual sharing.', schema: openApiSchema(z.union([issuedGuidance, issuedOffer])) })
  invite(@Actor() actor: VerifiedActor, @Body(new ZodPipe(create)) body: z.infer<typeof create>) {
    // The non-null historical column is unused for guided-only links.
    return 'terms' in body ? this.families.invite(actor.accountId, replayTerms.limitPercent, body) : this.families.invite(actor.accountId, body.limitPercent);
  }

  @Post('invitations/preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'Review the inviting account email, financial terms and sharing permissions before acceptance' })
  @ApiBody({ schema: openApiSchema(preview) })
  @ApiOkResponse({ schema: openApiSchema(z.union([guidedOffer, familyOffer])) })
  @ApiErrorResponse(404, 'FAMILY_INVITATION_UNAVAILABLE when the private code is unknown, expired, cancelled or already accepted.')
  @ApiErrorResponse(409, 'FAMILY_SELF_LINK when the same account issued the invite.')
  preview(@Actor() actor: VerifiedActor, @Body(new ZodPipe(preview)) body: z.infer<typeof preview>) {
    return this.families.preview(actor.accountId, body.token);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept reviewed terms for the learner’s round or historical lesson' })
  @ApiBody({ schema: openApiSchema(accept) })
  @ApiOkResponse({ schema: openApiSchema(acceptedOffer) })
  @ApiErrorResponse(404, 'FAMILY_INVITATION_UNAVAILABLE when the code and reviewed invitation ID do not match an available invitation.')
  @ApiErrorResponse(409, 'FAMILY_ALREADY_LINKED or FAMILY_SELF_LINK. End the existing connection before accepting a different guardian.')
  accept(@Actor() actor: VerifiedActor, @Body(new ZodPipe(accept)) body: z.infer<typeof accept>) {
    return this.families.accept(actor.accountId, body.token, body.invitationId, body.consent);
  }

  @Post('invitations/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw an unused invitation that you issued' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ schema: openApiSchema(confirmed) })
  @ApiOkResponse({ schema: openApiSchema(cancelledOffer) })
  @ApiErrorResponse(404, 'FAMILY_INVITATION_UNAVAILABLE when the invitation does not belong to this account or can no longer be cancelled.')
  cancel(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(confirmed)) _confirmation: unknown) {
    return this.families.cancel(actor.accountId, id);
  }

  @Post('links/:id/unlink')
  @HttpCode(200)
  @ApiOperation({ summary: 'End a connection, cancel outstanding permission and archive guided records' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ schema: openApiSchema(confirmed.extend({ guided: guidedScope.optional() })) })
  @ApiOkResponse({ schema: openApiSchema(endedLink) })
  @ApiErrorResponse(404, 'FAMILY_LINK_NOT_FOUND if the connection is inactive or belongs to another account.')
  unlink(@Actor() actor: VerifiedActor, @Param('id', new ZodPipe(opaqueId)) id: string, @Body(new ZodPipe(confirmed.extend({ guided: guidedScope.optional() }))) body: { guided?: z.infer<typeof guidedScope> }) {
    return this.families.unlink(actor.accountId, id, body.guided);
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
  @ApiOkResponse({ schema: openApiSchema(parentDashboard) })
  @ApiErrorResponse(401, 'AUTH_REQUIRED when no active account session is present.')
  dashboard(@Actor() actor: VerifiedActor) { return this.families.parentDashboard(actor.accountId); }
}
