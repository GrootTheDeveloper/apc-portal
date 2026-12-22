// B7 — chạy thử retention: đếm bản ghi hết hạn lưu giữ, không sửa dữ liệu, chỉ in số lượng.
// Local: `pnpm --filter @apc/api retention:dry-run`. Trong image đã build: `node dist/scripts/retention-dry-run.js`.
// Hướng dẫn và báo cáo: docs/ops/retention-dry-run.md.

import { fileURLToPath } from 'node:url'

import { config as loadEnvFile } from 'dotenv'

import { db } from '../db/client.js'
import { runRetentionDryRun } from '../modules/retention/service.js'

// .env ở gốc repo khi chạy local; staging/production truyền biến môi trường trực tiếp.
loadEnvFile({ path: fileURLToPath(new URL('../../../../.env', import.meta.url)), quiet: true })

try {
  const counts = await runRetentionDryRun()
  console.table({
    'Hồ sơ dự bị, không trúng tuyển hoặc đã rút': counts.unsuccessfulApplications,
    'Lời mời nộp đơn hết hạn chưa dùng': counts.unusedInvites,
    'Câu trả lời của hồ sơ được chấp nhận': counts.acceptedApplications,
    'Đăng ký sự kiện của khách': counts.guestRegistrations,
    'Liên hệ của tài khoản ngừng hoạt động': counts.inactiveAccounts,
    'Bản ghi gửi email': counts.emailDeliveries,
  })
} finally {
  await db.$disconnect()
}
