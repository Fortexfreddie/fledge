import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { instrumentId } from '@fledge/contracts';
import { z } from 'zod';
import { ZodPipe } from '../../platform/zod.pipe';
import { MarketService } from './market.service';

@ApiTags('Market references and practice capabilities')
@Controller('api/v1/instruments')
export class MarketController {
  constructor(private readonly market: MarketService) {}
  @Get()
  @ApiOperation({ summary: 'Registered sources; each practice quote is separately checked for eligibility' })
  catalog(@Query(new ZodPipe(z.strictObject({}))) _query: unknown) { return this.market.catalog(); }
  @Get(':id/price')
  price(@Param('id', new ZodPipe(instrumentId)) id: string, @Query(new ZodPipe(z.strictObject({}))) _query: unknown) { return this.market.price(id); }
  @Get(':id/history')
  history(@Param('id', new ZodPipe(instrumentId)) id: string, @Query(new ZodPipe(z.strictObject({}))) _query: unknown) { return this.market.history(id); }
}
