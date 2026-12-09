import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import cookie from '@fastify/cookie';
import { randomUUID } from 'node:crypto';
import { LogController } from 'fastify';
import { AppModule } from './app.module';
import { AppConfig, loadEnvironment, parseApiConfig } from './platform/config';
import { ApiError, SafeExceptionFilter } from './platform/errors';
import { sessionCookieName } from './modules/auth/security';

export function createAdapter(logLevel = 'silent', trustedProxyCidrs: string[] = []) {
  return new FastifyAdapter({
    bodyLimit: 32768, requestTimeout: 10000, connectionTimeout: 10000,
    trustProxy: trustedProxyCidrs.length ? trustedProxyCidrs : false, requestIdHeader: false, genReqId: () => randomUUID(),
    logController: new LogController({ disableRequestLogging: true }),
    logger: {
      level: logLevel,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-cg-pro-api-key"]', 'res.headers["set-cookie"]', 'req.body'],
      serializers: { req: (req: { id?: string; method?: string }) => ({ id: req.id, method: req.method }) }
    }
  });
}

export async function configureApp(app: NestFastifyApplication) {
  const config = app.get(AppConfig).value;
  const fastify = app.getHttpAdapter().getInstance();
  await app.register(helmet);
  await app.register(cookie);
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin || config.allowedOrigins.includes(origin)) callback(null, true);
      else callback(new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'Browser origin is not allowed.'), false);
    },
    credentials: true, methods: ['GET', 'POST', 'PATCH', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Idempotency-Key']
  });
  await app.register(rateLimit, {
    max: 60, timeWindow: 60000, cache: 1000,
    errorResponseBuilder: () => new ApiError(429, 'RATE_LIMITED', 'Too many requests. Retry later.')
  });
  app.useGlobalFilters(new SafeExceptionFilter());
  // Nest installs the adapter error handler at init and routes parser/plugin
  // errors through the same filter. Do not override Fastify's handler twice.
  fastify.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
  });
  fastify.addHook('onResponse', async (request, reply) => {
    request.log.info({ requestId: request.id, method: request.method, route: request.routeOptions.url, statusCode: reply.statusCode, elapsedMs: reply.elapsedTime }, 'Request completed');
  });
  const document = SwaggerModule.createDocument(app, new DocumentBuilder()
    .setTitle('Fledge API').setDescription('Paper simulation only. PostgreSQL-backed HttpOnly cookie sessions; JSON mutations require an explicitly allowed Origin. Source/numeric/freshness approval remains required: live-reference fills are disabled. No fees/slippage or real execution.')
    .setVersion('1').addCookieAuth(sessionCookieName(app.get(AppConfig)), { type: 'apiKey', in: 'cookie' }, 'session').build());
  fastify.get('/api/v1/openapi.json', async () => document);
  await app.init();
  await fastify.ready();
}

export async function bootstrap() {
  loadEnvironment();
  const config = parseApiConfig(process.env);
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, createAdapter(config.LOG_LEVEL, config.trustedProxyCidrs), { logger: false });
  await configureApp(app);
  app.enableShutdownHooks();
  await app.listen(config.PORT, config.HOST);
  app.getHttpAdapter().getInstance().log.info({ verifiedIdentity: 'postgresql-cookie-sessions', liveReferenceFills: 'disabled' }, 'Fledge started');
  return app;
}
