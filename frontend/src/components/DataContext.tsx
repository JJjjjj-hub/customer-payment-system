import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiFailure,
  execute,
  snapshot,
  type RequestRecord,
  type RequestSnapshot,
} from '../lib/api';
const HISTORY_KEY = 'receipts:history:v1',
  PENDING_KEY = 'receipts:pending:v1';
function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
type ContextValue = {
  history: RequestRecord[];
  pending: RequestSnapshot | null;
  busy: boolean;
  revision: number;
  storageError: boolean;
  send: (request: RequestSnapshot, track?: boolean) => Promise<RequestRecord>;
  read: <T>(path: string) => Promise<T>;
  clearHistory: () => void;
};
const Context = createContext<ContextValue | null>(null);
export function DataProvider({ children }: { children: ReactNode }) {
  const [history, setHistory] = useState<RequestRecord[]>(() => load(HISTORY_KEY, []));
  const [pending, setPending] = useState<RequestSnapshot | null>(() => load(PENDING_KEY, null));
  const [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0),
    [storageError, setStorageError] = useState(false);
  const pendingRef = useRef(pending),
    writing = useRef(false);
  const persist = useCallback((key: string, value: unknown) => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      setStorageError(true);
      return false;
    }
  }, []);
  const send = useCallback(
    async (request: RequestSnapshot, track = false) => {
      const write = request.method !== 'GET';
      const idempotent = write && request.key !== undefined;
      if (write) {
        if (writing.current) throw new Error('写请求正在执行，请等待');
        if (pendingRef.current && JSON.stringify(pendingRef.current) !== JSON.stringify(request))
          throw new Error('先处理待确认请求，避免重复登记');
        // Persist before transmission: a refresh must not silently create a new operation.
        if (idempotent) {
          if (!persist(PENDING_KEY, request))
            throw new Error('无法保存待确认请求，请允许此站点使用会话存储后重试');
          pendingRef.current = request;
          setPending(request);
        }
        writing.current = true;
        setBusy(true);
      }
      try {
        const result = await execute(request);
        if (track || idempotent)
          setHistory((previous) => {
            const next = [result, ...previous].slice(0, 40);
            persist(HISTORY_KEY, next);
            return next;
          });
        if (idempotent && !result.uncertain) {
          pendingRef.current = null;
          setPending(null);
          persist(PENDING_KEY, null);
        }
        if (write && result.ok) setRevision((v) => v + 1);
        return result;
      } finally {
        if (write) {
          writing.current = false;
          setBusy(false);
        }
      }
    },
    [persist],
  );
  const read = useCallback(
    async <T,>(path: string) => {
      const r = await send(snapshot('GET', path));
      if (!r.ok) throw new ApiFailure(r);
      return r.response.data as T;
    },
    [send],
  );
  return (
    <Context.Provider
      value={{
        history,
        pending,
        busy,
        revision,
        storageError,
        send,
        read,
        clearHistory: () => {
          setHistory([]);
          persist(HISTORY_KEY, []);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useData() {
  const v = useContext(Context);
  if (!v) throw new Error('缺少 DataProvider');
  return v;
}
export function useResource<T>(path: string | null) {
  const { read, revision } = useData();
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({
    data: null,
    error: '',
    loading: !!path,
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    if (!path) {
      setState({ data: null, error: '', loading: false });
      return;
    }
    setState({ data: null, error: '', loading: true });
    read<T>(path)
      .then((data) => {
        if (active) setState({ data, error: '', loading: false });
      })
      .catch((e) => {
        if (active) setState({ data: null, error: String(e.message ?? e), loading: false });
      });
    return () => {
      active = false;
    };
  }, [path, read, revision, tick]);
  return { ...state, reload: () => setTick((v) => v + 1) };
}
