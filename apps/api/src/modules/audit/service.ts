import type { FastifyRequest } from 'fastify'
import { db } from '../../db/client.js'
import {
  AuditActorType,
  AuditCategory,
  AuditResult,
  type Role,
  type Prisma,
  type PrismaClient,
} from '../../db/generated/client.js'

export { AuditActorType, AuditCategory, AuditResult }

/**
 * Danh sách tên action chuẩn hóa theo nhóm ở Vai trò & quyền (docs/02 §11).
 */
export const AUDIT_ACTIONS = {
  // Tài khoản
  ACCOUNT_CREATE: 'account.create',
  ACCOUNT_INVITE: 'account.invite',
  ACCOUNT_LOCK: 'account.lock',
  ACCOUNT_UNLOCK: 'account.unlock',
  ACCOUNT_RESET_PASSWORD: 'account.reset_password',
  ACCOUNT_DEACTIVATE: 'account.deactivate',
  ACCOUNT_REVOKE_SESSION: 'account.revoke_session',
  // Xác thực (A4): thành viên tự kích hoạt (đổi mật khẩu tạm) và tự đổi mật khẩu; metadata ghi số phiên bị thu hồi
  AUTH_ACTIVATE: 'auth.activate',
  AUTH_PASSWORD_CHANGE: 'auth.password_change',
  AUTH_PASSWORD_LINK: 'auth.password_link',
  AUTH_PASSWORD_LINK_USE: 'auth.password_link_use',
  // Phân quyền
  ROLE_GRANT: 'role.grant',
  ROLE_REVOKE: 'role.revoke',
  ROLE_UPDATE_SCOPE: 'role.update_scope',
  ROLE_EXTEND: 'role.extend', // đổi ngày hết hạn của một vai
  ROLE_EXPIRE: 'role.expire', // O6: tác vụ role-expiry chuyển ACTIVE quá hạn sang EXPIRED
  // Tuyển thành viên
  RECRUITMENT_CREATE_ROUND: 'recruitment.create_round',
  RECRUITMENT_UPDATE_ROUND: 'recruitment.update_round',
  RECRUITMENT_OPEN_ROUND: 'recruitment.open_round',
  RECRUITMENT_CLOSE_ROUND: 'recruitment.close_round',
  RECRUITMENT_REOPEN_ROUND: 'recruitment.reopen_round',
  RECRUITMENT_PUBLISH_QUESTIONS: 'recruitment.publish_questions',
  RECRUITMENT_ARCHIVE_ROUND: 'recruitment.archive_round',
  RECRUITMENT_AUTO_CLOSE: 'recruitment.auto_close',
  APPLICATION_STATUS_CHANGE: 'application.status_change',
  APPLICATION_REVIEW: 'application.review',
  RECRUITMENT_FINALIZE: 'recruitment.finalize',
  APPLICATION_CORRECT_RESULT: 'application.correct_result',
  APPLICATION_OFFER_REPLY: 'application.offer_reply',
  APPLICATION_CONVERT_USER: 'application.convert_user',
  RECRUITMENT_EXPORT: 'recruitment.export',
  APPLICATION_WITHDRAW: 'application.withdraw',
  APPLICATION_IMPORT: 'application.import',
  APPLICATION_IMPORT_CLEANUP: 'application.import_cleanup', // đã xóa biểu mẫu và tệp ở ngoài
  RECRUITMENT_INVITE: 'recruitment.invite',
  RECRUITMENT_INVITE_CANCEL: 'recruitment.invite_cancel',
  APPLICATION_REPLY: 'application.reply', // Bạn được nhận trả lời lời mời
  INTERVIEW_SCHEDULE: 'interview.schedule',
  INTERVIEW_ASSESS: 'interview.assess',
  // Thành viên
  MEMBER_IMPORT: 'member.import',
  MAILING_SEND: 'mailing.send',
  MEMBER_EXPORT: 'member.export',
  EXPORT_EXPIRE: 'export.expire',
  EXPORT_DOWNLOAD: 'export.download',
  MEMBER_CHANGE_DEPARTMENT: 'member.change_department',
  MEMBER_CHANGE_ROLE: 'member.change_role',
  MEMBER_CHANGE_STATUS: 'member.change_status',
  MEMBER_UPDATE_MANAGED: 'member.update_managed_data',
  MEMBER_NOTE_ADD: 'member.note_add', // Ghi chú của Ban Chủ nhiệm; không chép chữ vào nhật ký
  FOLLOW_UP_UPDATE: 'follow_up.update', // Đánh dấu hỏi thăm, đã nhắn, ghi kết quả
  ACHIEVEMENT_APPROVE: 'achievement.approve', // Xác nhận hoặc trả lại giải thành viên tự thêm
  ACHIEVEMENT_RETURN: 'achievement.return',
  // Người quanh CLB: cựu thành viên, khách quen, đối tác
  CONTACT_CREATE: 'contact.create',
  CONTACT_UPDATE: 'contact.update',
  CONTACT_INVITE: 'contact.invite',
  CONTACT_STOP: 'contact.stop', // bật hoặc gỡ "Không liên hệ"
  CONTACT_MERGE: 'contact.merge',
  CONTACT_SPLIT: 'contact.split',
  CONTACT_NOT_SAME: 'contact.not_same',
  // Sự kiện
  EVENT_PUBLISH: 'event.publish',
  EVENT_UNPUBLISH: 'event.unpublish', // E4: hạ sự kiện khỏi PUBLIC qua PATCH (gửi email báo hủy cho người còn đăng ký)
  EVENT_END: 'event.end', // Tác vụ nền event-end (E2) chuyển PUBLISHED quá endAt sang ENDED
  EVENT_CANCEL: 'event.cancel',
  EVENT_ARCHIVE: 'event.archive', // E4: lưu trữ sự kiện từ CANCELLED/ENDED (docs/01 §9.2)
  EVENT_UPDATE: 'event.update', // Sửa nội dung buổi mà không đổi giờ, chỗ đã báo
  EVENT_RESCHEDULE: 'event.reschedule',
  EVENT_POSTPONE: 'event.postpone',
  EVENT_RESTORE: 'event.restore', // Lấy lại buổi đã hủy trong 30 ngày
  EVENT_BUDGET: 'event.budget', // Dự trù chi, mốc để so khi quyết toán
  EVENT_PAPER: 'event.paper', // Giấy tờ với trường: nộp, được duyệt, bị trả lại
  EVENT_EXPORT: 'event.export',
  EVENT_CHECKIN: 'event.checkin',
  EVENT_EDIT_CHECKIN: 'event.edit_checkin',
  CONTEST_ACCOUNT: 'contest.account', // Điền tài khoản máy chấm cho thí sinh
  CONTEST_SCORE: 'contest.score',
  CONTEST_PRIZE: 'contest.prize', // Thêm, sửa giải, chọn người đạt giải, đổi xét giải
  CONTEST_PUBLISH: 'contest.publish',
  CONTEST_CERTIFICATE: 'contest.certificate',
  CERTIFICATE_ISSUE: 'certificate.issue', // Giấy thời gian và vai trò, người giữ tự lấy
  // Nội dung & dự án
  POST_PUBLISH: 'post.publish',
  POST_UPDATE: 'post.update',
  POST_UNPUBLISH: 'post.unpublish',
  POST_ARCHIVE: 'post.archive',
  POST_RESTORE: 'post.restore',
  POST_SUBMIT: 'post.submit',
  POST_RETURN: 'post.return',
  POST_PIN: 'post.pin',
  POST_UNPIN: 'post.unpin',
  PROJECT_PUBLISH: 'project.publish',
  PROJECT_UNPUBLISH: 'project.unpublish',
  PROJECT_ARCHIVE: 'project.archive',
  PROJECT_REORDER: 'project.reorder',
  PROJECT_UPDATE_MEMBERS: 'project.update_members', // Thêm người, đổi phần việc, ghi đã rời nhóm
  PROJECT_UPDATE_OPERATIONS: 'project.update_operations', // Kho mã, nơi chạy, người giữ máy chủ
  // Bảng tin
  FEED_POST_CREATE: 'feed_post.create',
  FEED_POST_UPDATE: 'feed_post.update',
  FEED_POST_HIDE: 'feed_post.hide',
  FEED_POST_RESTORE: 'feed_post.restore',
  FEED_POST_ARCHIVE: 'feed_post.archive',
  FEED_POST_PIN: 'feed_post.pin',
  FEED_POST_UNPIN: 'feed_post.unpin',
  FEED_COMMENT_HIDE: 'feed_comment.hide',
  FEED_COMMENT_RESTORE: 'feed_comment.restore',
  // Việc của ban
  DEPARTMENT_TASK_CREATE: 'department_task.create',
  DEPARTMENT_TASK_DONE: 'department_task.done',
  DEPARTMENT_TASK_ARCHIVE: 'department_task.archive',
  // Năm học và kế hoạch năm
  YEAR_UPDATE: 'year.update',
  YEAR_LOCK: 'year.lock',
  YEAR_REOPEN: 'year.reopen',
  YEAR_EXPORT: 'year.export',
  YEAR_IMPORT: 'year.import',
  YEAR_ROLLOVER: 'year.rollover',
  HANDOVER_SCHEDULE: 'handover.schedule',
  HANDOVER_UPDATE: 'handover.update',
  HANDOVER_ACCEPT: 'handover.accept',
  SHARED_ASSET_CREATE: 'shared_asset.create',
  SHARED_ASSET_UPDATE: 'shared_asset.update',
  SHARED_ASSET_ARCHIVE: 'shared_asset.archive',
  // Sổ thu chi
  LEDGER_CREATE: 'ledger.create',
  LEDGER_UPDATE: 'ledger.update',
  LEDGER_ARCHIVE: 'ledger.archive',
  LEDGER_RESTORE: 'ledger.restore',
  LEDGER_EXPORT: 'ledger.export',
  // Tài liệu
  DOCUMENT_UPLOAD: 'document.upload',
  DOCUMENT_REPLACE: 'document.replace',
  DOCUMENT_UPDATE_PERMISSION: 'document.update_permission',
  DOCUMENT_ARCHIVE: 'document.archive',
  DOCUMENT_DELETE: 'document.delete',
  // Tệp (D2)
  FILE_MALWARE_DETECTED: 'file.malware_detected',
  // Tổ chức
  ORG_UPDATE_INFO: 'org.update_info',
  ORG_UPDATE_DEPARTMENTS: 'org.update_departments',
  ORG_UPDATE_FEATURED: 'org.update_featured',
  // Website
  WEBSITE_PUBLISH: 'website.publish',
  WEBSITE_RESTORE: 'website.restore', // Dùng lại một bản trước
  // Gương mặt trên web
  FACE_UPDATE: 'face.update',
  FACE_REORDER: 'face.reorder',
  FACE_INVITE: 'face.invite',
  FACE_ADD: 'face.add',
  CONSENT_RECORD: 'consent.record', // Ghi hộ cựu thành viên không có tài khoản (MEM-12)
  CONSENT_WITHDRAW: 'consent.withdraw',
  // Email
  EMAIL_RESEND: 'email.resend',
  EMAIL_UPDATE_CONFIG: 'email.update_config',
  EMAIL_UPDATE_STATUS: 'email.update_status',
  // Dữ liệu cá nhân
  DATA_REQUEST_CREATE: 'data_request.create',
  DATA_REQUEST_PROCESS: 'data_request.process',
  DATA_REQUEST_EXPORT: 'data_request.export',
  DATA_REQUEST_UPDATE: 'data_request.update',
  DATA_REQUEST_ANONYMIZE: 'data_request.anonymize',
  DATA_REQUEST_DELETE: 'data_request.delete',
  DATA_SELF_EXPORT: 'data.self_export', // Chính chủ tự tải dữ liệu của mình
  MEMBER_CARD_ROTATE: 'member.card_rotate',
  RETENTION_RUN: 'retention.run',
  RETENTION_DRY_RUN: 'retention.dry_run',
  // Hệ thống & xác thực
  SYSTEM_CONFIG_CHANGE: 'system.config_change',
  SYSTEM_DEPLOY: 'system.deploy',
  SYSTEM_MIGRATION: 'system.migration',
  SYSTEM_BACKUP: 'system.backup',
  SYSTEM_RESTORE: 'system.restore',
  SYSTEM_ROLLBACK: 'system.rollback',
  SYSTEM_INCIDENT_ACCESS: 'system.incident_access',
  AUTH_LOGIN: 'auth.login',
  AUTH_LOGOUT: 'auth.logout',
  AUTH_DENIED: 'auth.denied',
  AUTH_TWO_FACTOR_SETUP: 'auth.two_factor_setup',
  AUTH_TWO_FACTOR_VERIFY: 'auth.two_factor_verify',
  AUTH_TWO_FACTOR_RESET: 'auth.two_factor_reset',
} as const

