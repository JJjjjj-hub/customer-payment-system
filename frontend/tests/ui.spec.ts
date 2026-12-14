import { test, expect } from '@playwright/test';
// Tests use the separate disposable MySQL demo; never point at a shared database.
test('A pages query the real customer, contract and receivable lists', async ({ page }) => {
  for (const [path, title, businessNo] of [
    ['customers', '客户', '-001'],
    ['contracts', '合同', '-001'],
    ['receivables', '应收', '-001'],
  ]) {
    const response = page.waitForResponse((r) => r.url().includes(`/api/${path}?`));
    await page.goto(`/#/${path}`);
    expect((await response).status()).toBe(200);
    await expect(page.getByRole('heading', { name: title + '管理', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: new RegExp(businessNo) }).first()).toBeVisible();
    await page.getByRole('button', { name: `新增${title}`, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).not.toBeVisible();
  }
});
test('real payment creation, allocation, void and current report', async ({ page }) => {
  await page.goto('/#/payments');
  await page.getByRole('button', { name: '登记回款', exact: true }).click();
  await page.getByRole('button', { name: '填入演示数据' }).click();
  await page.getByLabel('业务流水号').fill(`E2E-${Date.now()}`);
  await page.getByRole('button', { name: '确认登记', exact: true }).click();
  await expect(page.getByRole('heading', { name: '回款详情', exact: true })).toBeVisible();
  await expect(page.getByTestId('detail-unallocated')).toContainText('500.00');
  await page.getByRole('button', { name: '追加核销', exact: true }).click();
  await page.getByRole('textbox', { name: '应收 ID 1', exact: true }).fill('1');
  await page.getByRole('textbox', { name: '核销金额 1', exact: true }).fill('500.00');
  await page.getByRole('button', { name: '确认核销', exact: true }).click();
  await expect(page.getByTestId('detail-unallocated')).toContainText('0.00');
  await page.getByRole('button', { name: '作废回款', exact: true }).click();
  await page.getByLabel('作废原因').fill('前端自动验收登记，核对完成后作废');
  await page.getByRole('button', { name: '确认作废', exact: true }).click();
  await expect(page.getByTestId('detail-status')).toHaveText('已作废');
  await expect(page.getByTestId('allocation-history').getByRole('row')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await page.goto('/#/reports');
  await expect(page.getByTestId('metric-receivedAmount')).toContainText('0.00');
  await expect(page.getByTestId('metric-outstandingAmount')).toContainText('15,000.00');
});
test('API lab reports real validation error and replays original key', async ({ page }) => {
  await page.goto('/#/api');
  await page.getByLabel('接口').selectOption('create');
  await page.getByLabel('JSON 请求体').fill('{"unexpected":true}');
  await page.getByRole('button', { name: '发送请求', exact: true }).click();
  await expect(page.getByTestId('lab-response')).toContainText('VALIDATION_ERROR');
  await expect(page.getByTestId('lab-response')).toContainText('400');
  await page.getByRole('button', { name: '按原请求重发', exact: true }).click();
  await expect(page.getByTestId('history-count')).toContainText('2');
});
test('seven routes remain readable at responsive sizes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      'overview',
      'customers',
      'contracts',
      'receivables',
      'payments',
      'reports',
      'api',
    ]) {
      await page.goto(`/#/${path}`);
      await expect(page.locator('main h1')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test('lost write response survives reload and retries exactly once in the database', async ({
  page,
  request,
}) => {
  const reference = `E2E-LOST-${Date.now()}`;
  let writtenId = '';
  let originalKey = '';
  await page.route('**/api/payments', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    originalKey = route.request().headers()['idempotency-key'];
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    writtenId = (await response.json()).data.id;
    await route.abort('connectionreset');
  });
  await page.goto('/#/payments');
  await page.getByRole('button', { name: '登记回款', exact: true }).click();
  await page.getByRole('textbox', { name: '客户 ID', exact: true }).last().fill('1');
  await page.getByRole('textbox', { name: '回款金额', exact: true }).fill('10.00');
  await page.getByLabel('业务流水号').fill(reference);
  await page.getByRole('button', { name: '确认登记', exact: true }).click();
  await expect(page.getByText('此操作结果尚未确认', { exact: true })).toBeVisible();
  const stored = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem('receipts:pending:v1')!),
  );
  expect(stored.key).toBe(originalKey);
  expect(JSON.parse(stored.body).amount).toBe('10.00');
  await page.unroute('**/api/payments');
  await page.reload();
  await expect(page.getByText('存在结果未确认的写请求。', { exact: false })).toBeVisible();
  await page.goto('/#/api');
  await page.getByRole('button', { name: '恢复并重试原请求' }).click();
  await expect(page.getByTestId('lab-response')).toContainText('201');
  await expect(page.getByRole('heading', { name: '待确认写请求' })).toHaveCount(0);
  const rows = (await (await request.get(`/api/payments?keyword=${reference}`)).json()).data.items;
  expect(rows).toHaveLength(1);
  expect(rows[0].id).toBe(writtenId);
  expect(rows[0].amount).toBe('10.00');
  const cleanup = await request.post(`/api/payments/${writtenId}/void`, {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    data: { reason: '响应丢失恢复验收完成' },
  });
  expect(cleanup.status()).toBe(200);
  // Replay the saved successful create after void: snapshot is old; current GET remains VOID.
  await page.getByRole('button', { name: '按原请求重发', exact: true }).click();
  await expect(page.getByTestId('lab-response')).toContainText('ACTIVE');
  const current = (await (await request.get(`/api/payments/${writtenId}`)).json()).data;
  expect(current.status).toBe('VOID');
  expect(current.unallocatedAmount).toBe('0.00');
});

