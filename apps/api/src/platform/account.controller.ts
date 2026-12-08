import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Actor, OwnerGuard, type VerifiedActor } from './identity';
import { AccountsService } from './accounts.service';

@ApiTags('Signed-in account')
@ApiCookieAuth('session')
@UseGuards(OwnerGuard)
@Controller(['auth', 'api/v1/auth'])
export class AccountController {
  constructor(private readonly accounts: AccountsService) {}
  @Get('me')
  me(@Actor() actor: VerifiedActor) { return this.accounts.ownState(actor.accountId); }
}