export type AuditActionName = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS]

const SENSITIVE_KEY_PATTERNS = [
  'password',
  'token',
  'secret',
  'totp',
  'recovery',
  'code',
  'answer',
  'cautraloi',
  'cau_tra_loi',
  'content',
  'noidung',
  'noi_dung',
  'body',
]

/**
 * Xóa hẳn khóa nhạy cảm khỏi metadata/details (đệ quy). Không dùng ***MASKED*** (SEC-09).
 */
export function cleanSensitiveData<T = Record<string, any>>(data?: T | null): T | undefined {
  if (data === undefined || data === null) return undefined
  if (typeof data !== 'object') return data

  if (Array.isArray(data)) {
    return data.map((item) => cleanSensitiveData(item)) as unknown as T
  }

  // Date là object nhưng không có khóa riêng: giữ dạng chuỗi ISO thay vì thành {}.
  if (data instanceof Date) return data.toISOString() as unknown as T

  const cleaned: Record<string, any> = {}
  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    const keyLower = key.toLowerCase()
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => keyLower.includes(pattern))
    if (!isSensitive) {
      if (typeof value === 'object' && value !== null) {
        cleaned[key] = cleanSensitiveData(value)
      } else {
        cleaned[key] = value
      }
    }
  }

  return cleaned as T
}

