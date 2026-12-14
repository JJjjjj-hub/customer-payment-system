export type RequestSnapshot = Readonly<{
  id: string;
  method: 'GET' | 'POST';
  path: string;
  body?: string;
  key?: string;
  createdAt: string;
}>;
export type Envelope<T = unknown> = { code: string; message: string; data: T };
export type RequestRecord = {
  request: RequestSnapshot;
  status: number;
  response: Envelope<any>;
  raw: string;
  duration: number;
  finishedAt: string;
  uncertain: boolean;
  ok: boolean;
};
const getRoute =
  /^\/api\/(payments(?:\/[1-9]\d*)?|reports\/(summary|customers\/[1-9]\d*|payments\/daily))$/;
const postRoute = /^\/api\/payments(?:\/[1-9]\d*\/(allocations|void))?$/;
export function snapshot(
  method: string,
  path: string,
  body?: unknown,
  key?: string,
): RequestSnapshot {
  const route = path.split('?')[0];
  if (
    path.includes('#') ||
    path.includes('\\') ||
    !(method === 'GET' ? getRoute.test(route) : method === 'POST' && postRoute.test(route))
  )
    throw new Error('仅允许成员 B 公约中的 GET / POST 接口');
  return Object.freeze({
    id: crypto.randomUUID(),
    method: method as 'GET' | 'POST',
    path,
    body:
      method === 'POST'
        ? typeof body === 'string'
          ? body
          : JSON.stringify(body ?? {})
        : undefined,
    key: method === 'POST' ? (key ?? crypto.randomUUID()) : undefined,
    createdAt: new Date().toISOString(),
  });
}
export async function execute(request: RequestSnapshot, origin = ''): Promise<RequestRecord> {
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let status = 0,
    raw = '',
    response: Envelope<any>,
    ok = false;
  try {
    const res = await fetch(origin + request.path, {
      method: request.method,
      headers: {
        Accept: 'application/json',
        ...(request.method === 'POST'
          ? { 'Content-Type': 'application/json', 'Idempotency-Key': request.key ?? '' }
          : {}),
      },
      body: request.body,
      signal: controller.signal,
    });
    status = res.status;
    raw = await res.text();
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.code !== 'string' || !('data' in parsed)) throw new Error();
      response = parsed;
      ok = res.ok && parsed.code === 'OK';
    } catch {
      response = {
        code: 'INVALID_RESPONSE',
        message: '收到非公约响应，请检查后端和代理',
        data: null,
      };
    }
  } catch (error) {
    response = {
      code: 'NETWORK_ERROR',
      message:
        error instanceof Error && error.name === 'AbortError'
          ? '请求超时，结果尚未确认'
          : '连接中断或后端未启动，结果尚未确认',
      data: null,
    };
  } finally {
    clearTimeout(timer);
  }
  return {
    request,
    status,
    response,
    raw,
    duration: Math.round(performance.now() - start),
    finishedAt: new Date().toISOString(),
    uncertain:
      request.method === 'POST' &&
      (status === 0 ||
        status >= 500 ||
        response.code === 'INVALID_RESPONSE' ||
        response.code === 'NETWORK_ERROR'),
    ok,
  };
}
export class ApiFailure extends Error {
  record: RequestRecord;
  constructor(record: RequestRecord) {
    super(`${record.response.code} · ${record.response.message}`);
    this.record = record;
  }
}
