import { Module } from '@nestjs/common';
import { AppConfig } from './platform/config';
import { Database } from './platform/database';
import { IdentityVerifier, OwnerGuard } from './platform/identity';
import { HealthController } from './platform/health.controller';
import { MarketService } from './modules/market/market.service';
import { MarketController } from './modules/market/market.controller';
import { Clock, TradingRuntime } from './modules/trading/runtime';
import { TradingService } from './modules/trading/trading.service';
import { TradingController } from './modules/trading/trading.controller';
import { AccountsService } from './platform/accounts.service';
import { AccountController } from './platform/account.controller';
import { ActorLimiter } from './platform/actor-limiter';
import { RoundsService } from './modules/rounds/rounds.service';
import { RoundsController } from './modules/rounds/rounds.controller';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { AuthLimiter } from './modules/auth/auth-limiter';
import { PasswordHasher } from './modules/auth/passwords';
import { RecoveryMailer } from './modules/auth/recovery-mailer';
import { BrowserMutationGuard } from './modules/auth/security';

@Module({
  controllers: [HealthController, MarketController, TradingController, AccountController, RoundsController, AuthController],
  providers: [AppConfig, Database, IdentityVerifier, OwnerGuard, MarketService, Clock, TradingRuntime, TradingService, AccountsService, ActorLimiter, RoundsService, AuthService, AuthLimiter, PasswordHasher, RecoveryMailer, BrowserMutationGuard]
})
export class AppModule {}