export type ServiceIdentity = {
  service: string
}

/** Request của người dùng (để lấy người thực hiện, IP, trình duyệt) hoặc định danh tác vụ nền. Luôn phải có một trong hai. */
export type AuditRequestLike = Pick<FastifyRequest, 'user' | 'ip' | 'headers'> | ServiceIdentity

export type AuditParams = {
  action: AuditActionName
  targetType: string
  targetId?: string | null
  category: AuditCategory
  result: AuditResult
  reason?: string | null
  incidentId?: string | null
  metadata?: Record<string, any> | null
}

function resolveUserRole(roles?: { role: Role }[]): Role | null {
  if (!roles || roles.length === 0) return null
  if (roles.some((r) => r.role === 'BOARD')) return 'BOARD'
  if (roles.some((r) => r.role === 'TECH_ADMIN')) return 'TECH_ADMIN'
  if (roles.some((r) => r.role === 'DEPARTMENT_MANAGER')) return 'DEPARTMENT_MANAGER'
  if (roles.some((r) => r.role === 'MEMBER')) return 'MEMBER'
  return roles[0]?.role ?? null
}

/**
 * Ghi nhật ký thao tác dùng chung (B1).
 * - Thành công: truyền `tx` để ghi chung transaction nghiệp vụ.
 * - Thất bại/bị từ chối: luôn ghi ngoài transaction (dùng `db`) để không bị rollback mất dấu vết.
 * - Tác vụ nền: truyền `{ service: '<tên>' }` thay cho `request`.
 *
 * Thành công, ghi cùng transaction:
 *   await db.$transaction(async (tx) => {
 *     await tx.post.update({ where: { id }, data: { status: 'PUBLISHED' } })
 *     await audit(request, { action: AUDIT_ACTIONS.POST_PUBLISH, targetType: 'POST', targetId: id,
 *                            category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS }, tx)
 *   })
 * Thất bại, ghi ngoài transaction rồi ném lỗi:
 *   await audit(request, { action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGE, targetType: 'APPLICATION', targetId: id,
 *                          category: AuditCategory.BUSINESS, result: AuditResult.FAILURE, reason: 'Sai bước chuyển' })
 *   throw conflict()
 * Tác vụ nền: audit({ service: 'role-expiry' }, { ... }, tx)
 */
