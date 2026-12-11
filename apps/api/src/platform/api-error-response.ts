import { ApiResponse } from '@nestjs/swagger';
import { apiErrorSchema } from '@fledge/contracts';
import { openApiSchema } from './zod.pipe';

export const errorResponseSchema = openApiSchema(apiErrorSchema);

export function ApiErrorResponse(status: number, description: string) {
  return ApiResponse({ status, description, schema: errorResponseSchema });
}
