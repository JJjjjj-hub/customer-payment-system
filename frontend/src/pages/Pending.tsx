import { useState } from 'react';
import { IconPlus, IconEye, IconPencil, IconSearch } from '@tabler/icons-react';
import {
  PageTitle,
  Panel,
  Notice,
  Badge,
  Button,
  TextField,
  SelectField,
  TextAreaField,
  DataTable,
  Empty,
  Modal,
} from '../components/ui';
type Kind = 'customers' | 'contracts' | 'receivables';
const config = {
  customers: {
    noun: '客户',
    description: '维护客户档案与联系方式，作为合同和回款的业务基础。',
    headers: ['客户编号', '客户名称', '联系人', '联系电话', '状态', '更新时间', '操作'],
    fields: [
      ['customerNo', '客户编号'],
      ['name', '客户名称'],
      ['contactName', '联系人'],
      ['phone', '联系电话'],
      ['email', '电子邮箱'],
      ['address', '地址'],
      ['note', '备注'],
    ],
    status: { '': '全部状态', ACTIVE: '启用', INACTIVE: '停用' },
  },
  contracts: {
    noun: '合同',
    description: '管理客户合同与签约金额，建立应收款的业务来源。',
    headers: ['合同编号', '合同名称', '客户', '签约日期', '合同金额（元）', '状态', '操作'],
    fields: [
      ['contractNo', '合同编号'],
      ['customerId', '客户 ID'],
      ['name', '合同名称'],
      ['signedDate', '签约日期'],
      ['amount', '合同金额'],
      ['note', '备注'],
    ],
    status: { '': '全部状态', ACTIVE: '有效', CANCELLED: '已取消' },
  },
  receivables: {
    noun: '应收',
    description: '按合同管理应收计划、到期日与收款进度。',
    headers: [
      '应收编号',
      '合同 / 客户',
      '到期日',
      '应收金额（元）',
      '已收金额（元）',
      '未收金额（元）',
      '收款状态',
      '逾期',
      '操作',
    ],
    fields: [
      ['receivableNo', '应收编号'],
      ['contractId', '合同 ID'],
      ['amount', '应收金额'],
      ['dueDate', '到期日'],
      ['description', '应收说明'],
    ],
    status: { '': '全部收款状态', UNPAID: '未收', PARTIAL: '部分收款', PAID: '已收清' },
  },
};
export function Pending({ kind }: { kind: Kind }) {
  const c = config[kind];
  const [filters, setFilters] = useState<Record<string, string>>({}),
    [values, setValues] = useState<Record<string, string>>({}),
    [mode, setMode] = useState(''),
    [searched, setSearched] = useState(false);
  const f = (key: string, v: string) => setFilters((x) => ({ ...x, [key]: v }));
  const update = (key: string, v: string) => setValues((x) => ({ ...x, [key]: v }));
  return (
    <>
      <PageTitle
        title={`${c.noun}管理`}
        description={c.description}
        action={
          <Button
            appearance="primary"
            icon={<IconPlus size={18} />}
            onClick={() => {
              setValues({});
              setMode('新增');
            }}
          >
            新增{c.noun}
          </Button>
        }
      />
      <Notice tone="warning">
        <strong>成员 A 模块 · 待接入</strong>
        <p>
          页面和字段已准备好。当前没有{c.noun}查询接口，列表不展示演示数据，表单仅供预览，无法保存。
        </p>
      </Notice>
      <Panel title="筛选条件">
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            setSearched(true);
          }}
        >
          <TextField
            label="关键词"
            value={filters.keyword ?? ''}
            onChange={(v) => f('keyword', v)}
          />
          {kind !== 'customers' && (
            <TextField
              label="客户 ID"
              value={filters.customerId ?? ''}
              onChange={(v) => f('customerId', v)}
            />
          )}
          <SelectField
            label={kind === 'receivables' ? '收款状态' : '状态'}
            value={filters.status ?? ''}
            options={c.status}
            onChange={(v) => f('status', v)}
          />
          {kind === 'receivables' && (
            <>
              <TextField
                label="合同 ID"
                value={filters.contractId ?? ''}
                onChange={(v) => f('contractId', v)}
              />
              <SelectField
                label="逾期状态"
                value={filters.overdue ?? ''}
                options={{ '': '全部', true: '已逾期', false: '未逾期' }}
                onChange={(v) => f('overdue', v)}
              />
              <TextField
                label="到期日从"
                value={filters.dateFrom ?? ''}
                type="date"
                onChange={(v) => f('dateFrom', v)}
              />
              <TextField
                label="到期日至"
                value={filters.dateTo ?? ''}
                type="date"
                onChange={(v) => f('dateTo', v)}
              />
            </>
          )}
          <Button type="submit" icon={<IconSearch size={17} />}>
            预览筛选
          </Button>
          <Button
            onClick={() => {
              setFilters({});
              setSearched(false);
            }}
          >
            重置
          </Button>
        </form>
        {searched && (
          <p className="page-footnote" role="status">
            已保留筛选条件；待成员 A 接口接入后可执行查询。
          </p>
        )}
      </Panel>
      <Panel
        title={`${c.noun}档案`}
        action={
          <Badge appearance="tint" color="warning">
            待接入
          </Badge>
        }
      >
        <DataTable
          headers={c.headers}
          empty={
            <Empty
              title={`等待${c.noun}接口接入`}
              description="当前记录数量未知。接入后将在此显示真实列表、详情与操作。"
              action={
                <div className="actions">
                  <Button
                    icon={<IconEye size={17} />}
                    onClick={() => {
                      setValues({});
                      setMode('详情');
                    }}
                  >
                    详情预览
                  </Button>
                  <Button
                    icon={<IconPencil size={17} />}
                    onClick={() => {
                      setValues({});
                      setMode('编辑');
                    }}
                  >
                    编辑表单预览
                  </Button>
                </div>
              }
            />
          }
        />
      </Panel>
      {kind === 'customers' ? (
        <Panel title="已有客户 ID？" subtitle="可直接查看成员 B 已实现的客户资金报表。">
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^[1-9]\d*$/.test(values.lookup ?? ''))
                location.hash = `/reports?customerId=${values.lookup}`;
            }}
          >
            <TextField
              label="查询客户 ID"
              value={values.lookup ?? ''}
              onChange={(v) => update('lookup', v)}
            />
            <Button type="submit">查看客户资金报表</Button>
          </form>
        </Panel>
      ) : (
        <Notice>
          {kind === 'contracts'
            ? '合同取消仅允许在没有应收记录时执行，且不可恢复；客户与合同编号创建后不可更改。'
            : '收款状态由金额计算；逾期与收款状态独立。已有任何核销历史（含作废回款）时，应收金额和到期日不可更改。'}
        </Notice>
      )}
      <Modal
        title={`${mode}${c.noun} · 界面预览`}
        open={!!mode}
        onClose={() => setMode('')}
        wide
        footer={
          <>
            <Button onClick={() => setMode('')}>关闭预览</Button>
            <Button appearance="primary" disabled>
              保存（待接入）
            </Button>
          </>
        }
      >
        <div className="form-stack">
          <Notice>仅预览字段，不连接接口。请勿在预览表单中录入需长期保存的数据。</Notice>
          <div className="form-grid">
            {c.fields.map(([key, label]) =>
              key === 'note' || key === 'description' ? (
                <div className="span-2" key={key}>
                  <TextAreaField
                    label={label}
                    value={values[key] ?? ''}
                    onChange={(v) => update(key, v)}
                    maxLength={500}
                  />
                </div>
              ) : (
                <TextField
                  key={key}
                  label={label}
                  value={values[key] ?? ''}
                  onChange={(v) => update(key, v)}
                  type={
                    key.toLowerCase().includes('date')
                      ? 'date'
                      : key === 'email'
                        ? 'email'
                        : key === 'phone'
                          ? 'tel'
                          : 'text'
                  }
                  disabled={
                    mode === '详情' ||
                    (mode === '编辑' &&
                      (key.endsWith('No') || (kind === 'contracts' && key === 'customerId')))
                  }
                  hint={key === 'amount' ? '人民币元，保留两位小数' : undefined}
                />
              ),
            )}
            {mode !== '新增' && (
              <TextField
                label="版本号 version"
                value={values.version ?? ''}
                onChange={(v) => update('version', v)}
                hint="更新时须携带服务器返回的整数版本号"
              />
            )}
          </div>
          {mode === '详情' && (
            <div className="detail-grid">
              <div>
                记录 ID<strong>待服务器返回</strong>
              </div>
              <div>
                创建 / 更新时间<strong>待服务器返回</strong>
              </div>
              <div>
                状态<strong>待服务器返回</strong>
              </div>
              {kind === 'receivables' && (
                <>
                  <div>
                    已收 / 未收金额<strong>待核销汇总</strong>
                  </div>
                  <div>
                    逾期标记<strong>待服务器计算</strong>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
