import { useEffect, useState } from 'react';
import { Button, Badge } from '@fluentui/react-components';
import {
  IconChartBar,
  IconLayoutDashboard,
  IconUsers,
  IconFileDescription,
  IconCalendarDollar,
  IconReceipt,
  IconTerminal2,
  IconMenu2,
  IconX,
  IconChevronRight,
  IconDatabase,
  IconRefresh,
} from '@tabler/icons-react';
import { useData, useResource } from './components/DataContext';
import { Notice } from './components/ui';
import { Dashboard } from './pages/Dashboard';
import { Payments } from './pages/Payments';
import { Reports } from './pages/Reports';
import { Pending } from './pages/Pending';
import { ApiLab } from './pages/ApiLab';
import type { Summary } from './lib/domain';
const nav = [
  { id: 'overview', name: '资金总览', icon: IconLayoutDashboard },
  { id: 'customers', name: '客户管理', icon: IconUsers, pending: true },
  { id: 'contracts', name: '合同管理', icon: IconFileDescription, pending: true },
  { id: 'receivables', name: '应收管理', icon: IconCalendarDollar, pending: true },
  { id: 'payments', name: '回款管理', icon: IconReceipt },
  { id: 'reports', name: '统计报表', icon: IconChartBar },
  { id: 'api', name: '接口测试', icon: IconTerminal2 },
];
function currentRoute() {
  return location.hash.replace(/^#\/?/, '').split('?')[0] || 'overview';
}
export default function App() {
  const [route, setRoute] = useState(currentRoute),
    [mobile, setMobile] = useState(false);
  const connection = useResource<Summary>('/api/reports/summary');
  const { pending, storageError, busy } = useData();
  useEffect(() => {
    const change = () => {
      setRoute(currentRoute());
      setMobile(false);
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  const active = nav.find((n) => n.id === route);
  useEffect(() => {
    document.title = `${active?.name ?? '页面未找到'} · 客户回款`;
  }, [active]);
  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.querySelector<HTMLElement>('main')?.focus();
        }}
      >
        跳至主内容
      </a>
      {mobile && (
        <button className="nav-scrim" aria-label="关闭导航" onClick={() => setMobile(false)} />
      )}
      <aside className={`sidebar ${mobile ? 'open' : ''}`}>
        <a href="#/overview" className="brand">
          <span className="brand-mark">
            <IconDatabase size={23} />
          </span>
          <span>
            <strong>回款工作台</strong>
            <small>客户回款数据库系统</small>
          </span>
        </a>
        <div className="nav-group-label">业务空间</div>
        <nav aria-label="主导航">
          {nav.map((n, i) => (
            <a
              key={n.id}
              href={`#/${n.id}`}
              className={`${route === n.id ? 'active' : ''} ${i === 6 ? 'nav-last' : ''}`}
              aria-current={route === n.id ? 'page' : undefined}
            >
              <n.icon size={19} />
              <span>{n.name}</span>
              {n.pending && <span className="nav-pending">待接入</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="workspace-mark">AB</span>
          <div>
            <strong>课程协作项目</strong>
            <small>成员 B · 回款与统计</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <Button
              appearance="subtle"
              className="mobile-menu"
              aria-label={mobile ? '关闭菜单' : '打开菜单'}
              icon={mobile ? <IconX size={20} /> : <IconMenu2 size={20} />}
              onClick={() => setMobile((v) => !v)}
            />
            <span className="breadcrumb-parent">财务工作台</span>
            <IconChevronRight size={14} />
            <strong>{active?.name ?? '页面未找到'}</strong>
          </div>
          <div className="connection">
            <span
              className={`status-dot ${connection.error ? 'offline' : connection.loading ? 'pending' : ''}`}
            />
            <span>
              {connection.loading ? '正在连接' : connection.error ? '后端未连接' : '后端已连接'}
            </span>
            <Button
              size="small"
              appearance="subtle"
              aria-label="检查后端连接"
              icon={<IconRefresh size={15} />}
              onClick={connection.reload}
            />
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {pending && (
            <Notice tone="warning">
              {busy ? '写请求正在执行，请等待结果。' : '存在结果未确认的写请求。'}
              <a href="#/api">前往接口测试恢复原请求</a>
            </Notice>
          )}
          {storageError && (
            <Notice tone="error">
              会话存储空间不足或不可用，部分历史可能未保存；无法保存待确认请求时将阻止写入。
            </Notice>
          )}
          {route === 'overview' ? (
            <Dashboard />
          ) : route === 'payments' ? (
            <Payments />
          ) : route === 'reports' ? (
            <Reports key={location.hash} />
          ) : route === 'api' ? (
            <ApiLab />
          ) : route === 'customers' || route === 'contracts' || route === 'receivables' ? (
            <Pending kind={route} key={route} />
          ) : (
            <>
              <h1>页面未找到</h1>
              <Button as="a" href="#/overview">
                返回资金总览
              </Button>
            </>
          )}
          <footer className="site-footer">
            <span>客户回款数据库系统</span>
            <span>
              开发公约 v1.0 <span className="footer-separator">/</span>{' '}
              <Badge appearance="outline" size="small">
                课程实践
              </Badge>
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
