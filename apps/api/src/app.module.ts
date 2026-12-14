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
import { ReplayController } from './modules/replay/replay.controller';
import { LabController } from './modules/replay/lab.controller';
import { LabService } from './modules/replay/lab.service';
import { MarketMissions } from './modules/learning/market-missions';
import { ReplaySourceService } from './modules/replay/replay-source.service';
import { ReplayStore } from './modules/replay/replay.store';
import { FamilyController, ParentDashboardController } from './modules/family/family.controller';
import { FamilyService } from './modules/family/family.service';
import { GuidanceService } from './modules/family/guidance.service';
import { GuidedLessonController } from './modules/family/guided-lesson.controller';
import { GuidedLessonService } from './modules/family/guided-lesson.service';
import { LearningController, PublicLearningController } from './modules/learning/learning.controller';
import { LearningService } from './modules/learning/learning.service';

@Module({
  controllers: [
    HealthController, MarketController, TradingController, AccountController, RoundsController, AuthController, ReplayController,
    FamilyController, ParentDashboardController, GuidedLessonController, LearningController, PublicLearningController, LabController
  ],
  providers: [
    AppConfig, Database, IdentityVerifier, OwnerGuard, MarketService, Clock, TradingRuntime, TradingService, AccountsService,
    ActorLimiter, RoundsService, AuthService, AuthLimiter, PasswordHasher, RecoveryMailer, BrowserMutationGuard, ReplayStore,
    ReplaySourceService, FamilyService, GuidanceService, GuidedLessonService, LearningService, LabService, MarketMissions
  ]
})
export class AppModule {}
