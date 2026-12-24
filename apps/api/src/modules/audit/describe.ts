import { db } from '../../db/client.js'
import { formatVnDay, formatVnTime } from '../../lib/vnTime.js'
import { SITE_PAGES } from '../website/pages.js'
import { AUDIT_ACTIONS, type AuditActionName } from './service.js'

// Đổi một dòng nhật ký thành câu đọc được: "<ai> <việc> <đối tượng>", kèm Trước/Sau nếu có.

/**
 * Câu sau tên người làm. `{name}` là tên đối tượng; phần sau dấu `|` thế vào khi không biết tên (đã xóa, không được xem).
 * Kiểu `Record` bắt khai đủ mọi action.
 */
const PHRASES: Record<AuditActionName, string> = {
  'account.create': 'đã tạo tài khoản cho {name}|một bạn',
  'account.invite': 'đã gửi thư mời vào Portal cho {name}|một bạn',
  'account.lock': 'đã khóa tài khoản của {name}|một bạn',
  'account.unlock': 'đã mở khóa tài khoản của {name}|một bạn',
  'account.reset_password': 'đã cấp lại mật khẩu cho {name}|một bạn',
  'account.deactivate': 'đã ngừng tài khoản của {name}|một bạn',
  'account.revoke_session': 'đã đăng xuất mọi máy của {name}|một bạn',
  'auth.activate': 'đã kích hoạt tài khoản',
  'auth.password_change': 'đã đổi mật khẩu',
  'auth.password_link': 'đã xin link đặt lại mật khẩu cho {name}|một bạn',
  'auth.password_link_use': 'đã đặt lại mật khẩu của {name}|một bạn| bằng link gửi qua email',
  'role.grant': 'đã giao vai cho {name}|một bạn',
  'role.revoke': 'đã gỡ vai của {name}|một bạn',
  'role.update_scope': 'đã đổi ban phụ trách của {name}|một bạn',
  'role.extend': 'đã đổi hạn vai của {name}|một bạn',
  'role.expire': 'đã tắt vai hết hạn của {name}|một bạn',
  'recruitment.create_round': 'đã tạo đợt tuyển {name}|mới',
  'recruitment.update_round': 'đã sửa đợt tuyển {name}|',
  'recruitment.open_round': 'đã mở đợt tuyển {name}|',
  'recruitment.close_round': 'đã đóng nhận đơn {name}|',
  'recruitment.reopen_round': 'đã mở lại đợt tuyển {name}|',
  'recruitment.publish_questions': 'đã đăng câu hỏi của đợt {name}|tuyển',
  'recruitment.archive_round': 'đã cất đợt tuyển {name}|',
  'recruitment.auto_close': 'đã tự đóng đợt {name}|tuyển hết hạn',
  'application.status_change': 'đã đổi bước đơn của {name}|một bạn',
  'application.review': 'đã ghi chú vào đơn của {name}|một bạn',
  'recruitment.finalize': 'đã chốt kết quả đơn của {name}|một bạn',
  'application.convert_user': 'đã nhận {name}|một bạn| vào CLB',
  'recruitment.export': 'đã tải danh sách đơn',
  'application.withdraw': 'đã rút đơn của {name}|một bạn',
  'application.correct_result': 'đã sửa kết quả đã báo của {name}|một bạn',
  'application.offer_reply': 'đã ghi hộ trả lời lời mời của {name}|một bạn',
  'application.import': 'đã nhập đơn từ tệp vào đợt {name}|tuyển',
  'application.import_cleanup': 'đã xóa biểu mẫu và tệp ở ngoài của đợt {name}|tuyển',
  'recruitment.invite': 'đã mời {name}|một bạn| vào phỏng vấn',
  'recruitment.invite_cancel': 'đã bỏ lời mời phỏng vấn của {name}|một bạn',
  'interview.schedule': 'đã cập nhật lịch phỏng vấn của {name}|một bạn',
  'interview.assess': 'đã ghi phiếu phỏng vấn của {name}|một bạn',
  'application.reply': 'đã ghi trả lời lời mời của {name}|một bạn',
  'member.import': 'đã thêm thành viên từ tệp',
  'mailing.send': 'đã gửi thư cho nhiều người',
  'member.export': 'đã tải danh sách thành viên',
  'export.expire': 'đã xóa một tệp tải về quá hạn',
  'export.download': 'đã tải một tệp dữ liệu',
  'member.change_department': 'đã đổi ban của {name}|một bạn',
  'member.change_role': 'đã đổi vai thành viên của {name}|một bạn',
  'member.change_status': 'đã đổi trạng thái của {name}|một bạn',
  'member.update_managed_data': 'đã sửa hồ sơ của {name}|một bạn',
  'member.note_add': 'đã ghi chú về {name}|một bạn',
  'follow_up.update': 'đã ghi lượt hỏi thăm {name}|một bạn',
  'achievement.approve': 'đã xác nhận thành tích {name}|của một bạn',
  'achievement.return': 'đã trả lại thành tích {name}|của một bạn',
  'contact.create': 'đã thêm liên hệ {name}|mới',
  'contact.update': 'đã sửa liên hệ của {name}|một người',
  'contact.invite': 'đã mời {name}|một người| nộp đơn',
  'contact.stop': 'đã ghi {name}|một người| là Không liên hệ',
  'contact.merge': 'đã gộp một hồ sơ trùng vào {name}|liên hệ khác',
  'contact.split': 'đã tách lại hồ sơ đã gộp vào {name}|liên hệ khác',
  'contact.not_same': 'đã ghi {name}|một người| và một hồ sơ gần giống là hai người',
  'event.publish': 'đã đăng buổi {name}|',
  'event.unpublish': 'đã thu buổi {name}|| khỏi web',
  'event.end': 'đã khép các buổi vừa qua giờ',
  'event.cancel': 'đã hủy buổi {name}|',
  'event.archive': 'đã cất buổi {name}|',
  'event.update': 'đã sửa buổi {name}|',
  'event.reschedule': 'đã đổi giờ hoặc chỗ của {name}|một buổi',
  'event.postpone': 'đã hoãn buổi {name}|',
  'event.restore': 'đã lấy lại buổi {name}|',
  'event.budget': 'đã sửa dự trù chi của {name}|một buổi',
  'event.paper': 'đã cập nhật giấy tờ của {name}|một buổi',
  'event.export': 'đã tải danh sách của {name}|một buổi',
  'event.checkin': 'đã điểm danh ở {name}|một buổi',
  'event.edit_checkin': 'đã sửa điểm danh của {name}|một bạn',
  'contest.account': 'đã điền tài khoản thi của {name}|một cuộc thi',
  'contest.score': 'đã nhập điểm của {name}|một cuộc thi',
  'contest.prize': 'đã sửa giải của {name}|một cuộc thi',
  'contest.publish': 'đã báo kết quả của {name}|một cuộc thi',
  'contest.certificate': 'đã cấp giấy của {name}|một cuộc thi',
  'certificate.issue': 'đã lấy giấy xác nhận thời gian và vai trò',
  'post.publish': 'đã đăng bài {name}|',
  'post.update': 'đã sửa bài {name}|',
  'post.unpublish': 'đã gỡ bài {name}|',
  'post.archive': 'đã cất bài {name}|',
  'post.restore': 'đã lấy lại bài {name}|',
  'post.submit': 'đã gửi duyệt bài {name}|',
  'post.return': 'đã trả lại bài {name}|',
  'post.pin': 'đã ghim bài {name}|',
  'post.unpin': 'đã bỏ ghim bài {name}|',
  'project.publish': 'đã đưa dự án {name}|| lên web',
  'project.unpublish': 'đã gỡ dự án {name}|| khỏi web',
  'project.archive': 'đã cất dự án {name}|',
  'project.reorder': 'đã đổi thứ tự dự án trên web',
  'project.update_members': 'đã sửa người làm dự án {name}|',
  'project.update_operations': 'đã sửa kho mã và nơi chạy của dự án {name}|',
  'feed_post.create': 'đã đăng một tin trên Bảng tin',
  'feed_post.update': 'đã sửa một tin trên Bảng tin',
  'feed_post.hide': 'đã ẩn một tin trên Bảng tin',
  'feed_post.restore': 'đã hiện lại một tin trên Bảng tin',
  'feed_post.archive': 'đã cất một tin trên Bảng tin',
  'feed_post.pin': 'đã ghim một tin trên Bảng tin',
  'feed_post.unpin': 'đã bỏ ghim một tin trên Bảng tin',
  'feed_comment.hide': 'đã ẩn một bình luận',
  'feed_comment.restore': 'đã hiện lại một bình luận',
  'department_task.create': 'đã thêm việc {name}|mới',
  'department_task.done': 'đã đánh dấu việc {name}|',
  'department_task.archive': 'đã cất việc {name}|',
  'year.update': 'đã sửa kế hoạch {name}|năm',
  'year.lock': 'đã khép năm {name}|học',
  'year.reopen': 'đã mở lại năm {name}|học',
  'year.export': 'đã tải số liệu của một năm',
  'year.import': 'đã nhập số liệu năm {name}|cũ',
  'year.rollover': 'đã sang năm mới và khóa năm {name}|cũ',
  'handover.schedule': 'đã lên lịch bàn giao năm {name}|mới',
  'handover.update': 'đã sửa bàn giao năm {name}|mới',
  'handover.accept': 'đã nhận một phần bàn giao',
  'shared_asset.create': 'đã thêm đồ chung {name}|',
  'shared_asset.update': 'đã sửa đồ chung {name}|',
  'shared_asset.archive': 'đã cất đồ chung {name}|',
  'ledger.create': 'đã ghi khoản {name}|mới| vào sổ thu chi',
  'ledger.update': 'đã sửa khoản {name}|| trong sổ thu chi',
  'ledger.archive': 'đã bỏ khoản {name}|| khỏi sổ thu chi',
  'ledger.restore': 'đã đưa khoản {name}|| trở lại sổ thu chi',
  'ledger.export': 'đã tải sổ thu chi',
  'document.upload': 'đã tải lên tài liệu {name}|mới',
  'document.replace': 'đã đưa bản mới của tài liệu {name}|',
  'document.update_permission': 'đã đổi tên hoặc người xem của tài liệu {name}|',
  'document.archive': 'đã cất hoặc lấy lại tài liệu {name}|',
  'document.delete': 'đã xóa hẳn tài liệu {name}|',
  'file.malware_detected': 'đã chặn một tệp có mã độc',
  'org.update_info': 'đã sửa thông tin CLB',
  'org.update_departments': 'đã sửa ban {name}|',
  'org.update_featured': 'đã đổi nội dung nổi bật trên web',
  'website.publish': 'đã đưa bản mới của trang {name}|| lên web',
  'website.restore': 'đã dùng lại bản trước của trang {name}|',
  'face.update': 'đã sửa thẻ Gương mặt',
  'face.reorder': 'đã đổi thứ tự trang Gương mặt',
  'face.invite': 'đã mời một bạn lên trang Gương mặt',
  'face.add': 'đã thêm một thẻ Gương mặt',
  'consent.record': 'đã ghi hộ một câu trả lời đồng ý',
  'consent.withdraw': 'đã ghi hộ việc rút đồng ý',
  'email.resend': 'đã gửi lại một thư',
  'email.update_config': 'đã sửa một lời nhắn mẫu',
  'email.update_status': 'đã đổi trạng thái một thư',
  'data_request.create': 'đã tạo một yêu cầu dữ liệu',
  'data_request.process': 'đã xử lý một yêu cầu dữ liệu',
  'data_request.export': 'đã xuất dữ liệu cho một yêu cầu',
  'data_request.update': 'đã sửa dữ liệu theo yêu cầu',
  'data_request.anonymize': 'đã ẩn danh dữ liệu theo yêu cầu',
  'data_request.delete': 'đã xóa dữ liệu theo yêu cầu',
  'data.self_export': 'đã tải dữ liệu của chính mình',
  'member.card_rotate': 'đã đổi mã thẻ của mình',
  'retention.run': 'đã dọn dữ liệu quá hạn',
  'retention.dry_run': 'đã đếm dữ liệu quá hạn lưu giữ',
  'system.config_change': 'đã đổi cài đặt của web',
  'system.deploy': 'đã đưa bản mới lên máy chủ',
  'system.migration': 'đã cập nhật cơ sở dữ liệu',
  'system.backup': 'đã sao lưu dữ liệu',
  'system.restore': 'đã ghi một lần thử khôi phục',
  'system.rollback': 'đã quay về bản trước',
  'system.incident_access': 'đã xem dữ liệu theo mã sự cố',
  'auth.login': 'đã đăng nhập',
  'auth.logout': 'đã đăng xuất',
  'auth.denied': 'đã bị chặn vì chưa đủ quyền',
  'auth.two_factor_setup': 'đã bật bảo mật 2 bước',
  'auth.two_factor_verify': 'đã nhập mã 2 bước',
  'auth.two_factor_reset': 'đã đặt lại bảo mật 2 bước',
}

