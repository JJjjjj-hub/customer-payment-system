import { useState } from 'react';
import { useData } from './DataContext';
import { snapshot, type RequestSnapshot, type RequestRecord } from '../lib/api';
import { Notice, Button } from './ui';
export function useWrite() {
  const { send, busy, pending } = useData();
  const [error, setError] = useState(''),
    [last, setLast] = useState<RequestRecord | null>(null),
    [operation, setOperation] = useState<RequestSnapshot | null>(null);
  async function dispatch(op: RequestSnapshot, onSuccess: (record: RequestRecord) => void) {
    setError('');
    setOperation(op);
    try {
      const r = await send(op, true);
      setLast(r);
      if (r.ok) {
        setOperation(null);
        onSuccess(r);
      } else
        setError(
          `${r.status || '网络异常'} · ${r.response.code} · ${r.response.message}${r.response.data?.field ? `（字段 ${r.response.data.field}）` : ''}`,
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return {
    error,
    setError,
    last,
    busy,
    pending,
    operation,
    submit: (path: string, body: unknown, success: (r: RequestRecord) => void) =>
      dispatch(snapshot('POST', path, body), success),
    retry: (success: (r: RequestRecord) => void) => operation && dispatch(operation, success),
  };
}
export function WriteFeedback({
  write,
  onSuccess,
}: {
  write: ReturnType<typeof useWrite>;
  onSuccess: (r: RequestRecord) => void;
}) {
  return (
    <>
      {write.error && <Notice tone="error">{write.error}</Notice>}
      {write.last?.uncertain && write.operation && (
        <Notice tone="warning">
          <strong>此操作结果尚未确认</strong>
          <p>保持原请求与原幂等键重试。刷新页面后也可前往“接口测试”恢复此请求。</p>
          <Button disabled={write.busy} onClick={() => write.retry(onSuccess)}>
            原请求重试
          </Button>
        </Notice>
      )}
    </>
  );
}
