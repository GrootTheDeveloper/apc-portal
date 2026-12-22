import { expect, test } from '@playwright/test';
import { loginAsUser } from './helpers.js';

test.describe('Ban của tôi', () => {
  test('quản lý ban thêm và đánh dấu xong một việc, thành viên chỉ xem', async ({ browser }) => {
    const title = `Việc kiểm thử ${Date.now()}`;

    const managerPage = await (await browser.newContext()).newPage();
    await loginAsUser(managerPage, 'manager.a');
    await managerPage.waitForURL(/\/portal/);
    await managerPage.goto('/portal/department');
    await managerPage.getByText('Thêm việc').click();
    await managerPage.getByLabel('Tên việc').fill(title);
    await managerPage.getByRole('button', { name: 'Thêm', exact: true }).click();
    const row = managerPage.locator('li', { hasText: title });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Đánh dấu xong' }).click();
    await expect(row.getByRole('button', { name: 'Bỏ đánh dấu xong' })).toBeVisible();

    const memberPage = await (await browser.newContext()).newPage();
    await loginAsUser(memberPage, 'member.a');
    await memberPage.waitForURL(/\/portal/);
    await memberPage.goto('/portal/department');
    await expect(memberPage.locator('li', { hasText: title })).toBeVisible();
    await expect(memberPage.getByText('Thêm việc')).toHaveCount(0);
  });
});
