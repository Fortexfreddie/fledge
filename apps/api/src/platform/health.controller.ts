import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Database } from './database';
import { AppConfig } from './config';
import { ApiError } from './errors';

@ApiTags('Operational')
@Controller('health')
export class HealthController {
  constructor(private readonly database: Database, private readonly config: AppConfig) {}
  @Get('live')
  live() { return { status: 'ok' }; }
  @Get('ready')
  async ready() {
    const verifiedIdentity = this.config.value.SUPABASE_URL ? 'supabase-jwks-configured-not-validated' : 'not-configured';
    if (!(await this.database.ready())) throw new ApiError(503, 'NOT_READY', 'Database is unconfigured, unreachable, or migrations are not applied.', { database: 'unavailable', verifiedIdentity, liveReferenceFills: 'disabled' });
    return {
      status: 'ready', database: 'ready', verifiedIdentity, liveReferenceFills: 'disabled',
      provider: this.config.value.COINGECKO_PRO_API_KEY ? 'configured-not-validated' : 'not-configured'
    };
  }
}