export const AREAS = ['members', 'events', 'accounts', 'recruitment', 'website', 'data', 'documents', 'email', 'feed', 'plan', 'system'] as const
export type Area = (typeof AREAS)[number]

const ALL_ACTIONS: AuditActionName[] = Object.values(AUDIT_ACTIONS)

/** Xem hoặc tải dữ liệu đứng riêng một nhóm, dù tên action thuộc mảng khác. */
const DATA_ACTIONS: readonly AuditActionName[] = [
  'member.export', 'recruitment.export', 'event.export', 'year.export', 'ledger.export', 'export.download', 'export.expire',
  'data.self_export', 'data_request.export', 'system.incident_access',
]

const AREA_BY_PREFIX: Record<string, Area> = {
  account: 'accounts', role: 'accounts', auth: 'accounts',
  member: 'members', consent: 'members', certificate: 'members', contact: 'members', follow_up: 'members', achievement: 'members',
  event: 'events', contest: 'events',
  recruitment: 'recruitment', application: 'recruitment', interview: 'recruitment',
  post: 'website', project: 'website', org: 'website', face: 'website', website: 'website',
  document: 'documents',
  email: 'email',
  feed_post: 'feed', feed_comment: 'feed',
  year: 'plan', department_task: 'plan', handover: 'plan', shared_asset: 'plan', ledger: 'plan',
  data_request: 'data', data: 'data',
}

