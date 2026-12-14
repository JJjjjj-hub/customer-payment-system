import { it, expect, afterAll, beforeAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import { snapshot, execute } from '../src/lib/api';
let server: Server;
let origin: string;
const requests: { key: string | undefined; body: string }[] = [];
beforeAll(async () => {
  server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ key: req.headers['idempotency-key'] as string, body });
    if (requests.length === 1) {
      req.socket.destroy();
      return;
    }
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        code: 'OK',
        message: 'success',
        data: { id: '9223372036854775807', amount: '0.01' },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
it('retries the frozen request without regenerating key or body after lost response', async () => {
  const body = { amount: '0.01', customerId: '9223372036854775807' };
  const op = snapshot('POST', '/api/payments', body);
  body.amount = '20.00';
  const first = await execute(op, origin);
  expect(first.status).toBe(0);
  expect(first.uncertain).toBe(true);
  const second = await execute(op, origin);
  expect(second.status).toBe(201);
  expect(second.response.data.amount).toBe('0.01');
  expect(requests[0].body).toBe('{"amount":"0.01","customerId":"9223372036854775807"}');
  expect(requests[1]).toEqual(requests[0]);
  expect(op.key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
it('validates business routes and only assigns idempotency keys to payment writes', () => {
  for (const path of [
    '/api/customers/1',
    'https://example.com/api/payments',
    '/api/payments/1/../2',
  ]) {
    expect(() => snapshot('POST', path, {})).toThrow();
  }
  expect(() => snapshot('DELETE', '/api/payments/1')).toThrow();
  expect(() => snapshot('PATCH', '/api/receivables/1/status', {})).toThrow();
  expect(snapshot('GET', '/api/customers?page=1').key).toBeUndefined();
  expect(snapshot('POST', '/api/customers', { name: '张三' }).key).toBeUndefined();
  expect(snapshot('PUT', '/api/receivables/1', { version: 0 }).body).toBe('{"version":0}');
  expect(snapshot('PATCH', '/api/contracts/1/status', { version: 0 }).key).toBeUndefined();
});
it('keeps a 503 write pending and preserves field errors on terminal 400', async () => {
  const local = createServer((req, res) => {
    res.writeHead(req.url?.includes('void') ? 400 : 503, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify(
        req.url?.includes('void')
          ? { code: 'VALIDATION_ERROR', message: 'invalid reason', data: { field: 'reason' } }
          : { code: 'RETRYABLE_CONFLICT', message: 'retry', data: null },
      ),
    );
  });
  await new Promise<void>((resolve) => local.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(local.address() as { port: number }).port}`;
  try {
    const retry = await execute(snapshot('POST', '/api/payments', {}), url);
    expect(retry.status).toBe(503);
    expect(retry.uncertain).toBe(true);
    expect(retry.ok).toBe(false);
    const invalid = await execute(snapshot('POST', '/api/payments/1/void', {}), url);
    expect(invalid.status).toBe(400);
    expect(invalid.uncertain).toBe(false);
    expect(invalid.response.data.field).toBe('reason');
  } finally {
    await new Promise<void>((resolve) => local.close(() => resolve()));
  }
});
it('keeps a write pending when response body breaks after successful headers', async () => {
  const partial = createServer((_req, res) => {
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.flushHeaders();
    res.write('{"code":');
    setTimeout(() => res.destroy(), 30);
  });
  await new Promise<void>((resolve) => partial.listen(0, '127.0.0.1', resolve));
  try {
    const record = await execute(
      snapshot('POST', '/api/payments', {}),
      `http://127.0.0.1:${(partial.address() as { port: number }).port}`,
    );
    expect(record.status).toBe(201);
    expect(record.response.code).toBe('NETWORK_ERROR');
    expect(record.uncertain).toBe(true);
  } finally {
    await new Promise<void>((resolve) => partial.close(() => resolve()));
  }
});
