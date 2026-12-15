import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { attribution, historyRange, instrumentId, marketBatchQuery, marketHistoryQuery, practiceQuotesQuery, type HistoryRange, type MarketBatch } from '@fledge/contracts';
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
  @Get('quotes')
  @ApiOperation({ summary: 'Fresh registered valuation marks only; missing prices are omitted' })
  @ApiQuery({ name: 'ids', description: 'Distinct, comma-separated instrument IDs' })
  async quotes(@Query(new ZodPipe(practiceQuotesQuery)) query: z.infer<typeof practiceQuotesQuery>) {
    return { contractVersion: '1', snapshots: Object.values(await this.market.quotes(query.ids)), attribution };
  }
  @Get('rows')
  @ApiOperation({ summary: 'Read up to four market rows, with independent availability for each asset' })
  @ApiQuery({ name: 'ids', description: 'Distinct, comma-separated instrument IDs' })
  @ApiQuery({ name: 'field', enum: ['price', 'history'] })
  rows(@Query(new ZodPipe(marketBatchQuery)) query: MarketBatch) { return this.market.rows(query); }
  @Get(':id/price')
  price(@Param('id', new ZodPipe(instrumentId)) id: string, @Query(new ZodPipe(z.strictObject({}))) _query: unknown) { return this.market.price(id); }
  @Get(':id/history')
  @ApiQuery({ name: 'range', required: false, enum: historyRange.options, description: 'Lookback window. Minute/hour ranges use available source granularity; 365 is coin-only. Defaults: coins 7, tokens 30.' })
  @ApiQuery({ name: 'type', required: false, enum: ['ohlc'], description: 'Request genuine candles instead of coin samples. Tokens always supply OHLCV.' })
  history(@Param('id', new ZodPipe(instrumentId)) id: string, @Query(new ZodPipe(marketHistoryQuery)) query: { range?: HistoryRange; type?: 'ohlc' }) {
    return this.market.history(id, query.range, query.type === 'ohlc');
  }
}