export function areaOf(action: string): Area {
  if ((DATA_ACTIONS as readonly string[]).includes(action)) return 'data'
  return AREA_BY_PREFIX[action.split('.')[0]!] ?? 'system'
}

export const actionsIn = (area: Area) => ALL_ACTIONS.filter((action) => areaOf(action) === area)

/** Action có câu chứa từ đang tìm, để ô "Tên người hoặc công việc" tìm được cả việc. */
export function actionsMatching(text: string): AuditActionName[] {
  const needle = text.toLocaleLowerCase('vi')
  return ALL_ACTIONS.filter((action) => PHRASES[action].replace(/\{name\}(\|[^|]*)?/, ' ').replaceAll('|', '').toLocaleLowerCase('vi').includes(needle))
}

export type LogRow = {
  action: string
  targetType: string
  targetId: string | null
  result: 'SUCCESS' | 'FAILURE'
  metadata: unknown
}

type Meta = Record<string, unknown>
const metaOf = (row: LogRow): Meta => (row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata) ? (row.metadata as Meta) : {})
const text = (value: unknown) => (typeof value === 'string' && value ? value : null)
const date = (value: unknown) => {
  const parsed = typeof value === 'string' ? new Date(value) : null
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null
}

export type Names = Map<string, string>
const keyOf = (type: string, id: string) => `${type}:${id}`

