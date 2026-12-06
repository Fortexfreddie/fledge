import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { ZodError } from 'zod';
import { SimulationError } from '@fledge/simulation-core';
import type { FastifyReply, FastifyRequest } from 'fastify';

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly details?: Record<string, unknown>) { super(message); }
}
export function safeError(error: unknown, requestId: string) {
  if (error instanceof ApiError) return { status: error.status, body: { code: error.code, message: error.message, requestId, ...(error.details ? { details: error.details } : {}) } };
  if (error instanceof SimulationError) return { status: 409, body: { code: error.code, message: error.message, requestId, ...(error.details ? { details: error.details } : {}) } };
  if (error instanceof ZodError) return { status: 400, body: { code: 'VALIDATION_ERROR', message: 'Request does not match the supported contract.', requestId } };
  if (error instanceof HttpException) return { status: error.getStatus(), body: { code: error.getStatus() === 404 ? 'NOT_FOUND' : 'REQUEST_REJECTED', message: 'Request rejected.', requestId } };
  // Drizzle wraps pg driver failures in a cause; inspect only bounded codes,
  // never leak the SQL, parameters, driver message or connection details.
  let current: unknown = error;
  let pgCode: unknown = null;
  for (let depth = 0; depth < 4 && current !== null && typeof current === 'object'; depth++) {
    if ('code' in current && typeof current.code === 'string') { pgCode = current.code; break; }
    current = 'cause' in current ? current.cause : null;
  }
  if (pgCode === 'FST_ERR_CTP_BODY_TOO_LARGE') return { status: 413, body: { code: 'PAYLOAD_TOO_LARGE', message: 'Request exceeds the allowed bound.', requestId } };
  if (pgCode === 'FST_ERR_CTP_INVALID_JSON_BODY' || pgCode === 'FST_ERR_CTP_EMPTY_JSON_BODY') return { status: 400, body: { code: 'INVALID_REQUEST', message: 'Invalid request encoding.', requestId } };
  if (pgCode === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') return { status: 415, body: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Use the supported JSON contract.', requestId } };
  if (pgCode === '55P03' || pgCode === '40P01' || pgCode === '57014') return { status: 409, body: { code: 'RETRY_REQUIRED', message: 'State is busy. Retry with the same idempotency key.', requestId } };
  if (pgCode === 'ECONNREFUSED' || pgCode === 'ENOTFOUND' || pgCode === '57P01') return { status: 503, body: { code: 'DATABASE_UNAVAILABLE', message: 'Persistence is temporarily unavailable.', requestId } };
  return { status: 500, body: { code: 'INTERNAL_ERROR', message: 'The operation could not be completed.', requestId } };
}

@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp(), request = http.getRequest<FastifyRequest>(), reply = http.getResponse<FastifyReply>();
    const result = safeError(error, request.id);
    // No bodies, stack traces, driver errors, tokens, or private learning text.
    request.log[result.status >= 500 ? 'error' : 'warn']({ code: result.body.code, requestId: request.id }, 'Request rejected');
    reply.status(result.status).send(result.body);
  }
}
