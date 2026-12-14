// Run only against the disposable demo on 5173. Creates a payment, captures real UI, then voids it.
import { chromium, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const base = 'http://127.0.0.1:5173';
const out = '../课程报告材料/前端阶段材料/';
mkdirSync(out + '截图', { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
async function get(path) {
  return (await (await page.request.get(base + path)).json()).data;
}
const evidence = {
  date: new Date().toISOString(),
  source: 'real browser + Vite proxy + disposable MySQL',
  before: await get('/api/reports/summary'),
};
if (evidence.before.receivedAmount !== '0.00' || evidence.before.receivableAmount !== '15000.00') {
  await browser.close();
  throw new Error('Expected a disposable demo with 15000 receivables and zero effective payments.');
}
let id;
async function shot(name) {
  await page.locator('.site-footer').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: out + `截图/${name}.png`, fullPage: true });
}
try {
  await page.goto(base + '/#/payments');
  await page.getByRole('button', { name: '登记回款', exact: true }).click();
  await page.getByRole('button', { name: '填入演示数据' }).click();
  const reference = 'SCREENSHOT-' + Date.now();
  await page.getByLabel('业务流水号').fill(reference);
  await page.screenshot({ path: out + '截图/payment-form-1440.png', fullPage: true });
  await page.getByRole('button', { name: '确认登记', exact: true }).click();
  await expect(page.getByTestId('detail-unallocated')).toContainText('500.00');
  id = (await get('/api/payments?keyword=' + reference)).items[0].id;
  evidence.paymentId = id;
  evidence.afterCreate = await get('/api/reports/summary');
  evidence.detailAfterCreate = await get('/api/payments/' + id);
  await page.screenshot({ path: out + '截图/payment-detail-1440.png', fullPage: true });
  await page.keyboard.press('Escape');
  for (const path of ['overview', 'customers', 'contracts', 'receivables', 'payments', 'reports', 'api']) {
    await page.goto(base + '/#/' + path);
    await expect(page.locator('main h1')).toBeVisible();
    if (path === 'overview' || path === 'reports') {
      await expect(page.getByTestId('metric-receivedAmount')).toContainText('5,000.00');
      await expect(page.locator('.chart-wrap svg')).toBeVisible();
    }
    if (path === 'overview' || path === 'payments') {
      await expect(page.locator('.table-scroll tbody tr').first()).toBeVisible();
    }
    if (path === 'reports') await expect(page.locator('.table-scroll tbody tr').last()).toBeVisible();
    await shot(path + '-1440');
  }
  await page.getByLabel('接口').selectOption('create');
  await page.getByLabel('JSON 请求体').fill('{"unexpected":true}');
  await page.getByRole('button', { name: '发送请求', exact: true }).click();
  await expect(page.getByTestId('lab-response')).toContainText('VALIDATION_ERROR');
  await shot('api-error-1440');
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(base + '/#/overview');
    await expect(page.getByTestId('metric-receivedAmount')).toContainText('5,000.00');
    await expect(page.locator('.table-scroll tbody tr').first()).toBeVisible();
    await shot('overview-' + width);
  }
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto(base + '/#/payments?id=' + id);
  await expect(page.getByTestId('detail-unallocated')).toContainText('500.00');
  await page.getByRole('button', { name: '追加核销', exact: true }).click();
  await page.getByRole('textbox', { name: '应收 ID 1', exact: true }).fill('1');
  await page.getByRole('textbox', { name: '核销金额 1', exact: true }).fill('500.00');
  await page.getByRole('button', { name: '确认核销', exact: true }).click();
  await expect(page.getByTestId('detail-unallocated')).toContainText('0.00');
  evidence.afterAppend = await get('/api/reports/summary');
  await page.getByRole('button', { name: '作废回款', exact: true }).click();
  await page.getByLabel('作废原因').fill('截图与报告闭环验收完成');
  await page.getByRole('button', { name: '确认作废', exact: true }).click();
  await expect(page.getByTestId('detail-status')).toHaveText('已作废');
  await page.screenshot({ path: out + '截图/payment-void-history-1440.png', fullPage: true });
  evidence.afterVoid = await get('/api/reports/summary');
  evidence.detailAfterVoid = await get('/api/payments/' + id);
  evidence.pageErrors = errors;
  writeFileSync(out + 'HTTP前端闭环实测.json', JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify({ id, errors, before: evidence.before, afterVoid: evidence.afterVoid }));
} finally {
  if (id && (await get('/api/payments/' + id)).status === 'ACTIVE') {
    await page.request.post(base + `/api/payments/${id}/void`, {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: { reason: '截图脚本结束清理临时记录' },
    });
  }
  await browser.close();
}
