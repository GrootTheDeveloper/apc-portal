import { test, expect } from '@playwright/test';
import { loginAsUser, loginAsAdmin } from './helpers.js';

test.describe('Quản trị & Phân quyền (docs/qa/06-quan-tri.md)', () => {
  test('KB-06-03: Thành viên member.a bị chặn khi truy cập /admin', async ({ page }) => {
    await loginAsUser(page, 'member.a');

    // Chờ đăng nhập xong vào /portal theo đúng review
    await page.waitForURL(/\/portal/);

    // Thử truy cập thẳng /admin
    await page.goto('/admin');

    // RequireAuth hiện màn Forbidden tại chỗ với lời nói rõ trang của ai, bạn đang là ai
    await expect(page.getByRole('heading', { name: 'Trang này của Ban Chủ nhiệm, trưởng ban và người phụ trách kỹ thuật' })).toBeVisible();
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
    await page.goto('/admin/recruitment');
    await expect(page.getByRole('navigation', { name: 'Tuyển thành viên' }).getByRole('link')).toHaveText(['Xét đơn', 'Phỏng vấn', 'Báo kết quả']);
    await expect(page.getByRole('region', { name: /^Đơn mới/ })).toBeVisible();

    // KB-06-08: xem nhật ký nghiệp vụ; nhật ký bảo mật phải nhập mã sự cố và lý do. Chung test với phần trên vì mã
    // 2 lớp không dùng lại được: thêm một lần đăng nhập board trong cùng 30 giây sẽ bị chặn.
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/admin/audit-logs');
    await expect(page.getByRole('heading', { name: 'Nhật ký thao tác' })).toBeVisible();
    await expect(page.getByRole('button', { name: /sửa|xóa nhật ký/i })).toHaveCount(0);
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

  // Chưa tự động hóa: chạy tay theo docs/qa/06-quan-tri.md cho tới khi có test.
  test.fixme('KB-06-01: board soạn, công bố bài, thấy ở /news rồi gỡ bài', async () => {});
  test.fixme('KB-06-02: manager.a chỉ quản lý bài của Ban A, không thấy nút công bố', async () => {});
  test.fixme('KB-06-04: board xét hồ sơ Mới → Đang xét → Mời phỏng vấn → Đã chấp nhận', async () => {});
  test.fixme('KB-06-06: techadmin không xem được nội dung nghiệp vụ', async () => {});
});