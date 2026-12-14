import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBody, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { accountRoleSchema, accountStateSchema } from '@fledge/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppConfig } from '../../platform/config';
import { ApiError } from '../../platform/errors';
import { ApiErrorResponse } from '../../platform/api-error-response';
import { openApiSchema, ZodPipe } from '../../platform/zod.pipe';
import { AuthService } from './auth.service';
import { AuthLimiter } from './auth-limiter';
import { BrowserMutationGuard, emailSchema, passwordSchema, sessionToken, setSessionCookie, tokenSchema } from './security';

const signUp = z.strictObject({ email: emailSchema, password: passwordSchema, role: accountRoleSchema.default('teen') });
const signIn = z.strictObject({ email: emailSchema, password: z.string().min(1).max(128) });
const forgot = z.strictObject({ email: emailSchema });
const reset = z.strictObject({ token: tokenSchema, password: passwordSchema });
const credentialsBody = { type: 'object', additionalProperties: false, required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', format: 'password', minLength: 15, maxLength: 128 } } };
const sessionHeaders = { 'Set-Cookie': { description: 'Fresh HttpOnly account session cookie.', schema: { type: 'string' } } };
const clearSessionHeaders = { 'Set-Cookie': { description: 'Expires the account session cookie.', schema: { type: 'string' } } };
const account = openApiSchema(accountStateSchema);

@ApiTags('Authentication')
@ApiErrorResponse(400, 'Invalid JSON or an unsupported request body or field.')
@ApiErrorResponse(403, 'The request needs an allowed same-site browser origin.')
@ApiErrorResponse(413, 'The request body exceeds the size limit.')
@ApiErrorResponse(415, 'Send the request as application/json.')
@ApiErrorResponse(429, 'The request rate limit was reached.')
@ApiErrorResponse(503, 'Persistence or authentication capacity is unavailable.')
@UseGuards(BrowserMutationGuard)
@Controller(['auth', 'api/v1/auth'])
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: AppConfig, private readonly limiter: AuthLimiter) {}
  @Post('sign-up')
  @ApiBody({ schema: { ...credentialsBody, properties: {
    ...credentialsBody.properties,
    role: { type: 'string', enum: accountRoleSchema.options, default: 'teen', description: 'Starting view after sign-in. An accepted family invitation grants access to a linked learner.' }
  } } })
  @ApiOperation({ summary: 'Sign up with a teen or parent starting view' })
  @ApiCreatedResponse({ description: 'Account created and signed in. The new account has a null activeRoundId.', schema: account, headers: sessionHeaders })
  @ApiErrorResponse(401, 'AUTH_REQUIRED when a presented session cookie is malformed or duplicated.')
  @ApiErrorResponse(409, 'ACCOUNT_UNAVAILABLE when the normalized email is already registered.')
  async signUp(@Body(new ZodPipe(signUp)) body: z.infer<typeof signUp>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const previous = sessionToken(request, this.config);
    await this.limiter.accept('sign-up', request.ip, body.email);
    const session = await this.auth.signUp(body.email, body.password, previous, body.role);
    setSessionCookie(reply, this.config, session.token);
    return session.state;
  }
  @Post('sign-in')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Restore account state and rotate the session cookie.', schema: account, headers: sessionHeaders })
  @ApiErrorResponse(401, 'INVALID_CREDENTIALS for an unknown email or wrong password. AUTH_REQUIRED for an invalid cookie format.')
  @ApiBody({ schema: { ...credentialsBody, properties: { ...credentialsBody.properties, password: { type: 'string', format: 'password', minLength: 1, maxLength: 128 } } } })
  async signIn(@Body(new ZodPipe(signIn)) body: z.infer<typeof signIn>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const previous = sessionToken(request, this.config);
    await this.limiter.accept('sign-in', request.ip, body.email);
    const session = await this.auth.signIn(body.email, body.password, previous);
    setSessionCookie(reply, this.config, session.token);
    return session.state;
  }
  @Post('sign-out')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'The presented session is revoked. The response body is empty.', headers: clearSessionHeaders })
  @ApiErrorResponse(401, 'AUTH_REQUIRED when a presented session cookie is malformed or duplicated.')
  @ApiBody({ schema: { type: 'object', additionalProperties: false } })
  async signOut(@Body(new ZodPipe(z.strictObject({}))) _body: Record<string, never>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = sessionToken(request, this.config);
    const expected = request.headers['x-practice-account'];
    if (token && expected !== undefined) {
      const owner = await this.auth.verifySession(token);
      if (owner && owner.accountId !== expected) throw new ApiError(401, 'AUTH_REQUIRED', 'The signed-in account changed.');
    }
    await this.auth.signOut(token);
    setSessionCookie(reply, this.config);
  }
  @Post('forgot-password')
  @HttpCode(202)
  @ApiAcceptedResponse({ description: 'Known and unknown addresses receive the same acknowledgement.', schema: openApiSchema(z.strictObject({ message: z.string() })) })
  @ApiErrorResponse(503, 'AUTH_RECOVERY_UNAVAILABLE when mail is unconfigured or delivery capacity is full. Persistence can also be unavailable.')
  @ApiBody({ schema: { type: 'object', additionalProperties: false, required: ['email'], properties: { email: { type: 'string', format: 'email' } } } })
  async forgot(@Body(new ZodPipe(forgot)) body: z.infer<typeof forgot>, @Req() request: FastifyRequest) {
    await this.limiter.accept('forgot-password', request.ip, body.email);
    await this.auth.forgotPassword(body.email);
    return { message: 'If an account exists, a password reset email will be sent.' };
  }
  @Post('reset-password')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Password changed, all prior sessions revoked and the response body is empty.', headers: clearSessionHeaders })
  @ApiErrorResponse(400, 'INVALID_RESET_TOKEN for an invalid, expired or used link. Invalid fields or JSON also return 400.')
  @ApiBody({ schema: { type: 'object', additionalProperties: false, required: ['token', 'password'], properties: { token: { type: 'string', minLength: 43, maxLength: 43 }, password: credentialsBody.properties.password } } })
  async reset(@Body(new ZodPipe(reset)) body: z.infer<typeof reset>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.limiter.accept('reset-password', request.ip);
    await this.auth.resetPassword(body.token, body.password);
    setSessionCookie(reply, this.config);
  }
}
