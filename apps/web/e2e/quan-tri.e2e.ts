import { expect, type Page, test } from '@playwright/test';
import { loginAsUser, loginAsAdmin } from './helpers.js';

test.describe('Quản trị & Phân quyền (docs/qa/06-quan-tri.md)', () => {
  test('KB-06-03: Thành viên member.a bị chặn khi truy cập /admin', async ({ page }) => {
    await loginAsUser(page, 'member.a');

    // Chờ đăng nhập xong vào /portal theo đúng review
    await page.waitForURL(/\/portal/);

    // Thử truy cập thẳng /admin
    await page.goto('/admin');

    // RequireAuth hiện màn Forbidden tại chỗ với lời nói rõ trang của ai, bạn đang là ai
    await expect(page.getByRole('heading', { name: 'Trang này của Ban Chủ nhiệm, trưởng ban và người giữ quyền kỹ thuật' })).toBeVisible();
    await expect(page.getByText('Bạn đang là thành viên Ban A.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Về Bảng tin' })).toBeVisible();

    // Không có mục menu/nút Quản trị trên thanh điều hướng
    await expect(page.getByRole('button', { name: 'Quản trị' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Quản trị' })).toHaveCount(0);
  });

  test('Ban Chủ nhiệm (board) đăng nhập vào /admin và mở được trang tuyển thành viên, xem nhật ký (KB-06-08)', async ({ page }) => {
    await loginAsAdmin(page, 'board');

    // Truy cập trang quản trị
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin/);
    await expect(page.getByText('Trang này của')).toHaveCount(0);

    // Mở trang quản lý tuyển thành viên (/admin/recruitment)
    // Mở đúng đợt có đơn của dữ liệu mẫu: các tệp test khác cũng mở đợt mới, có đợt chưa ai nộp.
    const { items } = (await (await page.request.get('/api/public/recruitment-rounds')).json()) as { items: { id: string; slug: string }[] };
    await page.goto(`/admin/recruitment?roundId=${items.find(({ slug }) => slug === 'round-open')!.id}`);
    await expect(page.getByRole('navigation', { name: 'Tuyển thành viên' }).getByRole('link')).toHaveText(['Xét đơn', 'Phỏng vấn', 'Báo kết quả']);
    await expect(page.getByRole('region', { name: /^Đơn mới/ })).toBeVisible();

    // KB-06-08: xem nhật ký nghiệp vụ; nhật ký bảo mật phải nhập mã sự cố và lý do. Chung test với phần trên vì mã
    // 2 lớp không dùng lại được: thêm một lần đăng nhập board trong cùng 30 giây sẽ bị chặn.
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/admin/audit-logs');
    await expect(page.getByRole('heading', { name: 'Nhật ký thao tác' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^(sửa|xóa)( nhật ký)?$/i })).toHaveCount(0);
    expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);

    await page.getByRole('button', { name: 'Xem theo mã sự cố' }).click();
    await page.getByLabel('mã sự cố').fill('INC-sai');
    await page.getByLabel('lý do').fill('Kiểm tra đăng nhập bất thường');
    await page.getByRole('button', { name: 'Xem nhật ký' }).click();
    // Sai dạng mã: form giữ nguyên, không tải dữ liệu, không mất lý do đã nhập.
    await expect(page.getByLabel('lý do')).toHaveValue('Kiểm tra đăng nhập bất thường');
    await page.getByLabel('mã sự cố').fill('INC-20261112-01');
    await page.getByRole('button', { name: 'Xem nhật ký' }).click();

    // Vừa đăng nhập 2 lớp nên chắc chắn có dòng đăng nhập trong ngày.
    await page.getByRole('button', { name: /đã (đăng nhập|nhập mã 2 bước)/ }).first().click();
    await page.getByRole('link', { name: /^Xem chi tiết/ }).click();
    await expect(page.getByRole('heading', { name: 'Thay đổi' })).toBeVisible();
    expect(page.url()).not.toContain('INC-');

    // Mở thẳng link không mang theo mã sự cố: API trả 403, phải nhập lại.
    const other = await page.context().newPage();
    await other.goto(page.url());
    await expect(other.getByRole('button', { name: 'Xem nhật ký' })).toBeVisible();
  });

  // KB-06-01 (đăng rồi gỡ bài) nằm ở nen-chung.e2e.ts, KB-06-04 (xét một đơn từ đầu tới cuối) ở tuyen-tron-dot.e2e.ts.

  test('KB-06-02: manager.a chỉ quản lý bài của Ban A, không thấy nút đăng công khai', async ({ page, browser, baseURL }) => {
    const headers = { origin: new URL(baseURL!).origin };
    const tag = Date.now().toString(36);
    const write = async (author: Page, title: string) => {
      const response = await author.request.post('/api/admin/content/posts', { data: { title, category: 'Tin CLB', scope: 'PUBLIC' }, headers });
      expect(response.ok(), await response.text()).toBe(true);
      return (await response.json()) as { id: string; updatedAt: string };
    };
    const other = await (await browser.newContext({ baseURL })).newPage();
    await loginAsUser(other, 'manager.b');
    await other.waitForURL((url) => url.pathname !== '/login');
    const theirs = await write(other, `Bài ban B ${tag}`);
    await other.context().close();

    await loginAsUser(page, 'manager.a');
    await page.waitForURL((url) => url.pathname !== '/login');
    const mine = await write(page, `Bài ban A ${tag}`);
    await page.goto(`/admin/content/posts?q=${tag}`);
    await expect(page.getByRole('link', { name: `Bài ban A ${tag}`, exact: true })).toBeVisible();
    await expect(page.getByText(`Bài ban B ${tag}`)).toHaveCount(0);

    await page.goto(`/admin/content/posts/${theirs.id}`);
    await expect(page.getByRole('main').getByRole('heading', { name: /không tìm thấy/i })).toBeVisible();

    await page.goto(`/admin/content/posts/${mine.id}`);
    await expect(page.getByRole('button', { name: 'Gửi duyệt' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng bài' })).toHaveCount(0);
    // Gọi thẳng API cũng không đăng được.
    const publish = await page.request.patch(`/api/admin/content/posts/${mine.id}/status`, { data: { action: 'PUBLISH', updatedAt: mine.updatedAt }, headers });
    expect(publish.status()).toBe(403);
  });

  test('KB-06-06: techadmin không xem được nội dung nghiệp vụ', async ({ page }) => {
    await loginAsAdmin(page, 'techadmin');
    const headers = { origin: new URL(page.url()).origin };
    for (const path of ['/admin/members', '/admin/recruitment', '/admin/content/posts', '/admin/documents']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: 'Trang này của Ban Chủ nhiệm và trưởng ban' }), path).toBeVisible();
      const response = path === '/admin/members' ? await page.request.post('/api/admin/members/search', { data: {}, headers }) : await page.request.get(`/api${path}`);
      // Kho tài liệu còn giấu luôn là có nội dung, nên trả 404.
      expect(response.status(), path).toBe(path === '/admin/documents' ? 404 : 403);
    }
  });
});