/**
 * Tên đối tượng của một trang nhật ký, gom theo loại để mỗi loại chỉ hỏi database một lần. Người không phải Ban Chủ nhiệm
 * chỉ thấy tên tài khoản, buổi và ban: tên ứng viên, tài liệu, khách mời không thuộc quyền của họ.
 */
export async function resolveNames(rows: LogRow[], board: boolean): Promise<Names> {
  const wanted = new Map<string, Set<string>>()
  const want = (type: string, id: unknown) => {
    const value = text(id)
    if (value) (wanted.get(type) ?? wanted.set(type, new Set()).get(type)!).add(value)
  }
  for (const row of rows) {
    const meta = metaOf(row)
    want(row.targetType, row.targetId)
    want('USER', meta.userId)
    want('DEPARTMENT', meta.departmentId)
    want('DEPARTMENT', meta.oldDepartmentId)
    want('DEPARTMENT', meta.newDepartmentId)
  }

  const names: Names = new Map()
  const load = async (type: string, restricted: boolean, find: (ids: string[]) => Promise<[string, string | null | undefined][]>) => {
    const ids = [...(wanted.get(type) ?? [])]
    if (ids.length === 0 || (restricted && !board)) return
    for (const [id, name] of await find(ids)) if (name) names.set(keyOf(type, id), name)
  }
  const titles = (found: { id: string; title: string }[]) => found.map((item): [string, string] => [item.id, item.title])
  const byId = (ids: string[]) => ({ where: { id: { in: ids } } })
  const titleOf = { id: true, title: true } as const

  await Promise.all([
    load('USER', false, async (ids) => (await db.user.findMany({ ...byId(ids), select: { id: true, fullName: true } })).map((user) => [user.id, user.fullName])),
    load('EVENT', false, async (ids) => titles(await db.event.findMany({ ...byId(ids), select: titleOf }))),
    load('DEPARTMENT', false, async (ids) => (await db.department.findMany({ ...byId(ids), select: { id: true, name: true } })).map((item) => [item.id, item.name])),
    load('POST', true, async (ids) => titles(await db.post.findMany({ ...byId(ids), select: titleOf }))),
    load('PROJECT', true, async (ids) => titles(await db.project.findMany({ ...byId(ids), select: titleOf }))),
    load('DOCUMENT', true, async (ids) => titles(await db.document.findMany({ ...byId(ids), select: titleOf }))),
    load('DEPARTMENT_TASK', true, async (ids) => titles(await db.departmentTask.findMany({ ...byId(ids), select: titleOf }))),
    load('SHARED_ASSET', true, async (ids) => (await db.sharedAsset.findMany({ ...byId(ids), select: { id: true, name: true } })).map((item) => [item.id, item.name])),
    load('LEDGER_ENTRY', true, async (ids) => titles(await db.ledgerEntry.findMany({ ...byId(ids), select: titleOf }))),
    load('ACHIEVEMENT', true, async (ids) => titles(await db.achievement.findMany({ ...byId(ids), select: titleOf }))),
    load('RecruitmentRound', true, async (ids) => titles(await db.recruitmentRound.findMany({ ...byId(ids), select: titleOf }))),
    load('APPLICATION', true, async (ids) =>
      (await db.membershipApplication.findMany({ ...byId(ids), select: { id: true, applicantName: true } })).map((item) => [item.id, item.applicantName])),
    load('RECRUITMENT_INVITE', true, async (ids) =>
      (await db.recruitmentInvite.findMany({ ...byId(ids), select: { id: true, fullName: true } })).map((item) => [item.id, item.fullName])),
    load('CONTACT', true, async (ids) =>
      (await db.contact.findMany({ ...byId(ids), select: { id: true, fullName: true, user: { select: { fullName: true } } } })).map((item) => [item.id, item.user?.fullName ?? item.fullName])),
    load('EVENT_REGISTRATION', true, async (ids) =>
      (await db.eventRegistration.findMany({ ...byId(ids), select: { id: true, guestFullName: true, user: { select: { fullName: true } } } }))
        .map((item) => [item.id, item.user?.fullName ?? item.guestFullName])),
  ])
  for (const id of wanted.get('CLUB_YEAR') ?? []) if (/^\d{4}$/.test(id)) names.set(keyOf('CLUB_YEAR', id), `${id}-${Number(id) + 1}`)
  for (const [key, page] of Object.entries(SITE_PAGES)) names.set(keyOf('SITE_PAGE', key), page.title.replace(/^Trang /, ''))
  names.set(keyOf('SITE_PAGE', 'settings'), 'Thiết lập')
  return names
}

