import { useState } from 'react';
import { useResource } from './DataContext';
import { useWrite, WriteFeedback } from './WriteOperation';
import { AllocationRows } from './PaymentForm';
import {
  Modal,
  Button,
  ResourceState,
  Money,
  Status,
  Panel,
  DataTable,
  TableCell,
  TableRow,
  Empty,
  Notice,
  TextAreaField,
} from './ui';
import { methods, validateAllocations, type Payment, type AllocationInput } from '../lib/domain';
export function PaymentDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const resource = useResource<Payment>(`/api/payments/${id}`);
  const p = resource.data;
  const [mode, setMode] = useState<'detail' | 'allocate' | 'void'>('detail'),
    [rows, setRows] = useState<AllocationInput[]>([{ receivableId: '', amount: '' }]),
    [reason, setReason] = useState(''),
    [success, setSuccess] = useState('');
  const write = useWrite();
  const locked = write.busy || !!write.pending;
  function done() {
    setMode('detail');
    setSuccess('操作已确认，正在读取当前回款状态。');
    resource.reload();
  }
  function submit() {
    const error =
      mode === 'allocate'
        ? validateAllocations(rows, true, p?.unallocatedAmount)
        : !reason.trim()
          ? '请填写作废原因'
          : [...reason.trim()].length > 500
            ? '作废原因最多500字'
            : '';
    write.setError(error);
    if (!error)
      void write.submit(
        `/api/payments/${id}/${mode === 'allocate' ? 'allocations' : 'void'}`,
        mode === 'allocate' ? { allocations: rows } : { reason },
        done,
      );
  }
  return (
    <Modal
      title={mode === 'detail' ? '回款详情' : mode === 'allocate' ? '追加核销' : '确认作废回款'}
      open
      onClose={onClose}
      locked={write.busy}
      wide
      footer={
        mode === 'detail' ? (
          <>
            <Button onClick={onClose}>关闭</Button>
            {p?.status === 'ACTIVE' && (
              <>
                <Button
                  disabled={locked}
                  onClick={() => {
                    setMode('void');
                    write.setError('');
                  }}
                >
                  作废回款
                </Button>
                <Button
                  appearance="primary"
                  disabled={locked || p.unallocatedAmount === '0.00'}
                  onClick={() => {
                    setRows([{ receivableId: '', amount: '' }]);
                    setMode('allocate');
                    write.setError('');
                  }}
                >
                  追加核销
                </Button>
              </>
            )}
          </>
        ) : (
          <>
            <Button disabled={write.busy} onClick={() => setMode('detail')}>
              返回详情
            </Button>
            <Button appearance="primary" disabled={locked || !p} onClick={submit}>
              {write.busy ? '正在提交…' : mode === 'allocate' ? '确认核销' : '确认作废'}
            </Button>
          </>
        )
      }
    >
      <div className="form-stack">
        <ResourceState {...resource} />
        {success && mode === 'detail' && <Notice tone="success">{success}</Notice>}
        {p && (
          <>
            <div className="detail-banner">
              <div>
                <div className="tiny-label">{p.paymentNo}</div>
                <strong>{p.customerName}</strong>
                <p>
                  回款 ID {p.id} · 客户 ID {p.customerId}
                </p>
              </div>
              <span data-testid="detail-status">
                <Status status={p.status} />
              </span>
            </div>
            <div className="balance-strip">
              <div>
                到账金额
                <strong>
                  ¥ <Money value={p.amount} />
                </strong>
              </div>
              <div>
                有效已核销
                <strong>
                  ¥ <Money value={p.allocatedAmount} />
                </strong>
              </div>
              <div>
                有效未核销
                <strong data-testid="detail-unallocated">
                  ¥ <Money value={p.unallocatedAmount} />
                </strong>
              </div>
            </div>
            {mode === 'detail' ? (
              <>
                <dl className="detail-grid">
                  <div>
                    <dt>回款日期</dt>
                    <dd>{p.paymentDate}</dd>
                  </div>
                  <div>
                    <dt>回款方式</dt>
                    <dd>{methods[p.method]}</dd>
                  </div>
                  <div>
                    <dt>业务流水号</dt>
                    <dd>{p.referenceNo || '未填写'}</dd>
                  </div>
                  <div>
                    <dt>备注</dt>
                    <dd>{p.note || '未填写'}</dd>
                  </div>
                  <div>
                    <dt>创建时间</dt>
                    <dd>{p.createdAt}</dd>
                  </div>
                  <div>
                    <dt>更新时间</dt>
                    <dd>{p.updatedAt}</dd>
                  </div>
                </dl>
                {p.status === 'VOID' && (
                  <Notice tone="warning">
                    <strong>作废原因：{p.voidReason}</strong>
                    <p>{p.voidedAt} · 原始到账金额和核销历史保留，有效核销与未核销金额均为零。</p>
                  </Notice>
                )}
                <Panel title="核销历史" subtitle="保留原始明细，按核销 ID 升序">
                  <div data-testid="allocation-history">
                    <DataTable
                      headers={['核销 ID', '应收单号 / ID', '核销金额（元）', '创建时间']}
                      empty={
                        !p.allocations?.length && (
                          <Empty
                            title="尚未核销"
                            description="可将未核销回款分配至该客户的应收款。"
                          />
                        )
                      }
                    >
                      {p.allocations?.map((a) => (
                        <TableRow key={a.id}>
                          <TableCell>{a.id}</TableCell>
                          <TableCell>
                            {a.receivableNo}
                            <div className="cell-sub">ID {a.receivableId}</div>
                          </TableCell>
                          <TableCell className="numeric">
                            <Money value={a.amount} />
                          </TableCell>
                          <TableCell>{a.createdAt}</TableCell>
                        </TableRow>
                      ))}
                    </DataTable>
                  </div>
                </Panel>
              </>
            ) : mode === 'allocate' ? (
              <AllocationRows rows={rows} onChange={setRows} disabled={locked} />
            ) : (
              <>
                <Notice tone="warning">
                  确认后整笔回款作废，其有效核销将全部释放，此操作不可恢复。请核对上方单号与金额。
                </Notice>
                <TextAreaField
                  label="作废原因"
                  value={reason}
                  onChange={setReason}
                  hint="必填，最多500字"
                  maxLength={500}
                />
              </>
            )}
          </>
        )}
        <WriteFeedback write={write} onSuccess={done} />
      </div>
    </Modal>
  );
}
