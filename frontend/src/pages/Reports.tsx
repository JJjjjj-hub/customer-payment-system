import { useState } from 'react';
import { useResource } from '../components/DataContext';
import {
  PageTitle,
  Panel,
  Metrics,
  ResourceState,
  TextField,
  Button,
  Notice,
} from '../components/ui';
import { Trend } from '../components/Trend';
import {
  daysAgo,
  today,
  validId,
  validateRange,
  query,
  type Summary,
  type Daily,
} from '../lib/domain';
export function Reports() {
  const initial = new URLSearchParams(location.hash.split('?')[1]);
  const [customer, setCustomer] = useState(initial.get('customerId') ?? ''),
    [scope, setScope] = useState(initial.get('customerId') ?? '');
  const [from, setFrom] = useState(daysAgo(13)),
    [to, setTo] = useState(today()),
    [filters, setFilters] = useState({ dateFrom: daysAgo(13), dateTo: today(), customerId: scope }),
    [error, setError] = useState('');
  const summary = useResource<Summary>(
    scope ? `/api/reports/customers/${scope}` : '/api/reports/summary',
  );
  const daily = useResource<Daily[]>('/api/reports/payments/daily' + query(filters));
  function apply() {
    const e = customer && !validId(customer) ? '请输入有效的客户 ID' : validateRange(from, to);
    setError(e);
    if (!e) {
      setScope(customer);
      setFilters({ dateFrom: from, dateTo: to, customerId: customer });
      summary.reload();
      daily.reload();
    }
  }
  return (
    <>
      <PageTitle title="统计报表" description="核对系统与客户资金余额，查看每天的有效到账。" />
      <Panel title="统计范围" subtitle="客户留空时读取系统汇总；日期仅作用于每日趋势。">
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <TextField
            label="客户 ID"
            value={customer}
            onChange={setCustomer}
            hint="留空为全部客户"
          />
          <TextField label="开始日期" type="date" value={from} onChange={setFrom} />
          <TextField label="结束日期" type="date" value={to} onChange={setTo} />
          <Button appearance="primary" type="submit">
            查询报表
          </Button>
          <Button
            onClick={() => {
              setCustomer('');
              setScope('');
              setFrom(daysAgo(13));
              setTo(today());
              setFilters({ dateFrom: daysAgo(13), dateTo: today(), customerId: '' });
              setError('');
            }}
          >
            重置
          </Button>
        </form>
        {error && <Notice tone="error">{error}</Notice>}
      </Panel>
      <div className="section-caption">
        <span>
          {scope ? `客户资金快照 · ${summary.data?.customerName ?? scope}` : '系统资金快照'}
        </span>
        <span>日期筛选不影响资金快照</span>
      </div>
      <ResourceState {...summary} />
      {summary.data && (
        <>
          <Metrics data={summary.data} />
          <p className="page-footnote">
            统计日：{summary.data.asOfDate}（Asia/Shanghai）{scope && ` · 客户 ID ${scope}`}
          </p>
        </>
      )}
      <Panel
        title="每日回款"
        subtitle={`${filters.dateFrom} 至 ${filters.dateTo} · 含首尾，最多366天`}
      >
        <ResourceState {...daily} />
        {daily.data && <Trend data={daily.data} details />}
      </Panel>
      <Notice>
        回款金额仅计入有效回款；应收余额扣减有效核销。作废后金额恢复，原始回款与核销历史仍可追溯。
      </Notice>
    </>
  );
}