const ROLE_LABEL: Record<string, string> = { TESTER: 'Tester', BOARD: 'Ban Chủ nhiệm', TECH_ADMIN: 'quyền kỹ thuật', DEPARTMENT_MANAGER: 'Trưởng ban', MEMBER: 'Thành viên' }

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Nháp', OPEN: 'Đang nhận đơn', CLOSED: 'Đã đóng', ARCHIVED: 'Đã cất', PUBLISHED: 'Đã đăng', CANCELLED: 'Đã hủy', ENDED: 'Đã kết thúc',
  SUBMITTED: 'Mới gửi', REVIEWING: 'Đang xem', INTERVIEW: 'Phỏng vấn', ACCEPTED: 'Nhận', WAITLISTED: 'Dự bị', REJECTED: 'Không nhận', WITHDRAWN: 'Đã rút',
  ACTIVE: 'Đang hoạt động', INACTIVE: 'Ngừng hoạt động', PAUSED: 'Tạm nghỉ', ALUMNI: 'Cựu thành viên', LEFT: 'Đã rời CLB',
}

/** Câu sau tên người làm, đã thế tên đối tượng và chi tiết quan trọng. */
export function summarize(row: LogRow, names: Names): string {
  const meta = metaOf(row)
  const [head = '', fallback = '', tail = ''] = (PHRASES[row.action as AuditActionName] ?? 'đã làm một việc').split('|')
  const userId = text(meta.userId)
  const targetName =
    (row.targetType === 'USER_ROLE' && userId ? names.get(keyOf('USER', userId)) : undefined) ??
    (row.targetId ? names.get(keyOf(row.targetType, row.targetId)) : undefined)
  let phrase = `${head.replace('{name}', targetName ?? fallback)}${tail}`.replace(/\s+/g, ' ').trim()

  const role = ROLE_LABEL[text(meta.role) ?? '']
  if (row.action === 'account.revoke_session' && row.targetType === 'SESSION') phrase = 'đã đăng xuất cả CLB'
  else if (row.action === 'role.grant' && role) {
    phrase = meta.stage === 'decided' ? phrase.replace('đã giao vai', `đã gửi duyệt giao ${role}`) : phrase.replace('đã giao vai', `đã giao vai ${role}`)
  } else if ((row.action === 'role.revoke' || row.action === 'role.expire') && role) phrase = phrase.replace(/vai( hết hạn)?/, `vai ${role}$1`)
  else if (row.action === 'event.reschedule') {
    const [from, to] = [date(meta.previousStartAt), date(meta.startAt)]
    const name = targetName ?? 'một buổi'
    if (from && to && from.getTime() !== to.getTime()) {
      const sameDay = formatVnDay(from) === formatVnDay(to)
      phrase = `đã đổi giờ ${name} sang ${sameDay ? formatVnTime(to) : `${formatVnDay(to)} lúc ${formatVnTime(to)}`}`
    }
  } else if (row.action === 'recruitment.reopen_round') {
    const closesAt = date(meta.closesAt)
    if (closesAt) phrase += `, nhận đơn tới ${formatVnDay(closesAt)}`
  } else if (row.action === 'member.change_department') {
    const next = names.get(keyOf('DEPARTMENT', text(meta.newDepartmentId) ?? ''))
    if (next) phrase += ` sang ${next}`
  } else if (row.action === 'system.restore' && meta.result === 'failure') phrase = 'đã ghi một lần thử khôi phục không thành công'
  else if (row.action === 'member.change_status' && meta.stage) phrase = phrase.replace('đã đổi', meta.stage === 'cancelled' ? 'đã bỏ lịch hẹn đổi' : 'đã hẹn ngày đổi')
  else if (row.action === 'follow_up.update' && meta.step === 'marked') phrase = phrase.replace('đã ghi lượt hỏi thăm', 'đã đánh dấu cần hỏi thăm')
  else if (row.action === 'event.checkin' && meta.finalized === true) phrase = phrase.replace('đã điểm danh ở', 'đã chốt điểm danh')
  else if (row.action === 'contact.stop' && meta.stop === false) phrase = `đã cho liên hệ lại với ${targetName ?? 'một người'}`
  else if (row.action === 'post.update' && meta.draft === true) phrase = phrase.replace('đã sửa bài', 'đã sửa bản nháp')

  return row.result === 'FAILURE' && row.action !== 'auth.denied' ? `${phrase.replace(/^đã /, 'thử ')} nhưng không được` : phrase
}

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