export async function audit(
  request: AuditRequestLike,
  params: AuditParams,
  tx?: Prisma.TransactionClient | PrismaClient,
) {
  // Ghi trong transaction nếu thành công và có tx; thất bại thì luôn ghi qua db chính
  const client = params.result === AuditResult.SUCCESS && tx ? tx : db
  return await client.auditLog.create({ data: auditRow(request, params) })
}

/** Nhiều dòng thành công của một thao tác hàng loạt, ghi bằng một câu lệnh. */
export async function auditMany(request: AuditRequestLike, rows: (AuditParams & { result: 'SUCCESS' })[], tx: Prisma.TransactionClient) {
  if (rows.length > 0) await tx.auditLog.createMany({ data: rows.map((row) => auditRow(request, row)) })
}

function auditRow(request: AuditRequestLike, params: AuditParams) {
  const isService = 'service' in request

  let actorType: AuditActorType = AuditActorType.USER
  let actorId: string | null = null
  let serviceName: string | null = null
  let actorRole: Role | null = null
  let ipAddress: string | null = null
  let userAgent: string | null = null

  if (isService) {
    actorType = AuditActorType.SERVICE
    serviceName = (request as ServiceIdentity).service
  } else {
    // ip lấy từ Fastify (tôn trọng cấu hình trustProxy), không đọc thẳng x-forwarded-for vì client tự đặt được.
    actorId = request.user?.id ?? null
    actorRole = request.user?.tester ? 'TESTER' : resolveUserRole(request.user?.roles)
    ipAddress = request.ip ?? null
    userAgent = request.headers['user-agent']?.slice(0, 500) ?? null
  }

  const cleanedMetadata = cleanSensitiveData(params.metadata ?? null)

  return {
    actorType,
    actorId,
    serviceName,
    actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId ?? null,
    category: params.category,
    result: params.result,
    reason: params.reason ?? null,
    incidentId: params.incidentId ?? null,
    metadata: (cleanedMetadata as Prisma.InputJsonValue) ?? undefined,
    ipAddress,
    userAgent,
  } satisfies Prisma.AuditLogCreateManyInput
}
