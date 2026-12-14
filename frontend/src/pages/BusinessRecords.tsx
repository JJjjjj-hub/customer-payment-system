import { useState, type FormEvent } from 'react';
import { TableCell, TableRow } from '@fluentui/react-components';
import { IconEye, IconPencil, IconPlus, IconSearch } from '@tabler/icons-react';
import { useData, useResource } from '../components/DataContext';
import {
  Button,
  DataTable,
  Empty,
  Modal,
  Money,
  Notice,
  PageTitle,
  Panel,
  ResourceState,
  SelectField,
  TextAreaField,
  TextField,
} from '../components/ui';
import { ApiFailure, snapshot } from '../lib/api';
import { validDate, validId, validMoney, type Page } from '../lib/domain';

type Kind = 'customers' | 'contracts' | 'receivables';
type Row = {
  id: string;
  version: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  overdue?: boolean;
} & Partial<
  Record<
    | 'customerNo'
    | 'customerId'
    | 'customerName'
    | 'name'
    | 'contactName'
    | 'phone'
    | 'email'
    | 'address'
    | 'note'
    | 'contractNo'
    | 'contractId'
    | 'signedDate'
    | 'amount'
    | 'receivableNo'
    | 'dueDate'
    | 'description'
    | 'receivedAmount'
    | 'outstandingAmount',
    string | null
  >
>;
type Field = {
  key: keyof Row;
  label: string;
  type?: 'date' | 'email' | 'tel' | 'textarea';
  required?: boolean;
  createOnly?: boolean;
  max?: number;
};
type Column = { key: keyof Row; label: string };
type Dialog = { mode: 'create' } | { mode: 'detail' | 'edit' | 'status'; row: Row };

const config: Record<
  Kind,
  {
    noun: string;
    subtitle: string;
    fields: Field[];
    columns: Column[];
    statuses: Record<string, string>;
  }
> = {
  customers: {
    noun: '客户',
    subtitle: '维护客户档案和联系方式。',
    fields: [
      { key: 'customerNo', label: '客户编号', required: true, createOnly: true, max: 32 },
      { key: 'name', label: '客户名称', required: true, max: 120 },
      { key: 'contactName', label: '联系人', max: 80 },
      { key: 'phone', label: '联系电话', type: 'tel', max: 32 },
      { key: 'email', label: '电子邮箱', type: 'email', max: 120 },
      { key: 'address', label: '地址', max: 255 },
      { key: 'note', label: '备注', type: 'textarea', max: 500 },
    ],
    columns: [
      { key: 'customerNo', label: '客户编号' },
      { key: 'name', label: '客户名称' },
      { key: 'contactName', label: '联系人' },
      { key: 'phone', label: '联系电话' },
      { key: 'status', label: '状态' },
      { key: 'updatedAt', label: '更新时间' },
    ],
    statuses: { ACTIVE: '启用', INACTIVE: '停用' },
  },
  contracts: {
    noun: '合同',
    subtitle: '维护客户合同、签订日期和合同金额。',
    fields: [
      { key: 'contractNo', label: '合同编号', required: true, createOnly: true, max: 40 },
      { key: 'customerId', label: '客户 ID', required: true, createOnly: true, max: 19 },
      { key: 'name', label: '合同名称', required: true, max: 160 },
      { key: 'signedDate', label: '签订日期', type: 'date' },
      { key: 'amount', label: '合同金额', required: true, max: 13 },
      { key: 'note', label: '备注', type: 'textarea', max: 500 },
    ],
    columns: [
      { key: 'contractNo', label: '合同编号' },
      { key: 'name', label: '合同名称' },
      { key: 'customerName', label: '客户' },
      { key: 'signedDate', label: '签订日期' },
      { key: 'amount', label: '合同金额（元）' },
      { key: 'status', label: '状态' },
    ],
    statuses: { ACTIVE: '有效', CANCELLED: '已取消' },
  },
  receivables: {
    noun: '应收',
    subtitle: '按合同管理应收计划、到期日及核销进度。',
    fields: [
      { key: 'receivableNo', label: '应收编号', required: true, createOnly: true, max: 40 },
      { key: 'contractId', label: '合同 ID', required: true, createOnly: true, max: 19 },
      { key: 'amount', label: '应收金额', required: true, max: 13 },
      { key: 'dueDate', label: '到期日', required: true, type: 'date' },
      { key: 'description', label: '应收说明', type: 'textarea', max: 255 },
    ],
    columns: [
      { key: 'receivableNo', label: '应收编号' },
      { key: 'contractNo', label: '合同编号' },
      { key: 'customerName', label: '客户' },
      { key: 'dueDate', label: '到期日' },
      { key: 'amount', label: '应收金额（元）' },
      { key: 'receivedAmount', label: '已收金额（元）' },
      { key: 'outstandingAmount', label: '未收金额（元）' },
      { key: 'status', label: '收款状态' },
      { key: 'overdue', label: '逾期' },
    ],
    statuses: { UNPAID: '未收', PARTIAL: '部分收款', PAID: '已收清' },
  },
};

