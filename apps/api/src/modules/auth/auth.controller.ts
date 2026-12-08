import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppConfig } from '../../platform/config';
import { AccountsService } from '../../platform/accounts.service';
import { ZodPipe } from '../../platform/zod.pipe';
import { AuthService } from './auth.service';
import { AuthLimiter } from './auth-limiter';
import { BrowserMutationGuard, emailSchema, passwordSchema, sessionToken, setSessionCookie, tokenSchema } from './security';

const signUp = z.strictObject({ email: emailSchema, password: passwordSchema });
const signIn = z.strictObject({ email: emailSchema, password: z.string().min(1).max(128) });
const forgot = z.strictObject({ email: emailSchema });
const reset = z.strictObject({ token: tokenSchema, password: passwordSchema });
const credentialsBody = { type: 'object', additionalProperties: false, required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', format: 'password', minLength: 15, maxLength: 128 } } };

@ApiTags('Authentication')
@UseGuards(BrowserMutationGuard)
@Controller(['auth', 'api/v1/auth'])
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly accounts: AccountsService, private readonly config: AppConfig, private readonly limiter: AuthLimiter) {}
  @Post('sign-up')
  @ApiBody({ schema: credentialsBody })
  @ApiOperation({ summary: 'Create an email/password account and set an HttpOnly session cookie' })
  async signUp(@Body(new ZodPipe(signUp)) body: z.infer<typeof signUp>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const previous = sessionToken(request, this.config);
    await this.limiter.accept('sign-up', request.ip, body.email);
    const session = await this.auth.signUp(body.email, body.password, previous);
    const state = await this.accounts.ownState(session.accountId);
    setSessionCookie(reply, this.config, session.token);
    return state;
  }
  @Post('sign-in')
  @HttpCode(200)
  @ApiBody({ schema: { ...credentialsBody, properties: { ...credentialsBody.properties, password: { type: 'string', format: 'password', minLength: 1, maxLength: 128 } } } })
  async signIn(@Body(new ZodPipe(signIn)) body: z.infer<typeof signIn>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const previous = sessionToken(request, this.config);
    await this.limiter.accept('sign-in', request.ip, body.email);
    const session = await this.auth.signIn(body.email, body.password, previous);
    const state = await this.accounts.ownState(session.accountId);
    setSessionCookie(reply, this.config, session.token);
    return state;
  }
  @Post('sign-out')
  @HttpCode(204)
  @ApiBody({ schema: { type: 'object', additionalProperties: false } })
  async signOut(@Body(new ZodPipe(z.strictObject({}))) _body: Record<string, never>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.auth.signOut(sessionToken(request, this.config));
    setSessionCookie(reply, this.config);
  }
  @Post('forgot-password')
  @HttpCode(202)
  @ApiBody({ schema: { type: 'object', additionalProperties: false, required: ['email'], properties: { email: { type: 'string', format: 'email' } } } })
  async forgot(@Body(new ZodPipe(forgot)) body: z.infer<typeof forgot>, @Req() request: FastifyRequest) {
    await this.limiter.accept('forgot-password', request.ip, body.email);
    await this.auth.forgotPassword(body.email);
    return { message: 'If an account exists, a password reset email will be sent.' };
  }
  @Post('reset-password')
  @HttpCode(204)
  @ApiBody({ schema: { type: 'object', additionalProperties: false, required: ['token', 'password'], properties: { token: { type: 'string', minLength: 43, maxLength: 43 }, password: credentialsBody.properties.password } } })
  async reset(@Body(new ZodPipe(reset)) body: z.infer<typeof reset>, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.limiter.accept('reset-password', request.ip);
    await this.auth.resetPassword(body.token, body.password);
    setSessionCookie(reply, this.config);
  }
}
