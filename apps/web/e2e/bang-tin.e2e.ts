import { expect, test } from '@playwright/test';
import { loginAsAdmin, loginAsUser } from './helpers.js';

test.describe('Bảng tin (docs/09-feed.md)', () => {
  test('BOARD đăng bài, thành viên thấy rồi thích và bình luận', async ({ browser }) => {
    const text = `Bài kiểm thử bảng tin ${Date.now()}`;

    const boardPage = await (await browser.newContext()).newPage();
    await loginAsAdmin(boardPage, 'board');
    await boardPage.goto('/portal/feed');
    await boardPage.getByLabel('Nội dung bài').fill(text);
    await boardPage.getByRole('button', { name: 'Đăng', exact: true }).click();
    await expect(boardPage.getByText(text)).toBeVisible();

    const memberPage = await (await browser.newContext()).newPage();
    await loginAsUser(memberPage, 'member.a');
    await memberPage.waitForURL(/\/portal/);
    await memberPage.goto('/portal/feed');
    const card = memberPage.locator('article', { hasText: text });
    await expect(card).toBeVisible();
    // Thành viên thường không có ô soạn bài
    await expect(memberPage.getByLabel('Nội dung bài')).toHaveCount(0);

    await card.getByRole('button', { name: /Thích/ }).click();
    await expect(card.getByRole('button', { name: /Thích · 1/ })).toBeVisible();

    await card.getByLabel('Viết bình luận').fill('Bình luận thử');
    await card.getByRole('button', { name: 'Gửi' }).click();
    await expect(card.getByText('Bình luận thử')).toBeVisible();
    await expect(card.getByText('Bình luận · 1')).toBeVisible();
  });
});