test('business form blocks imprecise money and duplicate allocations before transmission', async ({
  page,
}) => {
  await page.goto('/#/payments');
  await page.getByRole('button', { name: '登记回款', exact: true }).click();
  await page.getByRole('button', { name: '填入演示数据' }).click();
  await page.getByRole('textbox', { name: '回款金额', exact: true }).fill('1e3');
  await page.getByRole('button', { name: '确认登记', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('两位小数');
  await page.getByRole('textbox', { name: '回款金额', exact: true }).fill('5000.00');
  await page.getByRole('textbox', { name: '应收 ID 2', exact: true }).fill('1');
  await page.getByRole('button', { name: '确认登记', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('重复');
  expect(await page.evaluate(() => sessionStorage.getItem('receipts:pending:v1'))).toBeNull();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '登记回款', exact: true })).toBeFocused();
});

test('reports use real customer endpoint and reject oversized inclusive range', async ({
  page,
}) => {
  await page.goto('/#/reports?customerId=1');
  await expect(page.getByTestId('metric-outstandingAmount')).toContainText('15,000.00');
  await page.getByLabel('开始日期').fill('2024-01-01');
  await page.getByLabel('结束日期').fill('2025-01-01');
  await page.getByRole('button', { name: '查询报表' }).click();
  await expect(page.getByRole('alert')).toContainText('366');
  await page.getByLabel('客户 ID', { exact: true }).fill('999999');
  await page.getByLabel('开始日期').fill('2026-11-01');
  await page.getByLabel('结束日期').fill('2026-11-16');
  await page.getByRole('button', { name: '查询报表' }).click();
  await expect(page.getByText(/RESOURCE_NOT_FOUND/).first()).toBeVisible();
});

test('keyboard dialog and navigation work with reduced motion on small landscape', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto('/#/payments');
  await page.getByRole('button', { name: '打开菜单' }).click();
  await page.getByRole('link', { name: '客户管理' }).click();
  const trigger = page.getByRole('button', { name: '新增客户', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('disconnected reads show an error and reload returns real data', async ({ page }) => {
  await page.route('**/api/reports/summary', (route) => route.abort('connectionrefused'));
  await page.goto('/#/overview');
  await expect(page.getByRole('alert')).toContainText('NETWORK_ERROR');
  await expect(page.getByTestId('metric-receivedAmount')).toHaveCount(0);
  await page.unroute('**/api/reports/summary');
  await page.getByRole('button', { name: '重新加载', exact: true }).click();
  await expect(page.getByTestId('metric-receivedAmount')).toContainText('0.00');
});

test('payment filters and server pagination preserve real results', async ({ page }) => {
  await page.goto('/#/payments');
  await page.getByLabel('回款状态', { exact: true }).selectOption('ACTIVE');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.getByText('暂无记录', { exact: true })).toBeVisible();
  await page.getByLabel('回款状态', { exact: true }).selectOption('VOID');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.getByRole('button', { name: '详情', exact: true }).first()).toBeVisible();
  await page.getByLabel('每页条数').selectOption('10');
  await expect(page.getByText(/共 \d+ 条 · 第 1/)).toBeVisible();
  await expect(page.getByRole('button', { name: '上一页' })).toBeDisabled();
});

test('long payment numbers fit their own table column', async ({ page }) => {
  await page.goto('/#/overview');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const fits = await page
      .locator('tbody tr')
      .first()
      .locator('td')
      .first()
      .evaluate((cell) => {
        const text = cell.querySelector('strong')!;
        return text.getBoundingClientRect().right <= cell.getBoundingClientRect().right;
      });
    expect(fits).toBe(true);
  }
});

test('records created through A forms carry their IDs into the next business step', async ({
  page,
}) => {
  const suffix = Date.now();
  const customerNo = `UI-C-${suffix}`;
  const contractNo = `UI-CT-${suffix}`;
  const receivableNo = `UI-AR-${suffix}`;
  const dialog = page.getByRole('dialog');

  async function save(path: string) {
    const response = page.waitForResponse(
      (r) => r.url().endsWith('/api/' + path) && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    const result = await response;
    expect(result.status()).toBe(201);
    const body = await result.json();
    await expect(dialog).not.toBeVisible();
    return body.data.id as string;
  }

  await page.goto('/#/customers');
  await page.getByRole('button', { name: '新增客户', exact: true }).click();
  await dialog.getByLabel('客户编号').fill(customerNo);
  await dialog.getByLabel('客户名称').fill('前端验收客户');
  const customer = await save('customers');
  await expect(page.getByRole('cell', { name: customerNo, exact: true })).toBeVisible();

  await page.goto('/#/contracts');
  await page.getByRole('button', { name: '新增合同', exact: true }).click();
  await dialog.getByLabel('合同编号').fill(contractNo);
  await dialog.getByLabel('客户 ID').fill(customer);
  await dialog.getByLabel('合同名称').fill('前端验收合同');
  await dialog.getByLabel('合同金额').fill('100.00');
  const contract = await save('contracts');
  await expect(page.getByRole('cell', { name: contractNo, exact: true })).toBeVisible();

  await page.goto('/#/receivables');
  await page.getByRole('button', { name: '新增应收', exact: true }).click();
  await dialog.getByLabel('应收编号').fill(receivableNo);
  await dialog.getByLabel('合同 ID').fill(contract);
  await dialog.getByLabel('应收金额').fill('100.00');
  await dialog.getByLabel('到期日').fill('2027-12-31');
  await save('receivables');
  const entry = page.getByRole('row').filter({ hasText: receivableNo });
  await expect(entry.getByRole('cell', { name: '未收', exact: true })).toBeVisible();
  await entry.getByRole('button', { name: '详情' }).click();
  await expect(dialog.getByText(receivableNo, { exact: true })).toBeVisible();
});
