import { useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { TextField, SelectField, TextAreaField, Button, Notice, Modal, Money } from './ui';
import { useWrite, WriteFeedback } from './WriteOperation';
import {
  today,
  validatePayment,
  methods,
  moneyCents,
  type PaymentInput,
  type AllocationInput,
} from '../lib/domain';
import type { RequestRecord } from '../lib/api';
export function AllocationRows({
  rows,
  onChange,
  disabled = false,
}: {
  rows: AllocationInput[];
  onChange: (rows: AllocationInput[]) => void;
  disabled?: boolean;
}) {
  function update(i: number, key: keyof AllocationInput, value: string) {
    onChange(rows.map((r, index) => (index === i ? { ...r, [key]: value } : r)));
  }
  let total = '—';
  try {
    const cents = rows.reduce((sum, r) => sum + moneyCents(r.amount), 0n);
    total = `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  } catch {
    /* Incomplete input is not a financial total. */
  }
  return (
    <fieldset className="allocation-fieldset" disabled={disabled}>
      <legend>核销明细</legend>
      <p className="helper">填写同一客户的应收 ID，归属与可核销余额以服务器校验为准。最多100行。</p>
      {rows.map((row, i) => (
        <div className="allocation-row" key={i}>
          <TextField
            label={`应收 ID ${i + 1}`}
            value={row.receivableId}
            onChange={(v) => update(i, 'receivableId', v)}
            required
          />
          <TextField
            label={`核销金额 ${i + 1}`}
            value={row.amount}
            onChange={(v) => update(i, 'amount', v)}
            required
          />
          <Button
            aria-label={`删除核销行 ${i + 1}`}
            icon={<IconTrash size={18} />}
            onClick={() => onChange(rows.filter((_, index) => index !== i))}
          />
        </div>
      ))}
      <div className="allocation-footer">
        <Button
          icon={<IconPlus size={16} />}
          disabled={rows.length >= 100}
          onClick={() => onChange([...rows, { receivableId: '', amount: '' }])}
        >
          添加核销行
        </Button>
        <span>
          核销合计 <strong>{total === '—' ? '待填写完整' : <Money value={total} />}</strong> 元
        </span>
      </div>
    </fieldset>
  );
}
export function PaymentForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [body, setBody] = useState<PaymentInput>({
    customerId: '',
    paymentDate: today(),
    amount: '',
    method: 'BANK_TRANSFER',
    referenceNo: '',
    note: '',
    allocations: [],
  });
  const write = useWrite();
  const locked = write.busy || !!write.pending;
  function field(key: keyof PaymentInput, value: string) {
    setBody((b) => ({ ...b, [key]: value }));
  }
  const success = (r: RequestRecord) => onCreated(r.response.data.id);
  function submit() {
    const error = validatePayment(body);
    write.setError(error);
    if (!error) void write.submit('/api/payments', body, success);
  }
  return (
    <Modal
      title="登记回款"
      open
      onClose={onClose}
      wide
      locked={write.busy}
      footer={
        <>
          <Button disabled={write.busy} onClick={onClose}>
            取消
          </Button>
          <Button appearance="primary" disabled={locked} onClick={submit}>
            {write.busy ? '正在登记…' : '确认登记'}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <Notice>金额以人民币元录入，须保留两位小数。可先登记到账，再追加核销。</Notice>
        <div className="demo-fill">
          <span>独立演示库快捷填写（不发送请求）</span>
          <Button
            size="small"
            disabled={locked}
            onClick={() =>
              setBody({
                customerId: '1',
                paymentDate: today(),
                amount: '5000.00',
                method: 'BANK_TRANSFER',
                referenceNo: '',
                note: '一期到账',
                allocations: [
                  { receivableId: '1', amount: '3000.00' },
                  { receivableId: '2', amount: '1500.00' },
                ],
              })
            }
          >
            填入演示数据
          </Button>
        </div>
        <fieldset disabled={locked} className="plain-fieldset">
          <div className="form-grid">
            <TextField
              label="客户 ID"
              value={body.customerId}
              onChange={(v) => field('customerId', v)}
              hint="A 查询接口待接入，暂用已知客户 ID"
              required
            />
            <TextField
              label="回款日期"
              type="date"
              value={body.paymentDate}
              onChange={(v) => field('paymentDate', v)}
              required
            />
            <TextField
              label="回款金额"
              value={body.amount}
              onChange={(v) => field('amount', v)}
              hint="例如 5000.00；不接受科学计数法"
              required
            />
            <SelectField
              label="回款方式"
              value={body.method}
              onChange={(v) => field('method', v)}
              options={methods}
              required
            />
            <div className="span-2">
              <TextField
                label="业务流水号"
                value={body.referenceNo}
                onChange={(v) => field('referenceNo', v)}
                maxLength={80}
                hint="可选，服务器统一大写；有效流水号不可重复"
              />
            </div>
            <div className="span-2">
              <TextAreaField
                label="备注"
                value={body.note}
                onChange={(v) => field('note', v)}
                maxLength={500}
              />
            </div>
          </div>
        </fieldset>
        <AllocationRows
          rows={body.allocations}
          onChange={(allocations) => setBody((b) => ({ ...b, allocations }))}
          disabled={locked}
        />
        <WriteFeedback write={write} onSuccess={success} />
      </div>
    </Modal>
  );
}
