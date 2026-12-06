import { CanActivate, createParamDecorator, ExecutionContext, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiError } from './errors';
import { AccountsService } from './accounts.service';
import { SupabaseTokenVerifier } from './supabase-jwt';
import { ActorLimiter } from './actor-limiter';

export interface VerifiedActor { accountId: string }
export type ActorRequest = FastifyRequest & { verifiedActor?: VerifiedActor };

/** Supabase verifier checks signatures/issuer/audience/expiry/algorithm,
 * then maps issuer+subject to a current internal account. Never decode-only.
 * No environment switch, caller role/owner header, or custom password flow.
 */
@Injectable()
export class IdentityVerifier {
  constructor(private readonly tokens: SupabaseTokenVerifier, private readonly accounts: AccountsService) {}
  async verify(request: FastifyRequest): Promise<VerifiedActor | null> {
    const header = request.headers.authorization;
    if (!header || !this.tokens.configured()) return null;
    const rawHeaders = request.raw.rawHeaders;
    if (rawHeaders.filter((_, index) => index % 2 === 0 && rawHeaders[index]?.toLowerCase() === 'authorization').length !== 1) throw new ApiError(401, 'INVALID_AUTH_TOKEN', 'Exactly one bearer token is required.');
    const match = /^Bearer (\S+)$/i.exec(header);
    if (!match?.[1]) throw new ApiError(401, 'INVALID_AUTH_TOKEN', 'A bearer token is required.');
    const identity = await this.tokens.verify(match[1]);
    return { accountId: await this.accounts.resolveIdentity(identity.issuer, identity.subject) };
  }
}

@Injectable()
export class OwnerGuard implements CanActivate {
  constructor(private readonly verifier: IdentityVerifier, private readonly limiter: ActorLimiter) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<ActorRequest>();
    const actor = await this.verifier.verify(request);
    if (!actor) throw new ApiError(401, 'AUTH_REQUIRED', 'A configured, verified Supabase sign-in is required.');
    this.limiter.accept(actor.accountId);
    request.verifiedActor = actor;
    return true;
  }
}
export const Actor = createParamDecorator((_data: unknown, context: ExecutionContext): VerifiedActor => {
  const actor = context.switchToHttp().getRequest<ActorRequest>().verifiedActor;
  if (!actor) throw new ApiError(401, 'AUTH_REQUIRED', 'Verified sign-in is required.');
  return actor;
});
