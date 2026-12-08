import { Injectable, OnModuleInit } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { newToken } from './security';
import { ApiError } from '../../platform/errors';

@Injectable()
export class PasswordHasher implements OnModuleInit {
  private dummyHash!: string;
  private active = 0;
  async onModuleInit() { this.dummyHash = await this.hash(newToken()); }
  private async bounded<T>(operation: () => Promise<T>) {
    // Bound native Argon2 memory as well as request frequency. No unbounded queue.
    if (this.active >= 4) throw new ApiError(503, 'AUTH_CAPACITY', 'Authentication is temporarily busy. Retry later.');
    this.active++;
    try { return await operation(); } finally { this.active--; }
  }
  hash(password: string) {
    // Numeric enum value 2 is Argon2id; the package declares ambient const enums,
    // which cannot be imported with this workspace's isolatedModules setting.
    return this.bounded(() => hash(password, { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1, outputLen: 32 }));
  }
  async verify(password: string, encoded?: string) {
    const valid = await this.bounded(() => verify(encoded ?? this.dummyHash, password));
    return encoded !== undefined && valid;
  }
}
