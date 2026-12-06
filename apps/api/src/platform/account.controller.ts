import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Actor, OwnerGuard, type VerifiedActor } from './identity';
import { AccountsService } from './accounts.service';

@ApiTags('Signed-in account')
@ApiBearerAuth()
@UseGuards(OwnerGuard)
@Controller('api/v1/auth')
export class AccountController {
  constructor(private readonly accounts: AccountsService) {}
  @Get('me')
  me(@Actor() actor: VerifiedActor) { return this.accounts.ownState(actor.accountId); }
}