function cell(row: Row, key: keyof Row, statuses: Record<string, string>) {
  const value = row[key];
  if (key === 'status') return statuses[row.status];
  if (key === 'overdue') return row.overdue ? '已逾期' : '—';
  if (key === 'amount' || key === 'receivedAmount' || key === 'outstandingAmount') {
    return <Money value={String(value)} />;
  }
  return value == null || value === '' ? '—' : String(value);
}

function statusAction(kind: Kind, row: Row) {
  if (kind === 'customers') {
    return row.status === 'ACTIVE'
      ? { label: '停用客户', value: 'INACTIVE' }
      : { label: '启用客户', value: 'ACTIVE' };
  }
  if (kind === 'contracts' && row.status === 'ACTIVE') {
    return { label: '取消合同', value: 'CANCELLED' };
  }
  return null;
}

export function BusinessRecords({ kind }: { kind: Kind }) {
  const { noun, subtitle, fields, columns, statuses } = config[kind];
  const endpoint = '/api/' + kind;
  const { read, send, busy, pending } = useData();
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [size, setSize] = useState('20');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [opening, setOpening] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const data = useResource<Page<Row>>(
    endpoint + '?' + new URLSearchParams({ ...applied, page: String(page), size }),
  );

  function filter(key: string, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    setApplied(
      Object.fromEntries(
        Object.entries(filters)
          .map(([key, value]) => [key, value.trim()])
          .filter(([, value]) => value !== ''),
      ),
    );
    setPage(1);
  }

  async function open(row: Row, mode: 'detail' | 'edit' | 'status') {
    setError('');
    setOpening(true);
    try {
      const fresh = await read<Row>(endpoint + '/' + row.id);
      setValues(Object.fromEntries(fields.map(({ key }) => [key, String(fresh[key] ?? '')])));
      setFormError('');
      setBlocked(false);
      setDialog({ mode, row: fresh });
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setOpening(false);
    }
  }

  function create() {
    setValues({});
    setFormError('');
    setBlocked(false);
    setDialog({ mode: 'create' });
  }

  function payload(editing: boolean) {
    const body: Record<string, string | number | null> = {};
    for (const field of fields) {
      if (editing && field.createOnly) continue;
      const raw = (values[field.key] ?? '').trim();
      if (field.required && !raw) throw new Error(`请填写${field.label}`);
      if (field.key.endsWith('Id') && !validId(raw)) throw new Error(`${field.label}应为正整数`);
      if (field.key === 'amount' && !validMoney(raw)) throw new Error('金额须为正数并保留两位小数');
      if (field.type === 'date' && raw && !validDate(raw))
        throw new Error(`请输入有效的${field.label}`);
      body[field.key] = raw || null;
    }
    return body;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!dialog || dialog.mode === 'detail' || busy || blocked) return;
    setFormError('');
    try {
      let request;
      if (dialog.mode === 'create') {
        request = snapshot('POST', endpoint, payload(false));
      } else if (dialog.mode === 'edit') {
        request = snapshot('PUT', endpoint + '/' + dialog.row.id, {
          ...payload(true),
          version: dialog.row.version,
        });
      } else {
        const action = statusAction(kind, dialog.row);
        if (!action) return;
        request = snapshot('PATCH', endpoint + '/' + dialog.row.id + '/status', {
          version: dialog.row.version,
          status: action.value,
        });
      }
      const result = await send(request);
      if (!result.ok) throw new ApiFailure(result);
      setDialog(null);
      data.reload();
    } catch (err) {
      if (err instanceof ApiFailure) {
        const { response, uncertain } = err.record;
        const field = fields.find((candidate) => candidate.key === response.data?.field);
        if (uncertain || response.code === 'STALE_VERSION') {
          setBlocked(true);
          data.reload();
        }
        setFormError(
          uncertain
            ? '保存结果未确认。请关闭窗口并在列表核对最新记录。'
            : field
              ? `${field.label}：${response.message}`
              : response.message,
        );
      } else {
        setFormError(String(err instanceof Error ? err.message : err));
      }
    }
  }

  const row = dialog && 'row' in dialog ? dialog.row : undefined;
  const action = row ? statusAction(kind, row) : null;
  const title =
    dialog?.mode === 'status'
      ? (action?.label ?? '更改状态')
      : (dialog?.mode === 'create' ? '新增' : dialog?.mode === 'edit' ? '编辑' : '查看') + noun;
  const pageCount = Math.max(1, Math.ceil((data.data?.total ?? 0) / Number(size)));

  return (
    <>
      <PageTitle
        title={noun + '管理'}
        description={subtitle}
        action={
          <Button
            appearance="primary"
            icon={<IconPlus size={18} />}
            onClick={create}
            disabled={opening}
          >
            新增{noun}
          </Button>
        }
      />
      <Panel title="筛选条件">
        <form className="filters" onSubmit={applyFilters}>
          {kind !== 'receivables' && (
            <TextField
              label="关键词"
              value={filters.keyword ?? ''}
              onChange={(value) => filter('keyword', value)}
            />
          )}
          {kind !== 'customers' && (
            <TextField
              label="客户 ID"
              value={filters.customerId ?? ''}
              onChange={(value) => filter('customerId', value)}
            />
          )}
          <SelectField
            label={kind === 'receivables' ? '收款状态' : '状态'}
            value={filters.status ?? ''}
            options={{ '': '全部状态', ...statuses }}
            onChange={(value) => filter('status', value)}
          />
          {kind === 'receivables' && (
            <>
              <TextField
                label="合同 ID"
                value={filters.contractId ?? ''}
                onChange={(value) => filter('contractId', value)}
              />
              <SelectField
                label="逾期状态"
                value={filters.overdue ?? ''}
                options={{ '': '全部', true: '已逾期', false: '未逾期' }}
                onChange={(value) => filter('overdue', value)}
              />
              <TextField
                label="到期日从"
                type="date"
                value={filters.dueFrom ?? ''}
                onChange={(value) => filter('dueFrom', value)}
              />
              <TextField
                label="到期日至"
                type="date"
                value={filters.dueTo ?? ''}
                onChange={(value) => filter('dueTo', value)}
              />
            </>
          )}
          <Button type="submit" icon={<IconSearch size={17} />}>
            查询
          </Button>
          <Button
            onClick={() => {
              setFilters({});
              setApplied({});
              setPage(1);
            }}
          >
            重置
          </Button>
        </form>
      </Panel>
      <Panel title={noun + '档案'}>
        {error && <Notice tone="error">{error}</Notice>}
        <ResourceState loading={data.loading} error={data.error} reload={data.reload} />
        {data.data && (
          <>
            <DataTable
              headers={[...columns.map(({ label }) => label), '操作']}
              empty={
                data.data.items.length === 0 ? (
                  <Empty description={`调整筛选条件，或新增${noun}记录。`} />
                ) : undefined
              }
            >
              {data.data.items.map((item) => {
                const change = statusAction(kind, item);
                return (
                  <TableRow key={item.id}>
                    {columns.map(({ key, label }) => (
                      <TableCell key={key} className={label.includes('金额') ? 'numeric' : ''}>
                        {cell(item, key, statuses)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <div className="actions">
                        <Button
                          size="small"
                          icon={<IconEye size={16} />}
                          disabled={opening}
                          onClick={() => void open(item, 'detail')}
                        >
                          详情
                        </Button>
                        {item.status !== 'CANCELLED' && (
                          <Button
                            size="small"
                            icon={<IconPencil size={16} />}
                            disabled={opening}
                            onClick={() => void open(item, 'edit')}
                          >
                            编辑
                          </Button>
                        )}
                        {change && (
                          <Button
                            size="small"
                            disabled={opening}
                            onClick={() => void open(item, 'status')}
                          >
                            {change.label}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </DataTable>
            <div className="pagination">
              <span>
                共 {data.data.total} 条 · 第 {page} / {pageCount} 页
              </span>
              <div className="actions">
                <SelectField
                  label="每页条数"
                  value={size}
                  options={{ 10: '10', 20: '20', 50: '50' }}
                  onChange={(value) => {
                    setSize(value);
                    setPage(1);
                  }}
                />
                <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  上一页
                </Button>
                <Button disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
                  下一页
                </Button>
              </div>
            </div>
          </>
        )}
      </Panel>
      <Modal
        title={title}
        open={dialog !== null}
        onClose={() => setDialog(null)}
        locked={busy}
        wide
        footer={
          <>
            <Button onClick={() => setDialog(null)} disabled={busy}>
              关闭
            </Button>
            {dialog?.mode !== 'detail' && (
              <Button
                appearance="primary"
                form="business-form"
                type="submit"
                disabled={busy || blocked || !!pending}
              >
                {dialog?.mode === 'status' ? '确认' : '保存'}
              </Button>
            )}
          </>
        }
      >
        {dialog?.mode === 'detail' && row ? (
          <div className="detail-grid">
            <div>
              记录 ID<strong>{row.id}</strong>
            </div>
            <div>
              状态<strong>{statuses[row.status]}</strong>
            </div>
            {fields.map(({ key, label }) => (
              <div key={key}>
                {label}
                <strong>{cell(row, key, statuses)}</strong>
              </div>
            ))}
            {kind === 'receivables' && (
              <>
                <div>
                  已收金额<strong>{cell(row, 'receivedAmount', statuses)}</strong>
                </div>
                <div>
                  未收金额<strong>{cell(row, 'outstandingAmount', statuses)}</strong>
                </div>
                <div>
                  逾期<strong>{row.overdue ? '是' : '否'}</strong>
                </div>
              </>
            )}
            <div>
              创建时间<strong>{row.createdAt}</strong>
            </div>
            <div>
              更新时间<strong>{row.updatedAt}</strong>
            </div>
            {kind === 'customers' && (
              <a href={`#/reports?customerId=${row.id}`}>查看客户资金报表</a>
            )}
          </div>
        ) : (
          <form id="business-form" className="form-stack" onSubmit={(event) => void save(event)}>
            {formError && <Notice tone="error">{formError}</Notice>}
            {dialog?.mode === 'status' ? (
              <p>
                确认{action?.label}「{row?.name}」？
                {kind === 'contracts' && '已有应收记录的合同不可取消，取消后不可恢复。'}
              </p>
            ) : (
              <>
                {kind === 'receivables' && dialog?.mode === 'edit' && (
                  <Notice>已有核销历史的应收只可修改说明，金额和到期日由服务端校验。</Notice>
                )}
                <div className="form-grid">
                  {fields.map(({ key, label, type, max, required, createOnly }) => {
                    const change = (value: string) =>
                      setValues((current) => ({ ...current, [key]: value }));
                    return type === 'textarea' ? (
                      <div key={key} className="span-2">
                        <TextAreaField
                          label={label}
                          value={values[key] ?? ''}
                          onChange={change}
                          maxLength={max}
                        />
                      </div>
                    ) : (
                      <TextField
                        key={key}
                        label={label}
                        value={values[key] ?? ''}
                        onChange={change}
                        type={type}
                        required={required}
                        maxLength={max}
                        disabled={busy || (dialog?.mode === 'edit' && !!createOnly)}
                        hint={key === 'amount' ? '人民币元，保留两位小数' : undefined}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </form>
        )}
      </Modal>
    </>
  );
}
