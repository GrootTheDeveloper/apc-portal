import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import * as OTPAuth from 'otpauth';

// Khớp với SEED_PASSWORD trong .github/workflows/ci.yml
export const SEED_PASSWORD = process.env.SEED_PASSWORD || 'e2e_ci_only';
// Secret TOTP cố định của dữ liệu mẫu (B3). Không đặt giá trị mặc định tự bịa: thiếu thì báo lỗi rõ.
export const SEED_TOTP_SECRET = process.env.SEED_TOTP_SECRET;

export function generateTotpCode(secret: string | undefined = SEED_TOTP_SECRET, timestamp = Date.now()): string {
  if (!secret) throw new Error('Thiếu SEED_TOTP_SECRET (secret TOTP của dữ liệu mẫu) để đăng nhập tài khoản cần mã 2 lớp.');
  const totp = new OTPAuth.TOTP({
    issuer: 'APC Portal',
    label: 'board',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });
  return totp.generate({ timestamp });
}

/** Trang không tràn ngang. Đợi phông về rồi mới đo: chưa có phông thì icon hiện thành chữ và chữ tạm cũng rộng hơn. */
export const noOverflow = (page: Page) =>
  expect.poll(() => page.evaluate('document.fonts.ready.then(() => document.documentElement.scrollWidth - window.innerWidth)')).toBeLessThanOrEqual(0);

/** `username` của dữ liệu mẫu; đăng nhập bằng email như người dùng thật. */
export async function loginAsUser(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${username}@example.com`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(SEED_PASSWORD);
  await page.locator('main').getByRole('button', { name: 'Đăng nhập' }).click();
}

/** Nơi giữ phiên đã qua 2 lớp trong một lượt chạy; Playwright dọn thư mục này trước mỗi lượt. */
function savedSession(username: string) {
  const dir = test.info().project.outputDir;
  mkdirSync(dir, { recursive: true });
  return join(dir, `phien-${username}.json`);
}

/** Dùng lại phiên còn hạn của lượt trước: mã 2 lớp chỉ dùng được một lần, nhập sai nhiều lần thì tài khoản bị khóa 15 phút. */
export async function loginAsAdmin(page: Page, username: string = 'board') {
  const file = savedSession(username);
  if (existsSync(file)) {
    await page.context().addCookies(JSON.parse(readFileSync(file, 'utf8')));
    if ((await page.request.get('/api/auth/me')).ok()) {
      await page.goto('/login');
      await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15000 });
      return;
    }
    await page.context().clearCookies();
  }
  await loginAsUser(page, username);
  await enterTwoFactorCode(page);
  writeFileSync(file, JSON.stringify(await page.context().cookies()));
}

/** Đang ở bước nhập mã 2 lớp: nhập mã đúng cho tới khi qua. */
export async function enterTwoFactorCode(page: Page) {
  // `board`, `techadmin` trong seed đã bật 2 lớp (B3): chờ ô nhập mã hiện ra thay vì đoán theo URL lúc trang còn
  // đang chuyển. Mỗi mã chỉ dùng được một lần (chống replay) và server nhận lệch ±1 chu kỳ 30 giây, nên nhiều file e2e
  // cùng đăng nhập `board` thì lượt sau dùng mã của chu kỳ kế tiếp, hết mã thì chờ sang chu kỳ mới.
  test.setTimeout(180_000);
  const totpInput = page.getByLabel('Mã 6 số');
  await totpInput.waitFor({ timeout: 15000 });
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt >= 2) await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
    await totpInput.fill(generateTotpCode(SEED_TOTP_SECRET, Date.now() + (attempt === 0 ? 0 : 30_000)));
    await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    const passed = await page
      .waitForURL((url) => !url.pathname.includes('/two-factor'), { timeout: 5000 })
      .then(() => true, () => false);
    if (passed) return;
  }
  throw new Error('Không qua được bước nhập mã 2 lớp.');
}
