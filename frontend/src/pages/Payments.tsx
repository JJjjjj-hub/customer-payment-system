import { useState } from 'react';
import { IconPlus, IconSearch, IconRefresh } from '@tabler/icons-react';
import { useResource } from '../components/DataContext';
import {
  PageTitle,
  Panel,
  ResourceState,
  TextField,
  SelectField,
  Button,
  Notice,
  DataTable,
  TableCell,
  TableRow,
  Empty,
  Money,
  Status,
} from '../components/ui';
import { PaymentForm } from '../components/PaymentForm';
import { PaymentDetail } from '../components/PaymentDetail';
import { methods, query, validId, validDate, type Payment, type Page } from '../lib/domain';
const initialFilters = {
  keyword: '',
  customerId: '',
  dateFrom: '',
  dateTo: '',
  method: '',
  status: '',
};
export function Payments() {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const [filters, setFilters] = useState(initialFilters),
    [applied, setApplied] = useState(initialFilters),
    [page, setPage] = useState(1),
    [size, setSize] = useState('20'),
    [error, setError] = useState('');
  const [creating, setCreating] = useState(params.get('create') === '1'),
    [selected, setSelected] = useState<string | null>(params.get('id'));
  const data = useResource<Page<Payment>>('/api/payments' + query({ ...applied, page, size }));
  function set(key: keyof typeof filters, v: string) {
    setFilters((f) => ({ ...f, [key]: v }));
  }
  function apply() {
    const e =
      filters.customerId && !validId(filters.customerId)
        ? '客户 ID 格式无效'
        : (filters.dateFrom && !validDate(filters.dateFrom)) ||
            (filters.dateTo && !validDate(filters.dateTo))
          ? '日期格式无效'
          : filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
            ? '开始日期不能晚于结束日期'
            : '';
    setError(e);
    if (!e) {
      setPage(1);
      setApplied({ ...filters });
      data.reload();
    }
  }
  return (
    <>
      <PageTitle
        title="回款管理"
        description="登记真实到账，将回款核销至应收；完整保留每次业务记录。"
        action={
          <Button
            appearance="primary"
            icon={<IconPlus size={18} />}
            onClick={() => setCreating(true)}
          >
            登记回款
          </Button>
        }
      />
      <Panel>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <TextField
            label="单号 / 流水号"
            value={filters.keyword}
            onChange={(v) => set('keyword', v)}
            maxLength={80}
          />
          <TextField
            label="客户 ID"
            value={filters.customerId}
            onChange={(v) => set('customerId', v)}
          />
          <TextField
            label="回款日期从"
            value={filters.dateFrom}
            type="date"
            onChange={(v) => set('dateFrom', v)}
          />
          <TextField
            label="回款日期至"
            value={filters.dateTo}
            type="date"
            onChange={(v) => set('dateTo', v)}
          />
          <SelectField
            label="回款方式"
            value={filters.method}
            options={{ '': '全部方式', ...methods }}
            onChange={(v) => set('method', v)}
          />
          <SelectField
            label="回款状态"
            value={filters.status}
            options={{ '': '全部状态', ACTIVE: '有效', VOID: '已作废' }}
            onChange={(v) => set('status', v)}
          />
          <Button type="submit" appearance="primary" icon={<IconSearch size={17} />}>
            查询
          </Button>
          <Button
            onClick={() => {
              setFilters(initialFilters);
              setApplied(initialFilters);
              setPage(1);
              setError('');
              data.reload();
            }}
          >
            重置
          </Button>
        </form>
        {error && <Notice tone="error">{error}</Notice>}
      </Panel>
      <Panel
        title="回款记录"
        subtitle="按回款日期、ID倒序；作废记录保留原始到账金额。"
        action={
          <Button appearance="subtle" icon={<IconRefresh size={17} />} onClick={data.reload}>
            刷新
          </Button>
        }
      >
        <ResourceState {...data} />
        {data.data && (
          <>
            <DataTable
              headers={[
                '回款单号 / ID',
                '客户',
                '回款日期',
                '方式',
                '到账金额（元）',
                '已核销金额（元）',
                '未核销金额（元）',
                '状态',
                '操作',
              ]}
              empty={!data.data.items.length && <Empty />}
            >
              {data.data.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <strong>{p.paymentNo}</strong>
                    <div className="cell-sub">ID {p.id}</div>
                  </TableCell>
                  <TableCell>
                    {p.customerName}
                    <div className="cell-sub">ID {p.customerId}</div>
                  </TableCell>
                  <TableCell>{p.paymentDate}</TableCell>
                  <TableCell>{methods[p.method]}</TableCell>
                  <TableCell className="numeric">
                    <Money value={p.amount} />
                  </TableCell>
                  <TableCell className="numeric">
                    <Money value={p.allocatedAmount} />
                  </TableCell>
                  <TableCell className="numeric">
                    <Money value={p.unallocatedAmount} />
                  </TableCell>
                  <TableCell>
                    <Status status={p.status} />
                  </TableCell>
                  <TableCell>
                    <Button appearance="subtle" size="small" onClick={() => setSelected(p.id)}>
                      详情
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
            <div className="pagination">
              <span>
                共 {data.data.total} 条 · 第 {page} /{' '}
                {Math.max(1, Math.ceil(data.data.total / Number(size)))} 页
              </span>
              <div className="actions">
                <SelectField
                  label="每页条数"
                  value={size}
                  onChange={(v) => {
                    setSize(v);
                    setPage(1);
                  }}
                  options={{ '10': '10条', '20': '20条', '50': '50条', '100': '100条' }}
                />
                <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  上一页
                </Button>
                <Button
                  disabled={page * Number(size) >= data.data.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          </>
        )}
      </Panel>
      <p className="page-footnote">追加核销和作废需从详情进入。回款不提供普通编辑或删除操作。</p>
      {creating && (
        <PaymentForm
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setSelected(id);
            data.reload();
          }}
        />
      )}
      {selected && <PaymentDetail id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
