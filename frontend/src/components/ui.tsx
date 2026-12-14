import type { ReactNode } from 'react';
import {
  Badge,
  Button as FluentButton,
  useRestoreFocusTarget,
  Dialog,
  DialogSurface,
  DialogBody,
  DialogTitle,
  DialogContent,
  DialogActions,
  Field,
  Input,
  Select,
  Textarea,
  Spinner,
  Table,
  TableHeader,
  TableRow,
  TableHeaderCell,
  TableBody,
  TableCell,
} from '@fluentui/react-components';
import { IconX, IconInbox, IconAlertCircle, IconRefresh } from '@tabler/icons-react';
import { formatMoney, metrics, type Summary } from '../lib/domain';
export function Money({ value }: { value: string }) {
  return <span className="money">{formatMoney(value)}</span>;
}
export function Status({ status }: { status: string }) {
  return (
    <Badge
      appearance="tint"
      color={status === 'ACTIVE' ? 'success' : status === 'VOID' ? 'subtle' : 'warning'}
    >
      {status === 'ACTIVE' ? '有效' : status === 'VOID' ? '已作废' : status}
    </Badge>
  );
}
export function Notice({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'error' | 'success' | 'warning';
}) {
  return (
    <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <IconAlertCircle size={18} />
      <div>{children}</div>
    </div>
  );
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <div className="panel-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function PageTitle({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <div className="eyebrow">客户回款数据库系统</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
export function Empty({
  title = '暂无记录',
  description = '调整筛选条件后重试，或登记第一笔回款。',
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <IconInbox size={28} />
      </div>
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function ResourceState({
  loading,
  error,
  reload,
}: {
  loading: boolean;
  error: string;
  reload: () => void;
}) {
  if (loading)
    return (
      <div className="loading">
        <Spinner size="small" label="正在读取数据" />
      </div>
    );
  if (error)
    return (
      <Notice tone="error">
        <strong>数据加载失败</strong>
        <p>{error}</p>
        <Button size="small" icon={<IconRefresh size={16} />} onClick={reload}>
          重新加载
        </Button>
      </Notice>
    );
  return null;
}
export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  hint,
  required = false,
  maxLength,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'date' | 'email' | 'tel';
  hint?: string;
  required?: boolean;
  maxLength?: number;
  disabled?: boolean;
}) {
  return (
    <Field label={label} required={required} hint={hint}>
      <Input
        type={type}
        value={value}
        onChange={(_, d) => onChange(d.value)}
        maxLength={maxLength}
        disabled={disabled}
      />
    </Field>
  );
}
export function SelectField({
  label,
  value,
  onChange,
  options,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Record<string, string>;
  required?: boolean;
}) {
  return (
    <Field label={label} required={required}>
      <Select value={value} onChange={(_, d) => onChange(d.value)}>
        {Object.entries(options).map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </Select>
    </Field>
  );
}
export function TextAreaField({
  label,
  value,
  onChange,
  hint,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  maxLength?: number;
}) {
  return (
    <Field label={label} hint={hint}>
      <Textarea
        value={value}
        onChange={(_, d) => onChange(d.value)}
        maxLength={maxLength}
        resize="vertical"
      />
    </Field>
  );
}
export function Modal({
  title,
  open,
  onClose,
  children,
  footer,
  wide = false,
  locked = false,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  locked?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(_, d) => {
        if (!d.open && !locked) onClose();
      }}
    >
      <DialogSurface className={wide ? 'modal wide' : 'modal'}>
        <DialogBody>
          <DialogTitle
            action={
              <Button
                appearance="subtle"
                aria-label="关闭弹窗"
                disabled={locked}
                icon={<IconX size={20} />}
                onClick={onClose}
              />
            }
          >
            {title}
          </DialogTitle>
          <DialogContent>{children}</DialogContent>
          {footer && <DialogActions fluid>{footer}</DialogActions>}
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
export function DataTable({
  headers,
  children,
  empty,
}: {
  headers: string[];
  children?: ReactNode;
  empty?: ReactNode;
}) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="数据表，可横向滚动">
      <Table size="small">
        <TableHeader>
          <TableRow>
            {headers.map((h) => (
              <TableHeaderCell key={h} className={/金额|余额/.test(h) ? 'numeric' : ''}>
                {h}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
      {empty}
    </div>
  );
}
export const Button: typeof FluentButton = ((props: Parameters<typeof FluentButton>[0]) => {
  const restore = useRestoreFocusTarget();
  return <FluentButton {...restore} {...props} />;
}) as typeof FluentButton;
export { TableRow, TableCell, Badge, Field, Textarea };
export function Metrics({ data, compact = false }: { data: Summary; compact?: boolean }) {
  const keys = Object.keys(metrics) as (keyof typeof metrics)[];
  return (
    <div className={`metrics ${compact ? 'compact' : ''}`}>
      {keys.map((key) => (
        <div key={key} className={`metric ${key === 'receivedAmount' ? 'featured' : ''}`}>
          <span>{metrics[key]}</span>
          <div data-testid={`metric-${key}`}>
            <small>¥</small>
            <Money value={data[key]} />
          </div>
          <p>
            {key === 'receivedAmount'
              ? '仅计入有效回款'
              : key === 'outstandingAmount'
                ? '应收总额 − 有效核销'
                : key === 'unallocatedAmount'
                  ? '有效回款 − 有效核销'
                  : key === 'overdueAmount'
                    ? '到期日早于统计日'
                    : '人民币 · CNY'}
          </p>
        </div>
      ))}
    </div>
  );
}
