import { CanActivate, createParamDecorator, ExecutionContext, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiError } from './errors';
import { ActorLimiter } from './actor-limiter';
import { AppConfig } from './config';
import { AuthService } from '../modules/auth/auth.service';
import { BrowserMutationGuard, sessionToken } from '../modules/auth/security';

export interface VerifiedActor { accountId: string }
export type ActorRequest = FastifyRequest & { verifiedActor?: VerifiedActor };

/** Only an unexpired PostgreSQL session establishes identity. Caller IDs,
 * bearer/query credentials and role headers never grant authority. */
@Injectable()
export class IdentityVerifier {
  constructor(private readonly auth: AuthService, private readonly config: AppConfig) {}
  async verify(request: FastifyRequest): Promise<VerifiedActor | null> {
    const token = sessionToken(request, this.config);
    return token ? this.auth.verifySession(token) : null;
  }
}

@Injectable()
export class OwnerGuard implements CanActivate {
  constructor(private readonly verifier: IdentityVerifier, private readonly limiter: ActorLimiter, private readonly browser: BrowserMutationGuard) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<ActorRequest>();
    const actor = await this.verifier.verify(request);
    if (!actor) throw new ApiError(401, 'AUTH_REQUIRED', 'A valid signed-in session is required.');
    // A tab can still hold a previous view after a cookie change. This header
    // can only reject a mismatch; it never grants authority.
    const expected = request.headers['x-practice-account'];
    if (expected !== undefined && expected !== actor.accountId) throw new ApiError(401, 'AUTH_REQUIRED', 'The selected practice account changed.');
    this.browser.assert(request);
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
