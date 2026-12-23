import { describe, expect, it } from 'vitest'

import { jobRows, nextMonth, problemCount, systemCards, type SystemStatus, uptime } from './status'

const now = new Date('2026-12-22T03:00:00.000Z')
const fine: SystemStatus = {
  measuredAt: now.toISOString(),
  server: { uptimeSeconds: 3 * 86_400 },
  database: { ok: true, sizeBytes: 12 * 1024 ** 2 },
  storage: { ok: true },
  disk: { totalBytes: 100 * 1024 ** 3, usedBytes: 38 * 1024 ** 3 },
  email: { configured: true, reachable: true, from: 'clb@example.com', sent: 3, failed: 0, stuck: 0 },
  scanner: { enabled: true, ok: true, pending: 0 },
  media: { configured: true, ok: true },
  backup: { configured: true, lastAt: '2026-12-21T19:00:00.000Z' },
  restoreDrill: { date: '2026-12-02', result: 'success' },
  jobs: [{ name: 'email', everyMs: 10_000, startedAt: '2026-12-20T00:00:00.000Z', lastRunAt: '2026-12-22T02:59:50.000Z', ok: true }],
  onlineUsers: 4,
}
const byKey = (status: SystemStatus) => Object.fromEntries(systemCards(status, now).map((card) => [card.key, card]))

describe('các ô của trang Hệ thống', () => {
  it('mọi thứ ổn thì không có việc gì phải làm', () => {
    expect(problemCount(systemCards(fine, now), jobRows(fine, now))).toBe(0)
    expect(byKey(fine).disk).toMatchObject({ value: '38 trên 100 GB', percent: 38, level: 'ok' })
    expect(byKey(fine).backup).toMatchObject({ value: 'Hôm nay 02:00', level: 'ok' })
    expect(byKey(fine).drill).toMatchObject({ value: '02/12, thành công', note: 'Mỗi tháng một lần, lần tới 02/01' })
  })

  it('ô hỏng nào cũng nói phải làm gì', () => {
    const broken: SystemStatus = {
      ...fine,
      storage: { ok: false },
      disk: { totalBytes: 100 * 1024 ** 3, usedBytes: 83 * 1024 ** 3 },
      email: { ...fine.email, reachable: false },
      scanner: { enabled: true, ok: false, pending: 2 },
      media: { configured: true, ok: false },
      backup: { configured: true, lastAt: '2026-12-20T19:00:00.000Z' },
      restoreDrill: { date: '2026-12-02', result: 'failure' },
    }
    const bad = systemCards(broken, now).filter((card) => card.level === 'bad')
    expect(bad.map((card) => card.key).sort()).toEqual(['backup', 'disk', 'drill', 'email', 'media', 'scanner', 'storage'])
    expect(bad.every((card) => card.todo)).toBe(true)
  })

  it('phần chưa nối thì nói chưa nối, không báo là ổn', () => {
    const cards = byKey({ ...fine, backup: { configured: false, lastAt: null }, restoreDrill: null, scanner: { enabled: false, ok: false, pending: 0 }, media: { configured: false, ok: false } })
    expect([cards.backup!.level, cards.drill!.level, cards.scanner!.level, cards.media!.level]).toEqual(['warn', 'warn', 'warn', 'off'])
  })

  it('việc tự chạy lỗi hoặc đứng lâu thì tính là hỏng', () => {
    const stale = { ...fine, jobs: [{ ...fine.jobs[0]!, lastRunAt: '2026-12-22T02:00:00.000Z' }, { ...fine.jobs[0]!, name: 'round-close', ok: false }] }
    expect(jobRows(stale, now).map((job) => job.state)).toEqual(['bad', 'bad'])
  })

  it('tác vụ nền nào cũng có tên cho người đọc', () => {
    const names = ['email', 'round-close', 'event-end', 'contest-reminder', 'role-expiry', 'member-status', 'export-cleanup', 'retention', 'retention-dry-run', 'file-scan']
    const rows = jobRows({ ...fine, jobs: names.map((name) => ({ ...fine.jobs[0]!, name })) }, now)
    expect(rows.filter((job) => job.label === job.name)).toEqual([])
  })

  it('ngày thử lần tới không tràn sang tháng sau nữa', () => {
    expect(nextMonth('2026-01-31')).toBe('2026-02-28')
    expect(nextMonth('2026-12-02')).toBe('2027-01-02')
    expect(uptime(90)).toBe('Mới khởi động lại 1 phút trước')
  })
})
