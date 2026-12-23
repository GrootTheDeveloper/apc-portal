import { fileURLToPath } from 'node:url'

import { config as loadEnvFile } from 'dotenv'

import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import { startJob, type Job } from './lib/jobs.js'
import { runRoleExpiry } from './modules/accounts/roleExpiry.js'
import { remindContestants } from './modules/events/contestReminder.js'
import { endPastEvents } from './modules/events/service.js'
import { settleHandovers } from './modules/handover/settle.js'
import { createMailer, processEmailQueue } from './modules/email/service.js'
import { createScanner } from './modules/files/scan.js'
import { rescanPendingFiles } from './modules/files/service.js'
import { createMemoryStorage, createS3Storage } from './modules/files/storage.js'
import { cleanupExpiredExports } from './modules/exports/service.js'
import { closeExpiredRecruitmentRounds } from './modules/recruitment/service.js'
import { applyDueStatusChanges, clearExpiredContacts } from './modules/members/status.service.js'
import { runDailyRetention, runDailyRetentionDryRun } from './modules/retention/service.js'

// .env nằm ở gốc repo (docs/07). Production truyền biến môi trường trực tiếp, không cần file.
loadEnvFile({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true })

// Production thiếu FILE_SCAN_MODE=clamav thì loadConfig ném lỗi, API không khởi động (D2).
const config = loadConfig()
// Playwright runs the API without SeaweedFS/R2. Keep its file-backed flows real
// while using the same in-memory storage adapter used by API integration tests.
const storage = config.NODE_ENV === 'test' ? createMemoryStorage().storage : createS3Storage(config)
const app = buildApp(config, { storage })
const jobs: Job[] = []

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'Shutting down API')
  await Promise.all(jobs.map((job) => job.stop()))
  await app.close()
  process.exit(0)
}

process.once('SIGINT', () => void shutdown('SIGINT'))
process.once('SIGTERM', () => void shutdown('SIGTERM'))

try {
  await app.listen({ host: config.API_HOST, port: config.API_PORT })
  // Tác vụ nền (docs/06 §5 mục 15). Test không chạy server.ts mà gọi thẳng hàm xử lý.
  if (config.NODE_ENV !== 'test') {
    const mailer = createMailer(config)
    jobs.push(startJob('email', 10_000, () => processEmailQueue(mailer, app.log), app.log))
    jobs.push(startJob('round-close', 60_000, () => closeExpiredRecruitmentRounds(), app.log))
    // Chuyển sự kiện PUBLISHED đã qua endAt sang ENDED (E2).
    jobs.push(startJob('event-end', 60_000, () => endPastEvents(app.log), app.log))
    // Nhắc thí sinh giờ có mặt, phòng thi trước một ngày.
    jobs.push(startJob('contest-reminder', 60 * 60_000, () => remindContestants(), app.log))
    // Tới ngày bàn giao thì đổi vai của các bạn đã bấm Đã nhận. Vai trò quá hạn → EXPIRED và cảnh báo 30/7 ngày (O6).
    jobs.push(startJob('role-expiry', 60 * 60_000, () => settleHandovers().finally(() => runRoleExpiry()), app.log))
    // Tạm nghỉ, ra trường hẹn trước đã tới ngày; và liên hệ của người rời CLB đã quá hạn giữ.
    jobs.push(
      startJob(
        'member-status',
        60 * 60_000,
        async () => {
          await applyDueStatusChanges({ enforcePrivilegedMinimum: config.ENFORCE_PRIVILEGED_MINIMUM }, app.log)
          await clearExpiredContacts()
        },
        app.log,
      ),
    )
    jobs.push(startJob('export-cleanup', 60 * 60_000, () => cleanupExpiredExports({ storage }), app.log))
    // Ẩn danh đơn quá 12 tháng, xóa tên đã nhắc; lượt đầu tiên sau 0 giờ mỗi ngày (RP-20).
    jobs.push(startJob('retention', 60 * 60_000, () => runDailyRetention(), app.log))
    // Đếm bản ghi hết hạn lưu giữ, mỗi ngày một dòng nhật ký (B7). Tự bỏ qua nếu hôm nay đã chạy.
    jobs.push(startJob('retention-dry-run', 60 * 60_000, () => runDailyRetentionDryRun(), app.log))
    // Quét lại tệp PENDING do lúc upload clamd không phản hồi (D2).
    if (config.FILE_SCAN_MODE === 'clamav') {
      const files = { storage, scanner: createScanner(config), mediaUrl: config.MEDIA_URL }
      jobs.push(startJob('file-scan', 60_000, () => rescanPendingFiles(files, app.log), app.log))
    }
  }
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
