import { expect, test } from '@playwright/test';
import { loginAsAdmin, loginAsUser } from './helpers.js';

test.describe('Bảng tin (docs/09-feed.md)', () => {
  test('BOARD đăng bài, thành viên thấy rồi thích và bình luận', async ({ browser }) => {
    const text = `Bài kiểm thử bảng tin ${Date.now()}`;

    const boardPage = await (await browser.newContext()).newPage();
    await loginAsAdmin(boardPage, 'board');
    await boardPage.goto('/portal/feed');
    await boardPage.getByLabel('Soạn bài đăng').fill(text);
    await boardPage.getByRole('button', { name: 'Đăng', exact: true }).click();
    await expect(boardPage.getByText(text)).toBeVisible();

    const memberPage = await (await browser.newContext()).newPage();
    await loginAsUser(memberPage, 'member.a');
    await memberPage.waitForURL(/\/portal/);
    await memberPage.goto('/portal/feed');
    const card = memberPage.locator('article', { hasText: text });
    await expect(card).toBeVisible();
    // Thành viên thường không có ô soạn bài
    await expect(memberPage.getByLabel('Soạn bài đăng')).toHaveCount(0);

    await card.getByRole('button', { name: 'Thích bài viết' }).click();
    await expect(card.getByText('1 lượt thích')).toBeVisible();

    // Bình luận gửi bằng Enter, không có nút Gửi
    await card.getByLabel('Viết bình luận').fill('Bình luận thử');
    await card.getByLabel('Viết bình luận').press('Enter');
    await expect(card.getByText('Bình luận thử')).toBeVisible();
    await expect(card.getByText('1 bình luận')).toBeVisible();

    // Thích và trả lời bình luận
    await card.getByRole('button', { name: /^Thích bình luận của/ }).click();
    await expect(card.getByRole('button', { name: /^Thích bình luận của/ })).toHaveText('Đã thích');
    await card.getByRole('button', { name: /^Trả lời bình luận của/ }).click();
    await card.getByPlaceholder(/^Trả lời /).fill('Trả lời thử');
    await card.getByPlaceholder(/^Trả lời /).press('Enter');
    await expect(card.getByText('Trả lời thử')).toBeVisible();
    await expect(card.getByText('2 bình luận')).toBeVisible();
  });
});