function timeRange(start: unknown, end: unknown) {
  const [from, to] = [date(start), date(end)]
  if (!from) return null
  const day = `${capitalize(formatVnDay(from))}, ${formatVnTime(from)}`
  if (!to) return day
  return formatVnDay(from) === formatVnDay(to) ? `${day} đến ${formatVnTime(to)}` : `${day} đến ${formatVnTime(to)} ${formatVnDay(to)}`
}

const FIELD_LABEL: Record<string, string> = { title: 'Tên', location: 'Chỗ', capacity: 'Số chỗ', category: 'Mục', kind: 'Loại', amount: 'Số tiền', date: 'Ngày', event: 'Buổi', receiptId: 'Mã ảnh hóa đơn' }

function fieldLines(value: unknown): string[] {
  if (!value || typeof value !== 'object') return []
  const record = value as Meta
  const lines = Object.entries(FIELD_LABEL).flatMap(([key, label]) => (key in record ? [`${label}: ${record[key] ?? 'Để trống'}`] : []))
  const time = timeRange(record.startAt, record.endAt)
  return time ? [time, ...lines] : lines
}

export type Change = { before: string[]; after: string[] }

export function changeOf(row: LogRow, names: Names): Change | null {
  const meta = metaOf(row)
  const pair = (before: string | null | undefined, after: string | null | undefined): Change | null =>
    before && after && before !== after ? { before: [before], after: [after] } : null

  switch (row.action) {
    case 'event.reschedule': {
      // Dòng cũ không lưu giờ kết thúc trước đó thì chỉ so giờ bắt đầu.
      const end = date(meta.previousEndAt) ? meta.endAt : undefined
      return pair(timeRange(meta.previousStartAt, meta.previousEndAt), timeRange(meta.startAt, end))
    }
    case 'member.change_department':
      return pair(
        names.get(keyOf('DEPARTMENT', text(meta.oldDepartmentId) ?? '')) ?? 'Chưa có ban',
        names.get(keyOf('DEPARTMENT', text(meta.newDepartmentId) ?? '')) ?? 'Chưa có ban',
      )
    case 'recruitment.reopen_round':
    case 'recruitment.update_round': {
      const [from, to] = [date(meta.previousClosesAt), date(meta.closesAt)]
      return from && to ? pair(`Nhận đơn tới ${formatVnDay(from)}`, `Nhận đơn tới ${formatVnDay(to)}`) : null
    }
  }
  const status = pair(STATUS_LABEL[text(meta.fromStatus ?? meta.oldStatus ?? meta.from) ?? ''], STATUS_LABEL[text(meta.toStatus ?? meta.newStatus ?? meta.to) ?? ''])
  if (status) return status
  const before = fieldLines(meta.before)
  const after = fieldLines(meta.after)
  return before.length > 0 && after.length > 0 ? { before, after } : null
}
