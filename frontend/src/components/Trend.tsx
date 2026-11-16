import { useState } from 'react';
import { Money, DataTable, TableCell, TableRow, Empty, Button } from './ui';
import { formatMoney, type Daily } from '../lib/domain';
export function Trend({ data, details = false }: { data: Daily[]; details?: boolean }) {
  const [show, setShow] = useState(details);
  if (!data.length) return <Empty title="所选日期没有数据" description="后端尚未返回每日统计。" />;
  const max = Math.max(...data.map((d) => Number(d.receivedAmount)), 1);
  const points = data
    .map(
      (d, i) =>
        `${44 + (i * 880) / Math.max(data.length - 1, 1)},${164 - (Number(d.receivedAmount) / max) * 128}`,
    )
    .join(' ');
  const totalCount = data.reduce((sum, d) => sum + d.paymentCount, 0);
  return (
    <>
      <div className="chart-legend">
        <span>
          <i className="legend-dot" />
          有效到账金额
        </span>
        <span>
          {data.length}天 · {totalCount}笔有效回款
        </span>
      </div>
      <div className="chart-unit">人民币 / 元</div>
      <div className="chart-wrap">
        <svg
          viewBox="0 0 960 210"
          role="img"
          aria-label={`${data[0].date}至${data.at(-1)!.date}的每日有效到账金额趋势，精确金额可展开每日明细查看`}
        >
          <line x1="44" y1="36" x2="924" y2="36" className="chart-grid" />
          <line x1="44" y1="100" x2="924" y2="100" className="chart-grid" />
          <line x1="44" y1="164" x2="924" y2="164" className="chart-grid" />
          <polygon points={`44,164 ${points} 924,164`} fill="var(--chart-fill)" />
          <polyline
            points={points}
            fill="none"
            stroke="var(--brand)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {data.map((d, i) => (
            <circle
              key={d.date}
              cx={44 + (i * 880) / Math.max(data.length - 1, 1)}
              cy={164 - (Number(d.receivedAmount) / max) * 128}
              r={data.length <= 31 ? 3 : 1.5}
              fill="var(--brand)"
            >
              <title>
                {d.date}：¥{formatMoney(d.receivedAmount)}，{d.paymentCount}笔
              </title>
            </circle>
          ))}
        </svg>
      </div>
      <div className="chart-dates">
        <span>{data[0].date}</span>
        <span>{data.at(-1)!.date}</span>
      </div>
      <div className="chart-footer">
        <span>按当前有效状态统计，作废回款不计入。</span>
        <Button
          appearance="subtle"
          size="small"
          onClick={() => setShow((v) => !v)}
          aria-expanded={show}
        >
          {show ? '收起每日明细' : '查看每日明细'}
        </Button>
      </div>
      {show && (
        <DataTable headers={['日期', '有效到账金额（元）', '回款笔数']}>
          {data.map((d) => (
            <TableRow key={d.date}>
              <TableCell>{d.date}</TableCell>
              <TableCell className="numeric">
                <Money value={d.receivedAmount} />
              </TableCell>
              <TableCell>{d.paymentCount}</TableCell>
            </TableRow>
          ))}
        </DataTable>
      )}
    </>
  );
}
