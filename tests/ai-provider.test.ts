import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { callModel, parseJson, type AiCfg } from '../server/src/ai.js';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';

/* The two provider protocols against a local stand-in: request shape, answer extraction, errors. */
let srv: Server,
  url = '';
const seen: { path: string; headers: Record<string, unknown>; body: Record<string, unknown> }[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: {} };
beforeAll(async () => {
  srv = createServer((req, res) => {
    let b = '';
    req.on('data', d => (b += d));
    req.on('end', () => {
      seen.push({ path: req.url || '', headers: req.headers, body: JSON.parse(b || '{}') });
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>(ok => srv.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
});
afterAll(() => srv.close());
const anthropic: AiCfg = { provider: 'anthropic', key: 'k-1', model: 'claude-sonnet-5-5', baseUrl: '' };

describe('AI providers', () => {
  it('Anthropic: messages API with key, version and system prompt; text blocks joined', async () => {
    reply = {
      status: 200,
      body: { content: [{ type: 'text', text: '{"a":' }, { type: 'tool_use' }, { type: 'text', text: '1}' }] },
    };
    const out = await callModel({ ...anthropic, baseUrl: url }, 'SYS', 'USER');
    expect(out).toBe('{"a":1}');
    const r = seen.at(-1)!;
    expect(r.path).toBe('/v1/messages');
    expect(r.headers).toMatchObject({ 'x-api-key': 'k-1', 'anthropic-version': '2023-06-01' });
    expect(r.body).toMatchObject({
      model: 'claude-sonnet-5-5',
      system: 'SYS',
      messages: [{ role: 'user', content: 'USER' }],
    });
  });
  it('OpenAI-compatible: chat completions with bearer key and JSON mode', async () => {
    reply = { status: 200, body: { choices: [{ message: { content: '{"ok":true}' } }] } };
    const out = await callModel({ provider: 'openai', key: 'k-2', model: 'm', baseUrl: url }, 'SYS', 'USER');
    expect(out).toBe('{"ok":true}');
    const r = seen.at(-1)!;
    expect(r.path).toBe('/chat/completions');
    expect(r.headers.authorization).toBe('Bearer k-2');
    expect(r.body).toMatchObject({
      response_format: { type: 'json_object' },
      messages: [{ role: 'system' }, { role: 'user' }],
    });
  });
  it('turns provider errors, missing keys and unreachable hosts into clear 5xx errors', async () => {
    reply = { status: 401, body: { error: { message: 'invalid x-api-key' } } };
    await expect(callModel({ ...anthropic, baseUrl: url }, 's', 'u')).rejects.toMatchObject({
      status: 502,
      message: 'AI provider: invalid x-api-key',
    });
    await expect(callModel({ provider: 'openai', key: 'k', model: 'm', baseUrl: url }, 's', 'u')).rejects.toMatchObject(
      { status: 502 },
    );
    await expect(callModel({ ...anthropic, key: '' }, 's', 'u')).rejects.toMatchObject({ status: 503 });
    await expect(callModel({ provider: 'off', key: 'k', model: '', baseUrl: '' }, 's', 'u')).rejects.toMatchObject({
      status: 503,
    });
    await expect(callModel({ ...anthropic, baseUrl: 'http://127.0.0.1:1' }, 's', 'u')).rejects.toMatchObject({
      status: 502,
      message: expect.stringMatching(/unreachable/),
    });
  });
  it('reads JSON wrapped in prose or code fences and rejects the rest', () => {
    expect(parseJson('Here you go:\n```json\n{"x":[1,2]}\n```')).toEqual({ x: [1, 2] });
    expect(() => parseJson('no json here')).toThrow(/no JSON/);
    expect(() => parseJson('{"x": }')).toThrow(/not valid JSON/);
  });
  it('a real provider answer goes through the same guards (green legal status is dropped)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
    const ctx = await build({
      dataDir: dir,
      writeAccess: 'all',
      adminHash: hashPassword('pw'),
      secret: 's',
      seed: 'sample',
      secureCookie: false,
      ai: { ...anthropic, baseUrl: url },
    });
    reply = {
      status: 200,
      body: { content: [{ type: 'text', text: '{"suggested":"green","why":"fine","gaps":[],"questions":[]}' }] },
    };
    const l = await ctx.app.inject({ method: 'POST', url: '/api/login', payload: { password: 'pw' } });
    const cookie = `${l.cookies[0].name}=${l.cookies[0].value}`;
    const r = (
      await ctx.app.inject({
        method: 'POST',
        url: '/api/ai/legal',
        headers: { cookie, 'x-vantage-name': 'T' },
        payload: { cardId: 'c06' },
      })
    ).json();
    expect(r).toMatchObject({ suggested: null, note: expect.stringMatching(/only a person sets green/) });
    expect(
      String(seen.at(-1)!.body.messages && (seen.at(-1)!.body.messages as { content: string }[])[0].content),
    ).toContain('Strategy:');
    await ctx.app.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
