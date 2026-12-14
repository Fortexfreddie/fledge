import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Database } from './database';
import { AppConfig } from './config';
import { ApiError } from './errors';
import { MarketService } from '../modules/market/market.service';

@ApiTags('Operational')
@Controller('health')
export class HealthController {
  constructor(private readonly database: Database, private readonly config: AppConfig, private readonly market: MarketService) {}
  @Get('live')
  live() { return { status: 'ok' }; }
  @Get('ready')
  async ready() {
    const verifiedIdentity = 'postgresql-cookie-sessions';
    if (!(await this.database.ready())) throw new ApiError(503, 'NOT_READY', 'Database is unconfigured, unreachable, or migrations are not applied.', { database: 'unavailable', verifiedIdentity, liveReferenceFills: 'disabled' });
    return {
      status: 'ready', database: 'ready', verifiedIdentity, liveReferenceFills: (await this.market.registration()).some(i => i.tradeEnabled) ? 'paper-only' : 'disabled',
      provider: this.config.value.COINGECKO_PRO_API_KEY ? 'configured' : 'not-configured'
    };
  }
}
