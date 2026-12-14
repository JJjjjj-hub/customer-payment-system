export type AllocationInput = { receivableId: string; amount: string };
export type PaymentInput = {
  customerId: string;
  paymentDate: string;
  amount: string;
  method: string;
  referenceNo: string;
  note: string;
  allocations: AllocationInput[];
};
export type Allocation = AllocationInput & { id: string; receivableNo: string; createdAt: string };
export type Payment = {
  id: string;
  paymentNo: string;
  customerId: string;
  customerName: string;
  paymentDate: string;
  amount: string;
  method: string;
  referenceNo: string | null;
  status: 'ACTIVE' | 'VOID';
  note: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  allocatedAmount: string;
  unallocatedAmount: string;
  createdAt: string;
  updatedAt: string;
  allocations?: Allocation[];
};
export type Page<T> = { items: T[]; page: number; size: number; total: number };
export const metrics = {
  contractAmount: '合同总额',
  receivableAmount: '应收总额',
  receivedAmount: '有效回款',
  allocatedAmount: '已核销金额',
  outstandingAmount: '未收应收',
  unallocatedAmount: '未核销回款',
  overdueAmount: '逾期未收',
} as const;
export type Summary = Record<keyof typeof metrics, string> & {
  asOfDate: string;
  customerId?: string;
  customerName?: string;
};
export type Daily = { date: string; receivedAmount: string; paymentCount: number };
export const methods: Record<string, string> = {
  BANK_TRANSFER: '银行转账',
  CASH: '现金',
  CHECK: '支票',
  OTHER: '其他',
};
export function moneyCents(value: string): bigint {
  if (!/^(0|[1-9]\d*)\.\d{2}$/.test(value)) throw new Error('金额必须是两位小数字符串');
  return BigInt(value.replace('.', ''));
}
export function formatMoney(value: string): string {
  moneyCents(value);
  const [whole, decimal] = value.split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimal}`;
}
export function validMoney(value: string): boolean {
  try {
    const cents = moneyCents(value);
    return cents > 0n && cents <= 999999999999n;
  } catch {
    return false;
  }
}
export function validId(value: string): boolean {
  return /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}
export function validDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function today(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
export function daysAgo(count: number): string {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - count);
  return d.toISOString().slice(0, 10);
}
export function validateRange(from: string, to: string): string {
  if (!validDate(from) || !validDate(to)) return '请输入有效的起止日期（年份不小于1000）';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 + 1;
  return days < 1 ? '开始日期不能晚于结束日期' : days > 366 ? '日期范围含首尾最多366天' : '';
}
export function validateAllocations(
  rows: AllocationInput[],
  required: boolean,
  budget?: string,
): string {
  if ((required && rows.length === 0) || rows.length > 100) return '核销明细须为1～100行';
  const ids = new Set<string>();
  let total = 0n;
  for (const row of rows) {
    if (!validId(row.receivableId)) return '应收 ID 必须为有效的正整数字符串';
    if (ids.has(row.receivableId)) return '同一请求不能重复填写应收 ID';
    ids.add(row.receivableId);
    if (!validMoney(row.amount)) return '核销金额须为0.01～9999999999.99，保留两位小数';
    total += moneyCents(row.amount);
  }
  return budget && total > moneyCents(budget) ? '核销合计超过可用回款金额' : '';
}
export function validatePayment(body: PaymentInput, now = today()): string {
  if (!validId(body.customerId)) return '请输入有效客户 ID';
  if (!validDate(body.paymentDate)) return '请输入有效回款日期';
  if (body.paymentDate > now) return '回款日期不能是未来日期（上海时区）';
  if (!validMoney(body.amount)) return '回款金额须为0.01～9999999999.99，保留两位小数';
  if (!methods[body.method]) return '请选择回款方式';
  if (
    body.referenceNo.trim() &&
    (!/^[A-Za-z0-9/_-]+$/.test(body.referenceNo.trim()) || body.referenceNo.trim().length > 80)
  )
    return '流水号最多80位，仅限字母、数字、/、_、-';
  if ([...body.note.trim()].length > 500) return '备注最多500字';
  return validateAllocations(body.allocations, false, body.amount);
}
export function query(values: Record<string, string | number>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (String(v).trim()) q.set(k, String(v).trim());
  return q.size ? `?${q}` : '';
}
