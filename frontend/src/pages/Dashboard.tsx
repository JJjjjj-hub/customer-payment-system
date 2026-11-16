import { IconArrowUpRight, IconPlus, IconArrowRight, IconRefresh } from '@tabler/icons-react';
import { useResource } from '../components/DataContext';
import {
  Button,
  PageTitle,
  Panel,
  Metrics,
  ResourceState,
  Money,
  Status,
  DataTable,
  TableRow,
  TableCell,
  Empty,
} from '../components/ui';
import { Trend } from '../components/Trend';
import {
  daysAgo,
  today,
  type Summary,
  type Daily,
  type Page,
  type Payment,
  methods,
} from '../lib/domain';
export function Dashboard() {
  const summary = useResource<Summary>('/api/reports/summary');
  const daily = useResource<Daily[]>(
    `/api/reports/payments/daily?dateFrom=${daysAgo(13)}&dateTo=${today()}`,
  );
  const recent = useResource<Page<Payment>>('/api/payments?page=1&size=5');
  return (
    <>
      <PageTitle
        title="资金总览"
        description="从到账到核销，让每一笔回款清晰可查。"
        action={
          <div className="actions">
            <Button
              icon={<IconRefresh size={17} />}
              onClick={() => {
                summary.reload();
                daily.reload();
                recent.reload();
              }}
            >
              刷新
            </Button>
            <Button
              as="a"
              href="#/payments?create=1"
              appearance="primary"
              icon={<IconPlus size={18} />}
            >
              登记回款
            </Button>
          </div>
        }
      />
      <div className="section-caption">
        <span>实时业务快照</span>
        <span>
          {summary.data ? `统计日 ${summary.data.asOfDate} · 上海时区` : '读取后端统计快照'}
        </span>
      </div>
      <ResourceState {...summary} />
      {summary.data && <Metrics data={summary.data} />}
      <div className="overview-grid">
        <Panel
          title="回款趋势"
          subtitle="近14天 · 有效到账"
          action={
            <Button
              as="a"
              href="#/reports"
              appearance="subtle"
              icon={<IconArrowUpRight size={18} />}
              aria-label="前往统计报表"
            />
          }
        >
          <ResourceState {...daily} />
          {daily.data && <Trend data={daily.data} />}
        </Panel>
        <Panel title="业务工作台" subtitle="按实际开发进度开放功能">
          <div className="quick-links">
            <a href="#/payments">
              <span>
                <strong>回款与核销</strong>
                <small>登记到账、分配应收、查询历史</small>
              </span>
              <IconArrowRight size={18} />
            </a>
            <a href="#/reports">
              <span>
                <strong>统计核对</strong>
                <small>系统与客户余额、每日到账</small>
              </span>
              <IconArrowRight size={18} />
            </a>
            <a href="#/api">
              <span>
                <strong>接口测试</strong>
                <small>查看响应、原请求重放</small>
              </span>
              <IconArrowRight size={18} />
            </a>
          </div>
          <div className="integration-note">
            <span className="tiny-label">接入进度</span>
            <p>
              <i className="status-dot" />
              成员 B 回款与统计已接入
            </p>
            <p>
              <i className="status-dot pending" />
              成员 A 客户、合同、应收待接入
            </p>
          </div>
        </Panel>
      </div>
      <Panel
        title="最近回款"
        subtitle="按回款日期、ID倒序 · 展示最近5笔"
        action={
          <Button
            as="a"
            href="#/payments"
            appearance="subtle"
            iconPosition="after"
            icon={<IconArrowRight size={16} />}
          >
            查看全部
          </Button>
        }
      >
        <ResourceState {...recent} />
        {recent.data && (
          <DataTable
            headers={[
              '回款单号 / 客户',
              '到账日期',
              '回款方式',
              '回款金额（元）',
              '未核销金额（元）',
              '状态',
              '操作',
            ]}
            empty={
              !recent.data.items.length && (
                <Empty
                  title="还没有回款记录"
                  description="登记第一笔真实回款后，资金总览会自动更新。"
                />
              )
            }
          >
            {recent.data.items.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <strong>{p.paymentNo}</strong>
                  <div className="cell-sub">{p.customerName}</div>
                </TableCell>
                <TableCell>{p.paymentDate}</TableCell>
                <TableCell>{methods[p.method]}</TableCell>
                <TableCell className="numeric">
                  <Money value={p.amount} />
                </TableCell>
                <TableCell className="numeric">
                  <Money value={p.unallocatedAmount} />
                </TableCell>
                <TableCell>
                  <Status status={p.status} />
                </TableCell>
                <TableCell>
                  <Button as="a" href={`#/payments?id=${p.id}`} appearance="subtle" size="small">
                    详情
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        )}
      </Panel>
      <p className="page-footnote">
        金额单位：人民币元。汇总基于当前有效业务状态，不代表历史时点重建。
      </p>
    </>
  );
}
