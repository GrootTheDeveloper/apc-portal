import { readFile, statfs } from 'node:fs/promises'

import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import type { AppConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { jobRuns } from '../../lib/jobs.js'
import { vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { type AuthUser, hasRole } from '../auth/rbac.js'
import { SESSION_IDLE_MS, SESSION_MAX_MS } from '../auth/session.js'
import { verifyMailServer } from '../email/service.js'
import { pingClamd } from '../files/scan.js'
import type { FileStorage } from '../files/storage.js'

// Tình trạng hệ thống: mỗi mục đo từ nguồn thật, chỉ trả được hay không và con số; không trả địa chỉ, khóa hay câu lỗi.

const CHECK_TIMEOUT_MS = 4000
const DAY_MS = 86_400_000

async function probe(run: () => Promise<unknown>) {
  let timer: NodeJS.Timeout | undefined
  try {
    await Promise.race([
      run(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('quá giờ')), CHECK_TIMEOUT_MS)
      }),
    ])
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function database() {
  let sizeBytes: number | null = null
  const ok = await probe(async () => {
    const [row] = await db.$queryRaw<{ size: number }[]>`SELECT pg_database_size(current_database())::float8 AS size`
    sizeBytes = row?.size ?? null
  })
  return { ok, sizeBytes }
}

/** Ghi rồi xóa một tệp nhỏ: kho đầy hay mất quyền ghi cũng lộ ra. */
const storageCheck = (storage: FileStorage) =>
  probe(async () => {
    await storage.put('health/ping', Buffer.from('ok'), 'text/plain')
    await storage.delete('health/ping')
  })

async function disk() {
  try {
    const stats = await statfs(process.cwd())
    const totalBytes = stats.bsize * stats.blocks
    return { totalBytes, usedBytes: totalBytes - stats.bsize * stats.bavail }
  } catch {
    return null
  }
}

async function email(config: AppConfig, now: Date) {
  const configured = config.SMTP_FROM !== ''
  const day = { gt: new Date(now.getTime() - DAY_MS) }
  const [reachable, sent, failed, stuck] = await Promise.all([
    configured && probe(() => verifyMailServer(config, CHECK_TIMEOUT_MS)),
    db.notificationDelivery.count({ where: { status: 'SENT', updatedAt: day } }),
    db.notificationDelivery.count({ where: { status: 'FAILED', updatedAt: day } }),
    db.notificationDelivery.count({ where: { status: { in: ['PENDING', 'RETRY', 'SENDING'] }, nextAttemptAt: { lt: new Date(now.getTime() - 15 * 60_000) } } }),
  ])
  return { configured, reachable, from: /<([^>]+)>/.exec(config.SMTP_FROM)?.[1] ?? config.SMTP_FROM, sent, failed, stuck }
}

async function scanner(config: AppConfig) {
  const enabled = config.FILE_SCAN_MODE === 'clamav'
  const [ok, pending] = await Promise.all([
    enabled && probe(() => pingClamd(config.CLAMAV_HOST, config.CLAMAV_PORT, CHECK_TIMEOUT_MS)),
    db.storedFile.count({ where: { scanStatus: 'PENDING' } }),
  ])
  return { enabled, ok, pending }
}

async function media(config: AppConfig) {
  const configured = config.MEDIA_URL !== ''
  const ok =
    configured &&
    (await probe(async () => {
      const response = await fetch(new URL('/health', config.MEDIA_URL), { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
      if (!response.ok) throw new Error('dịch vụ ảnh trả lỗi')
    }))
  return { configured, ok }
}

/** Tác vụ sao lưu ghi tên bản đã đọc lại khớp, dạng apc-YYYYMMDDTHHMMSSZ. */
export function backupTime(name: string): Date | null {
  const match = /^apc-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(name.trim())
  if (!match) return null
  const [, year, month, day, hour, minute, second] = match
  const at = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`)
  return Number.isNaN(at.getTime()) ? null : at
}

async function backup(config: AppConfig) {
  if (config.BACKUP_STATUS_FILE === '') return { configured: false, lastAt: null }
  try {
    return { configured: true, lastAt: backupTime(await readFile(config.BACKUP_STATUS_FILE, 'utf8')) }
  } catch {
    return { configured: true, lastAt: null }
  }
}

const drillSchema = z.object({
  date: z.iso.date({ error: 'Bạn chọn ngày đã thử nhé.' }),
  result: z.enum(['success', 'failure'], { error: 'Bạn chọn kết quả nhé.' }),
  note: z.string().trim().max(500).optional(),
})

async function lastRestoreDrill() {
  const row = await db.auditLog.findFirst({
    where: { action: AUDIT_ACTIONS.SYSTEM_RESTORE, targetType: 'RESTORE_DRILL' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { metadata: true },
  })
  const parsed = drillSchema.safeParse(row?.metadata)
  return parsed.success ? { date: parsed.data.date, result: parsed.data.result } : null
}

export async function recordRestoreDrill(request: FastifyRequest, input: unknown, now = new Date()) {
  const body = drillSchema.parse(input ?? {})
  if (body.date > vnDay(now)) throw fieldError('date', 'Ngày này chưa tới, bạn chọn lại ngày đã thử nhé.')
  await audit(request, {
    action: AUDIT_ACTIONS.SYSTEM_RESTORE,
    targetType: 'RESTORE_DRILL',
    category: AuditCategory.OPERATIONS,
    result: AuditResult.SUCCESS,
    metadata: body,
  })
}

async function onlineUsers(now: Date) {
  const rows = await db.session.groupBy({
    by: ['userId'],
    where: { revokedAt: null, lastActiveAt: { gt: new Date(now.getTime() - SESSION_IDLE_MS) }, createdAt: { gt: new Date(now.getTime() - SESSION_MAX_MS) } },
  })
  return rows.length
}

export async function systemStatus(config: AppConfig, storage: FileStorage, user: AuthUser, now = new Date()) {
  const [databaseState, storageOk, diskState, emailState, scannerState, mediaState, backupState, restoreDrill, online] = await Promise.all([
    database(),
    storageCheck(storage),
    disk(),
    email(config, now),
    scanner(config),
    media(config),
    backup(config),
    lastRestoreDrill(),
    onlineUsers(now),
  ])
  return {
    measuredAt: now,
    server: {
      uptimeSeconds: Math.floor(process.uptime()),
      // Phiên bản chi tiết chỉ người giữ quyền kỹ thuật cần.
      ...(hasRole(user, 'TECH_ADMIN') && config.IMAGE_TAG ? { version: config.IMAGE_TAG.slice(0, 12) } : {}),
    },
    database: databaseState,
    storage: { ok: storageOk },
    disk: diskState,
    email: emailState,
    scanner: scannerState,
    media: mediaState,
    backup: backupState,
    restoreDrill,
    jobs: jobRuns(),
    onlineUsers: online,
  }
}
