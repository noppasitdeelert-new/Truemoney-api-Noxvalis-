import type { Role } from '@prisma/client';

export interface AuthContext {
  type: 'user' | 'api-token';
  userId: string;
  role: Role;
  scopes: string[];
  apiTokenId?: string;
  rateLimitPerMin?: number;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      requestStartedAt?: number;
    }
  }
}

export {};
