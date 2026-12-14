import { describe, it, expect } from 'vitest';
import {
  moneyCents,
  formatMoney,
  validId,
  validDate,
  validatePayment,
  validateRange,
} from '../src/lib/domain';
// Catches floating point rounding, coercion, invalid dates and duplicate/over-budget allocations.
describe('financial boundaries', () => {
  it('formats amounts above Number precision exactly', () => {
    expect(moneyCents('9007199254740993.01')).toBe(900719925474099301n);
    expect(formatMoney('9007199254740993.01')).toBe('9,007,199,254,740,993.01');
  });
  it('rejects noncanonical money', () => {
    for (const value of ['1e3', '1.234', '01.00', '-1.00', '1', 'NaN'])
      expect(() => moneyCents(value)).toThrow();
  });
  it('preserves Long ids and rejects unsafe formats', () => {
    expect(validId('9223372036854775807')).toBe(true);
    for (const value of ['9223372036854775808', '0', '01', '1e2', '-1'])
      expect(validId(value)).toBe(false);
  });
  it('checks calendar dates and report range inclusively', () => {
    expect(validDate('2024-02-29')).toBe(true);
    expect(validDate('2025-02-29')).toBe(false);
    expect(validDate('0999-01-01')).toBe(false);
    expect(validateRange('2024-01-01', '2024-12-31')).toBe('');
    expect(validateRange('2024-01-01', '2025-01-01')).not.toBe('');
  });
  it('rejects duplicate receivables and over-allocation', () => {
    const body = {
      customerId: '1',
      paymentDate: '2026-01-01',
      amount: '10.00',
      method: 'BANK_TRANSFER',
      referenceNo: '',
      note: '',
      allocations: [
        { receivableId: '1', amount: '6.00' },
        { receivableId: '1', amount: '6.00' },
      ],
    };
    expect(validatePayment(body, '2026-11-16')).toMatch(/重复/);
    body.allocations[1].receivableId = '2';
    expect(validatePayment(body, '2026-11-16')).toMatch(/超过/);
    body.allocations[1].amount = '4.00';
    expect(validatePayment(body, '2026-11-16')).toBe('');
    body.paymentDate = '2026-11-17';
    expect(validatePayment(body, '2026-11-16')).toMatch(/未来/);
  });
});
