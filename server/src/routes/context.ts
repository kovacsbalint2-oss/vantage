import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Collection, Role } from '@vantage/shared';
import type { Store } from '../store.js';
import type { Users, User } from '../users.js';
import type { AiCfg } from '../ai.js';
import type { JiraCfg } from '../jira.js';
import type { Cfg } from '../app.js';

/** what every route module gets from the server: the store, configuration and the request helpers */
export interface Ctx {
  app: FastifyInstance;
  store: Store;
  cfg: Cfg;
  ai: AiCfg;
  jc: JiraCfg;
  users: Users | null;
  userOf: (r: FastifyRequest) => User | undefined;
  role: (r: FastifyRequest) => Role;
  who: (r: FastifyRequest) => string;
  /** throws unless the request may write (admin = admin only); returns the author name for the log */
  writer: (r: FastifyRequest, admin?: boolean) => string;
  isCol: (c: string) => c is Collection;
}
