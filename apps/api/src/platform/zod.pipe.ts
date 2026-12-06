import { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import type { ApiBodyOptions } from '@nestjs/swagger';

export class ZodPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}
  transform(value: unknown) { return this.schema.parse(value); }
}
export function openApiSchema(schema: z.ZodType): Extract<ApiBodyOptions, { schema: unknown }>['schema'] {
  return z.toJSONSchema(schema, { target: 'openapi-3.0', unrepresentable: 'any' }) as Extract<ApiBodyOptions, { schema: unknown }>['schema'];
}
