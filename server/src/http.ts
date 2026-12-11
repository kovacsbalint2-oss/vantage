import type { FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { COLLECTIONS } from '@vantage/shared';
import type { Store } from './store.js';
import { VERSION } from './version.js';

/** request size: most writes are small; only the workspace import carries a whole export */
export const BODY_LIMIT = 2 * 1024 * 1024;
const IMPORT_LIMIT = 50 * 1024 * 1024;

/** limits per minute for the routes that cost money or invite guessing */
const LIMITS: [RegExp, number][] = [
  [/^\/api\/(ai|ai-improve)\//, 30],
  [/^\/api\/(login|admin\/login|password)/, 10],
];
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** HTTP hardening and operations: security headers and CSP, a same-origin check on writes (CSRF), rate limits,
 *  per-route body limits, liveness, readiness and Prometheus metrics */
export async function registerHttpBasics(app: FastifyInstance, store: Store, metricsToken = '') {
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  });
  await app.register(rateLimit, { global: false });
  app.addHook('onRoute', r => {
    const lim = LIMITS.find(([re]) => re.test(r.url));
    if (lim) r.config = { ...(r.config as object), rateLimit: { max: lim[1], timeWindow: '1 minute' } };
    if (r.url.startsWith('/api/admin/import')) r.bodyLimit = IMPORT_LIMIT;
  });
  /* CSRF: a browser always sends Origin on cross-site writes; it must name this host. Requests without Origin
     (curl, server-to-server) carry no ambient cookies of a victim and pass. */
  app.addHook('onRequest', async (r, rep) => {
    if (!UNSAFE.has(r.method) || !r.url.startsWith('/api/')) return;
    const origin = r.headers.origin;
    if (!origin) return;
    const host = r.headers['x-forwarded-host'] || r.headers.host;
    let ok = false;
    try {
      ok = new URL(origin).host === host;
    } catch {
      ok = false;
    }
    if (!ok) return rep.code(403).send({ error: 'Cross-site request refused.' });
  });
  const counts = new Map<string, number>();
  app.addHook('onResponse', async (r, rep) => {
    const k = `${r.method}|${Math.floor(rep.statusCode / 100)}xx`;
    counts.set(k, (counts.get(k) || 0) + 1);
  });
  /* liveness: the process answers */
  app.get('/healthz', async () => ({ status: 'ok', version: VERSION }));
  /* readiness: the data is loaded and the last write reached the disk */
  app.get('/readyz', async (_r, rep) => {
    const h = store.health();
    return rep.code(h.ok ? 200 : 503).send({ status: h.ok ? 'ready' : 'not ready', ...h });
  });
  if (metricsToken)
    app.get('/metrics', async (r, rep) => {
      if (r.headers.authorization !== `Bearer ${metricsToken}`) return rep.code(401).send('unauthorized\n');
      const h = store.health();
      const lines = [
        '# HELP vantage_info Build information.',
        '# TYPE vantage_info gauge',
        `vantage_info{version="${VERSION}",storage="${h.storage}",schema="${h.schema}"} 1`,
        '# TYPE vantage_records gauge',
        ...COLLECTIONS.map(c => `vantage_records{collection="${c}"} ${store.list(c).length}`),
        '# TYPE vantage_change_seq counter',
        `vantage_change_seq ${h.seq}`,
        '# TYPE vantage_write_ok gauge',
        `vantage_write_ok ${h.ok ? 1 : 0}`,
        '# TYPE vantage_http_responses_total counter',
        ...[...counts].map(([k, n]) => {
          const [m, s] = k.split('|');
          return `vantage_http_responses_total{method="${m}",status="${s}"} ${n}`;
        }),
        '# TYPE process_resident_memory_bytes gauge',
        `process_resident_memory_bytes ${process.memoryUsage().rss}`,
        '# TYPE process_uptime_seconds gauge',
        `process_uptime_seconds ${Math.round(process.uptime())}`,
      ];
      return rep.type('text/plain; version=0.0.4').send(lines.join('\n') + '\n');
    });
}
