import { expect, test } from '@playwright/test';
import { loginAsAdmin, loginAsUser, noOverflow } from './helpers.js';

const PHONE = { width: 390, height: 844 };

test.describe('Bảng tin (docs/09-feed.md)', () => {
  test('BOARD đăng bài, thành viên thích và bình luận, BOARD thấy chuông rồi trả lời, ẩn và hiện lại', async ({ browser }) => {
    const text = `Bài kiểm thử bảng tin ${Date.now()}`;
    const comment = `Bình luận thử ${Date.now()}`;

    const boardPage = await (await browser.newContext()).newPage();
    await loginAsAdmin(boardPage, 'board');
    await boardPage.goto('/portal/feed');
    await boardPage.getByRole('button', { name: 'Có gì hay kể cả nhà nghe?' }).click();
    const dialog = boardPage.getByRole('dialog', { name: 'Bài mới' });
    await expect(dialog.getByRole('button', { name: 'Cả CLB' })).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: 'Đăng bài' }).click();
    await expect(dialog.getByText('Bạn viết nội dung bài giúp tụi mình nhé.')).toBeVisible();
    await dialog.getByLabel('Nội dung bài').fill(text);
    await dialog.getByRole('button', { name: 'Đăng bài' }).click();
    await expect(dialog).toBeHidden();
    const boardCard = boardPage.locator('article', { hasText: text });
    await expect(boardCard).toBeVisible();

    const memberPage = await (await browser.newContext()).newPage();
    await loginAsUser(memberPage, 'member.a');
    await memberPage.waitForURL(/\/portal/);
    await memberPage.goto('/portal/feed');
    const card = memberPage.locator('article', { hasText: text });
    await expect(card).toBeVisible();
    // Thành viên thường không có ô viết bài
    await expect(memberPage.getByRole('button', { name: 'Có gì hay kể cả nhà nghe?' })).toHaveCount(0);

    await card.getByRole('button', { name: /^Thích bài viết/ }).click();
    await expect(card.getByRole('button', { name: 'Thích bài viết, 1 lượt thích' })).toHaveAttribute('aria-pressed', 'true');
    await card.getByLabel('Viết bình luận').fill(comment);
    await card.getByLabel('Viết bình luận').press('Enter');
    await expect(card.getByText(comment)).toBeVisible();
    await expect(card.getByRole('button', { name: 'Bình luận, đang có 1' })).toBeVisible();

    // Người viết bài được báo ở chuông, bấm vào là tới đúng bài và số chưa đọc giảm.
    await boardPage.reload();
    const bell = boardPage.getByRole('button', { name: /^Thông báo/ });
    await expect(bell).toHaveAccessibleName(/\d+ mới/);
    const before = Number(/(\d+) mới/.exec((await bell.getAttribute('aria-label')) ?? '')![1]);
    await bell.click();
    await boardPage.getByRole('dialog', { name: 'Thông báo' }).getByRole('link', { name: new RegExp(comment) }).click();
    await expect(boardPage).toHaveURL(/\/portal\/feed\?post=/);
    await expect(boardPage.getByRole('button', { name: /^Thông báo/ })).toHaveAccessibleName(before > 1 ? `Thông báo, ${before - 1} mới` : 'Thông báo');

    await boardCard.getByRole('button', { name: /^Trả lời bình luận của/ }).click();
    await boardCard.getByLabel(/^Trả lời (?!bình luận)/).fill('Trả lời thử');
    await boardCard.getByLabel(/^Trả lời (?!bình luận)/).press('Enter');
    await expect(boardCard.getByText('Trả lời thử')).toBeVisible();
    await expect(boardCard.getByRole('button', { name: /^Trả lời bình luận của/ }).first()).toBeFocused();

    await boardCard.getByRole('button', { name: /^Ẩn bình luận của/ }).first().click();
    await boardPage.getByRole('button', { name: 'Ẩn bình luận', exact: true }).click();
    await expect(boardCard.getByText(comment)).toHaveCount(0);
    await boardCard.getByRole('button', { name: 'Hiện lại' }).click();
    await expect(boardCard.getByText(comment)).toBeVisible();
    await expect(boardCard.getByText('Trả lời thử')).toBeVisible();
  });

  test('điện thoại: bình luận gập lại, chuông mở trang Thông báo, đánh dấu đã đọc hết', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await loginAsUser(page, 'member.a');
    await page.waitForURL(/\/portal/);
    await page.goto('/portal/feed');
    const card = page.locator('article').first();
    await expect(card.getByLabel('Viết bình luận')).toBeHidden();
    await card.getByRole('button', { name: /^Bình luận, đang có/ }).click();
    await expect(card.getByLabel('Viết bình luận')).toBeVisible();
    // Menu của bài là tấm trượt ở đáy màn.
    await card.getByRole('button', { name: /^Việc khác với bài/ }).click();
    const copy = page.getByRole('button', { name: 'Chép link' });
    await expect(copy).toBeVisible();
    expect((await copy.boundingBox())!.y).toBeGreaterThan(PHONE.height / 2);
    await page.keyboard.press('Escape');

    await page.getByRole('banner').getByRole('link', { name: /^Thông báo/ }).click();
    await expect(page).toHaveURL(/\/portal\/notifications$/);
    await expect(page.getByRole('heading', { name: 'Thông báo', exact: true })).toBeVisible();
    const readAll = page.getByRole('button', { name: 'Đánh dấu đã đọc hết' });
    if (await readAll.isVisible()) await readAll.click();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Thông báo', exact: true })).toBeVisible();
    await noOverflow(page);
  });
});
