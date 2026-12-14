import { useRef, useState } from 'react';
import { IconPlayerPlay, IconRefresh, IconCopy, IconHistory, IconTrash } from '@tabler/icons-react';
import { useData } from '../components/DataContext';
import { snapshot, type RequestSnapshot, type RequestRecord } from '../lib/api';
import { today, daysAgo, validId } from '../lib/domain';
import {
  PageTitle,
  Panel,
  TextField,
  SelectField,
  TextAreaField,
  Button,
  Notice,
  Badge,
  Empty,
} from '../components/ui';
const routes = {
  list: { name: 'GET · 回款列表', method: 'GET', path: '/api/payments', query: 'page=1&size=20' },
  detail: { name: 'GET · 回款详情', method: 'GET', path: '/api/payments/{id}', query: '' },
  create: { name: 'POST · 登记回款', method: 'POST', path: '/api/payments', query: '' },
  allocate: {
    name: 'POST · 追加核销',
    method: 'POST',
    path: '/api/payments/{id}/allocations',
    query: '',
  },
  void: { name: 'POST · 作废回款', method: 'POST', path: '/api/payments/{id}/void', query: '' },
  summary: { name: 'GET · 系统汇总', method: 'GET', path: '/api/reports/summary', query: '' },
  customer: {
    name: 'GET · 客户汇总',
    method: 'GET',
    path: '/api/reports/customers/{id}',
    query: '',
  },
  daily: {
    name: 'GET · 每日回款',
    method: 'GET',
    path: '/api/reports/payments/daily',
    query: `dateFrom=${daysAgo(13)}&dateTo=${today()}`,
  },
} as const;
type Route = keyof typeof routes;
function defaultBody(route: Route) {
  return JSON.stringify(
    route === 'create'
      ? {
          customerId: '1',
          paymentDate: today(),
          amount: '5000.00',
          method: 'BANK_TRANSFER',
          allocations: [
            { receivableId: '1', amount: '3000.00' },
            { receivableId: '2', amount: '1500.00' },
          ],
        }
      : route === 'allocate'
        ? { allocations: [{ receivableId: '1', amount: '500.00' }] }
        : { reason: '登记有误' },
    null,
    2,
  );
}
export function ApiLab() {
  const { history, pending, busy, send, clearHistory } = useData();
  const [route, setRoute] = useState<Route>('list'),
    [id, setId] = useState('1'),
    [params, setParams] = useState<string>(routes.list.query),
    [body, setBody] = useState(''),
    [key, setKey] = useState(() => crypto.randomUUID() as string),
    [error, setError] = useState(''),
    [running, setRunning] = useState(false),
    [selected, setSelected] = useState<RequestRecord | null>(null),
    [last, setLast] = useState<RequestSnapshot | null>(null),
    [copied, setCopied] = useState(false);
  const sending = useRef(false);
  const r = routes[route];
  function select(value: Route) {
    setRoute(value);
    setParams(routes[value].query);
    setBody(defaultBody(value));
    setKey(crypto.randomUUID());
    setError('');
  }
  async function dispatch(op: RequestSnapshot) {
    if (sending.current) return;
    sending.current = true;
    setRunning(true);
    setError('');
    setCopied(false);
    setLast(op);
    try {
      setSelected(await send(op, true));
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      sending.current = false;
      setRunning(false);
    }
  }
  function submit() {
    if (r.path.includes('{id}') && !validId(id)) {
      setError('路径 ID 必须为有效的正整数字符串');
      return;
    }
    try {
      const path =
        r.path.replace('{id}', id) + (params.trim() ? `?${params.trim().replace(/^\?/, '')}` : '');
      void dispatch(snapshot(r.method, path, body, key));
    } catch (e) {
      setError(String(e));
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(selected, null, 2));
      setCopied(true);
    } catch {
      setError('无法访问剪贴板，可直接选中响应文本复制。');
    }
  }
  const locked = running || busy;
  return (
    <>
      <PageTitle
        title="接口测试"
        description="直接调用成员 B 接口，保留原始请求、业务错误和幂等响应。"
        action={
          <Badge appearance="tint" color="brand">
            8个接口 · B 已接入
          </Badge>
        }
      />
      {pending && (
        <Panel title="待确认写请求" subtitle="该请求已保存到当前标签页会话，刷新后仍可恢复。">
          <Notice tone="warning">
            先用原幂等键、原请求体重试确认结果，再发起新的财务操作。请勿另开标签页重复登记。
          </Notice>
          <pre className="code-block">{JSON.stringify(pending, null, 2)}</pre>
          <Button
            appearance="primary"
            disabled={locked}
            icon={<IconRefresh size={17} />}
            onClick={() => void dispatch(pending)}
          >
            恢复并重试原请求
          </Button>
        </Panel>
      )}
      <div className="lab-grid">
        <Panel title="请求编辑器" subtitle="可故意输入非法字段或 JSON，验证后端错误响应。">
          <div className="form-stack">
            <SelectField
              label="接口"
              value={route}
              options={Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, v.name]))}
              onChange={(v) => select(v as Route)}
            />
            <div className="endpoint">
              <Badge appearance="filled" color={r.method === 'POST' ? 'brand' : 'success'}>
                {r.method}
              </Badge>
              <code>{r.path.replace('{id}', id || '{id}')}</code>
            </div>
            {r.path.includes('{id}') && <TextField label="路径 ID" value={id} onChange={setId} />}
            <TextField
              label="查询字符串"
              value={params}
              onChange={setParams}
              hint="原样发送，例如 dateFrom=2026-01-01&dateTo=2026-01-31"
            />
            {r.method === 'POST' && (
              <>
                <div className="field-with-action">
                  <TextField label="Idempotency-Key" value={key} onChange={setKey} />
                  <Button
                    disabled={locked || !!pending}
                    onClick={() => setKey(crypto.randomUUID())}
                  >
                    生成新键
                  </Button>
                </div>
                <div className="code-input">
                  <TextAreaField
                    label="JSON 请求体"
                    value={body}
                    onChange={setBody}
                    hint="不做业务预校验；数值仍应使用带引号的字符串。"
                  />
                </div>
                <Notice tone="warning">
                  POST 将真实写入当前后端数据库。仅向独立演示库发送测试数据。
                </Notice>
              </>
            )}
            {error && <Notice tone="error">{error}</Notice>}
            <div className="actions">
              <Button
                appearance="primary"
                icon={<IconPlayerPlay size={17} />}
                disabled={locked || (r.method === 'POST' && !!pending)}
                onClick={submit}
              >
                {running ? '正在请求…' : '发送请求'}
              </Button>
              <Button
                icon={<IconRefresh size={17} />}
                disabled={locked || !last || (!!pending && pending.id !== last.id)}
                onClick={() => last && void dispatch(last)}
              >
                按原请求重发
              </Button>
            </div>
          </div>
        </Panel>
        <Panel
          title="响应结果"
          action={
            selected && (
              <Button appearance="subtle" icon={<IconCopy size={16} />} onClick={() => void copy()}>
                {copied ? '已复制' : '复制'}
              </Button>
            )
          }
        >
          {selected ? (
            <div data-testid="lab-response">
              <div className="response-meta">
                <Badge appearance="tint" color={selected.ok ? 'success' : 'danger'}>
                  HTTP {selected.status || '网络异常'}
                </Badge>
                <strong>{selected.response.code}</strong>
                <span>{selected.duration} ms</span>
              </div>
              <pre className="code-block response">
                {selected.raw || JSON.stringify(selected.response, null, 2)}
              </pre>
              {selected.uncertain && (
                <Notice tone="warning">结果未确认，可从上方恢复原请求。不会自动生成新键。</Notice>
              )}
              <details className="request-details">
                <summary>查看原始请求与幂等键</summary>
                <pre className="code-block">{JSON.stringify(selected.request, null, 2)}</pre>
              </details>
            </div>
          ) : (
            <Empty
              title="等待发送请求"
              description="响应会显示 HTTP 状态码、业务 code 和原始响应体。"
            />
          )}
        </Panel>
      </div>
      <Panel
        title="请求历史"
        subtitle="仅保留本标签页最近40次业务写入与手动测试请求；数据不会上传到外部服务。"
        action={
          <div className="actions">
            <span data-testid="history-count">{history.length} 次</span>
            <Button
              appearance="subtle"
              icon={<IconTrash size={17} />}
              onClick={clearHistory}
              disabled={locked || !history.length}
            >
              清空历史
            </Button>
          </div>
        }
      >
        {history.length ? (
          <div className="history-list">
            {history.map((h, i) => (
              <button
                key={`${h.request.id}-${h.finishedAt}-${i}`}
                className={`history-item ${selected === h ? 'selected' : ''}`}
                onClick={() => {
                  setSelected(h);
                  setLast(h.request);
                  setError('');
                }}
              >
                <IconHistory size={17} />
                <span className="history-method">{h.request.method}</span>
                <code>{h.request.path}</code>
                <span className={h.ok ? 'text-success' : 'text-error'}>
                  {h.status || '断开'} · {h.response.code}
                </span>
                <time>{new Date(h.finishedAt).toLocaleTimeString('zh-CN')}</time>
              </button>
            ))}
          </div>
        ) : (
          <Empty
            title="暂无请求历史"
            description="在业务页提交操作或手动发送接口测试后，这里将保留记录。"
          />
        )}
      </Panel>
      <p className="page-footnote">
        幂等重放可能返回旧成功快照。核对当前余额请重新 GET
        详情或统计；成功写入后业务页会自动重新读取。
      </p>
    </>
  );
}
