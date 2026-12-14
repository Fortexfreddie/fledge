import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { accountStateSchema, changeAccountRoleSchema, profileSchema, type AccountRole } from '@fledge/contracts';
import { ApiErrorResponse } from './api-error-response';
import { openApiSchema, ZodPipe } from './zod.pipe';
import { Actor, OwnerGuard, type VerifiedActor } from './identity';
import { AccountsService } from './accounts.service';

@ApiTags('Signed-in account')
@ApiCookieAuth('session')
@ApiErrorResponse(401, 'AUTH_REQUIRED when the account cookie is missing, invalid, expired or revoked.')
@ApiErrorResponse(403, 'The browser origin is outside the allowlist or the mutation is missing its allowed origin.')
@ApiErrorResponse(429, 'The request rate limit was reached.')
@ApiErrorResponse(503, 'Account lookup is temporarily unavailable.')
@UseGuards(OwnerGuard)
@Controller(['auth', 'api/v1/auth'])
export class AccountController {
  constructor(private readonly accounts: AccountsService) {}
  @Get('me')
  @ApiOkResponse({ description: 'The signed-in account, starting view and selected solo round.', schema: openApiSchema(accountStateSchema) })
  me(@Actor() actor: VerifiedActor) { return this.accounts.ownState(actor.accountId); }

  @Get('profile')
  @ApiOkResponse({ description: 'Own sign-in address and family status, without other participants’ data.', schema: openApiSchema(profileSchema) })
  profile(@Actor() actor: VerifiedActor) { return this.accounts.profile(actor.accountId); }

  @Patch('me')
  @ApiOperation({ summary: 'Choose the teen or parent starting view for this account' })
  @ApiBody({ schema: openApiSchema(changeAccountRoleSchema) })
  @ApiOkResponse({ description: 'Account with the saved starting view.', schema: openApiSchema(accountStateSchema) })
  @ApiErrorResponse(400, 'VALIDATION_ERROR for an unsupported role or unexpected fields.')
  @ApiErrorResponse(413, 'The request body exceeds the size limit.')
  @ApiErrorResponse(415, 'Send the request as application/json.')
  changeRole(@Actor() actor: VerifiedActor, @Body(new ZodPipe(changeAccountRoleSchema)) body: { role: AccountRole }) {
    return this.accounts.changeRole(actor.accountId, body.role);
  }
}
