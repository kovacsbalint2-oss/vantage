import { z } from 'zod';
import { COLLECTIONS } from '@vantage/shared';
import { SCHEMAS } from '@vantage/shared/schema';
import { VERSION } from './version.js';

/** OpenAPI 3.1 description of the HTTP API. The record schemas come from the same zod schemas the server enforces, so
 *  the document cannot drift from the checks. Served at /api/openapi.json and written to docs/openapi.json. */

type Op = { summary: string; tags: string[]; [k: string]: unknown };
const ok = (description: string, schema?: unknown) => ({
  200: { description, ...(schema ? { content: { 'application/json': { schema } } } : {}) },
});
const errors = {
  400: {
    description: 'Bad request',
    content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
  },
  403: { description: 'Not allowed for this role' },
  404: { description: 'Not found' },
  409: { description: 'Conflict: the record changed since it was read; the response carries the conflicts' },
  422: { description: 'The record does not fit its schema' },
};
const body = (schema: unknown) => ({ required: true, content: { 'application/json': { schema } } });
const op = (summary: string, tags: string[], extra: Record<string, unknown> = {}): Op => ({
  summary,
  tags,
  responses: { ...ok('OK'), ...errors },
  ...extra,
});
const p = (name: string, description: string) => ({
  name,
  in: 'path',
  required: true,
  schema: { type: 'string' },
  description,
});

export function openApi() {
  const schemas: Record<string, unknown> = {
    Error: { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] },
    Patch: {
      type: 'object',
      description:
        'Three-way merge: `base` holds the values the client saw for the fields in `set`; a field changed by someone else in the meantime is a conflict.',
      properties: {
        baseRev: { type: 'integer' },
        base: { type: 'object' },
        set: { type: 'object' },
        reason: { type: 'string' },
        force: { type: 'array', items: { type: 'string' } },
      },
      required: ['baseRev', 'base', 'set'],
    },
  };
  for (const c of COLLECTIONS) schemas[c] = z.toJSONSchema(SCHEMAS[c], { io: 'input', unrepresentable: 'any' });
  const paths = apiPaths();
  return {
    openapi: '3.1.0',
    info: {
      title: 'Vantage API',
      version: VERSION,
      license: { name: 'Apache-2.0', identifier: 'Apache-2.0' },
      description:
        'Writes need the `x-vantage-name` header in open mode, or a session cookie in accounts mode. Cross-site writes are refused.',
    },
    paths,
    components: { schemas },
  };
}

function apiPaths() {
  const col = { name: 'col', in: 'path', required: true, schema: { type: 'string', enum: [...COLLECTIONS] } };
  const paths: Record<string, Record<string, Op>> = {
    '/api/data': { get: op('Every record of the workspace and the current change sequence', ['records']) },
    '/api/changes': {
      get: op('Changes after a sequence number (410: too old, reload /api/data)', ['records'], {
        parameters: [{ name: 'since', in: 'query', schema: { type: 'integer' } }],
      }),
    },
    '/api/events': {
      get: op('Server-sent events: `change` per write, `reload` when the client is too far behind', ['records']),
    },
    '/api/{col}': {
      post: op('Create a record', ['records'], {
        parameters: [col],
        requestBody: body({ type: 'object', properties: { data: { type: 'object' }, reason: { type: 'string' } } }),
      }),
    },
    '/api/{col}/{id}': {
      patch: op('Change fields of a record (three-way merge)', ['records'], {
        parameters: [col, p('id', 'record id')],
        requestBody: body({ $ref: '#/components/schemas/Patch' }),
      }),
      delete: op('Move a record to the trash', ['records'], { parameters: [col, p('id', 'record id')] }),
    },
    '/api/batch': {
      post: op('Several creates, updates and deletes as one transaction', ['records'], {
        requestBody: body({ type: 'object', properties: { ops: { type: 'array', items: { type: 'object' } } } }),
      }),
    },
    '/api/log': { get: op('Change log, newest first', ['history']) },
    '/api/trash': { get: op('Deleted records', ['history']) },
    '/api/trash/{id}/restore': {
      post: op('Restore from the trash', ['history'], { parameters: [p('id', 'trash id')] }),
    },
    '/api/versions/{col}/{id}': {
      get: op('Earlier versions of a concept or the strategy', ['history'], {
        parameters: [col, p('id', 'record id')],
      }),
    },
    '/api/me': { get: op('Who is asking, their role and what is switched on', ['access']) },
    '/api/login': { post: op('Sign in (accounts mode); rate limited', ['access']) },
    '/api/logout': { post: op('Sign out', ['access']) },
    '/api/ai/{task}': {
      post: op('Run an AI task; the answer is a proposal, never a write. Rate limited.', ['ai'], {
        parameters: [p('task', 'task name')],
      }),
    },
    '/api/pi/{q}/draft': {
      get: op('Rule-based draft of PI goals from the roadmap', ['planning'], { parameters: [p('q', 'quarter')] }),
    },
    '/api/admin/export.json': { get: op('Workspace export (admin)', ['admin']) },
    '/api/admin/import/check': { post: op('Check an export before importing it (admin)', ['admin']) },
    '/api/admin/import': {
      post: op('Replace the workspace with an export; a snapshot is taken first (admin)', ['admin']),
    },
    '/api/admin/snapshots': {
      get: op('Snapshots, newest first (admin)', ['admin']),
      post: op('Take a snapshot now (admin)', ['admin']),
    },
    '/healthz': { get: op('Liveness', ['operations']) },
    '/readyz': { get: op('Readiness: data loaded and the last write stored (503 otherwise)', ['operations']) },
    '/metrics': { get: op('Prometheus metrics; needs `Authorization: Bearer $METRICS_TOKEN`', ['operations']) },
  };
  return paths;
}
