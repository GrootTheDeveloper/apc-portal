// Dữ liệu mẫu để xem giao diện thật; mọi người, bài, buổi đều hư cấu. Chạy sau `db:seed`:
//   pnpm --filter @apc/api db:seed-demo
// Mỗi lần chạy sẽ XÓA dữ liệu mẫu cũ (cả của `db:seed`, trừ `board` và `techadmin`) rồi tạo lại, để ngày giờ luôn tính
// từ lúc chạy. Muốn chạy test e2e trên cùng database thì chạy lại `db:seed`.
// Đăng nhập: board, techadmin, minh.anh (trưởng ban Truyền thông), gia.long (Chuyên môn), ngoc.vy (Sự kiện),
// thao.nguyen (Nhân sự), gia.minh (thành viên), khanh.van (mới vào hôm nay), cuu.tv (cựu thành viên); mật khẩu
// SEED_PASSWORD. board, techadmin và hai Phó Chủ nhiệm (thu.ha, nhat.quang) có mã 2 lớp SEED_TOTP_SECRET.
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { config } from 'dotenv'

import { loadConfig } from '../config.js'
import { publicCode } from '../lib/ids.js'
import { hashPassword } from '../lib/password.js'
import { encryptTotpSecret } from '../lib/totpCrypto.js'
import { endOfVnDay } from '../lib/vnTime.js'
import { PRIVACY_POLICY_VERSION } from '../modules/consent/service.js'
import { createS3Storage } from '../modules/files/storage.js'
import { db } from './client.js'
import type { Prisma } from './generated/client.js'
import type { FilePurpose, OfficerPosition, TaskAuto, TaskPhase } from './generated/enums.js'

config({ path: path.resolve(import.meta.dirname, '../../../../.env'), quiet: true })
if (process.env.NODE_ENV === 'production') {
  console.error('Không chạy dữ liệu mẫu ở production.')
  process.exit(1)
}
const seedPassword = process.env.SEED_PASSWORD
const seedTotpSecret = (process.env.SEED_TOTP_SECRET ?? '').toUpperCase()
if (!seedPassword || !seedTotpSecret) {
  console.error('Thiếu SEED_PASSWORD hoặc SEED_TOTP_SECRET.')
  process.exit(1)
}

/** Tệp này xóa dữ liệu, nên chỉ chạy trên database ở máy mình và chưa có người dùng thật. */
async function assertDemoDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://khong-co')
  const name = url.pathname.slice(1)
  if (process.env.ALLOW_SEED_DEMO === name && name) return
  const hint = `Chắc chắn muốn xóa dữ liệu ở đây thì đặt ALLOW_SEED_DEMO=${name}.`
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error(`Database "${name}" ở ${url.hostname}, không phải máy này. ${hint}`)
  const real = await db.user.count({ where: { NOT: [{ email: { endsWith: '@example.com' } }, { email: { endsWith: '@test.local' } }] } })
  if (real > 0) throw new Error(`Database "${name}" có ${real} tài khoản không phải dữ liệu mẫu. ${hint}`)
}

// ─── Thời gian ───────────────────────────────────────────────────────────────

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const now = Date.now()
const vnNow = new Date(now + 7 * HOUR)
const vnDate = (year: number, month: number, day: number, hour = 0, minute = 0) => new Date(Date.UTC(year, month - 1, day, hour - 7, minute))
/** Lúc `hour:minute` giờ Việt Nam, cách hôm nay `days` ngày. */
const at = (days: number, hour: number, minute = 0) => vnDate(vnNow.getUTCFullYear(), vnNow.getUTCMonth() + 1, vnNow.getUTCDate() + days, hour, minute)
const ago = (ms: number) => new Date(now - ms)
const later = (from: Date, ms: number) => new Date(from.getTime() + ms)

/** Năm học đang chạy (từ 01/09). */
const YEAR = vnNow.getUTCMonth() >= 8 ? vnNow.getUTCFullYear() : vnNow.getUTCFullYear() - 1
/** Ngày trong năm học `year`: tháng 9 tới 12 thuộc năm đầu, tháng 1 tới 8 thuộc năm sau. */
const inYear = (year: number, month: number, day: number, hour = 0, minute = 0) => vnDate(month >= 9 ? year : year + 1, month, day, hour, minute)
/** Hết nhiệm kỳ hiện tại, 31/10. */
const TERM_END = endOfVnDay(`${vnNow.getUTCMonth() >= 10 ? vnNow.getUTCFullYear() + 1 : vnNow.getUTCFullYear()}-10-31`)
/** Buổi "tối nay" lúc 18:30; chạy trễ hơn thì lùi lại để vẫn còn sắp diễn ra. */
const TONIGHT = new Date(Math.max(at(0, 18, 30).getTime(), Math.ceil((now + 20 * MINUTE) / (5 * MINUTE)) * 5 * MINUTE))

// ─── Người ───────────────────────────────────────────────────────────────────

const DEPARTMENTS = [
  { code: 'chuyen-mon', name: 'Chuyên môn', description: 'Kèm bạn mới, ra đề contest, luyện đội tuyển Olympic.', fitFor: 'Hợp bạn thích code và thích giảng lại cho người khác.', zalo: true },
  { code: 'truyen-thong', name: 'Truyền thông', description: 'Viết bài, thiết kế poster, giữ các kênh của CLB.', fitFor: 'Hợp bạn thích viết, chụp, vẽ và kể chuyện.', zalo: true },
  { code: 'su-kien', name: 'Sự kiện', description: 'Lên kịch bản, lo hậu cần, chạy workshop, seminar, cuộc thi.', fitFor: 'Hợp bạn thích sắp xếp và không ngại chạy tới chạy lui.', zalo: false },
  { code: 'nhan-su', name: 'Nhân sự', description: 'Tuyển bạn mới, điểm danh, lo các buổi gắn kết.', fitFor: 'Hợp bạn thích gặp người mới và nhớ tên mọi người.', zalo: true },
] as const
type Dept = (typeof DEPARTMENTS)[number]['code']

type Person = {
  username: string
  name: string
  dept: Dept
  k: 1 | 2 | 3 | 4 | 5
  className: string
  skills: string[]
  tagline?: string
  links?: string[]
  position?: OfficerPosition
  /** Đồng ý lên web: cả hồ sơ, chỉ tên, hoặc chưa trả lời. */
  web?: 'FULL' | 'NAME'
  zalo?: boolean
}
const PEOPLE: Person[] = [
  { username: 'board', name: 'Trần Quốc Bảo', dept: 'chuyen-mon', k: 2, className: 'DS23A', skills: ['Quản lý', 'Python'], tagline: 'Cần gì cứ nhắn, tối mình rảnh.', position: 'CHAIR', web: 'FULL', zalo: true },
  { username: 'thu.ha', name: 'Lê Thu Hà', dept: 'nhan-su', k: 2, className: 'SE23A', skills: ['Viết nội dung', 'Quản lý'], tagline: 'Thích lịch gọn và trà đào.', position: 'VICE_STANDING', web: 'FULL', zalo: true },
  { username: 'nhat.quang', name: 'Phan Nhật Quang', dept: 'chuyen-mon', k: 2, className: 'SE23B', skills: ['C++', 'Thuật toán'], tagline: 'Hỏi gì về thuật toán cũng được.', position: 'VICE_ACADEMIC', web: 'FULL' },
  { username: 'gia.long', name: 'Hồ Gia Long', dept: 'chuyen-mon', k: 1, className: 'SE22B', skills: ['Backend', 'Docker', 'Node.js'], tagline: 'Giữ UMTOJ chạy.', links: ['https://github.com/gialong-demo', 'https://www.linkedin.com/in/gialong-demo', 'https://gialong.example.com'], position: 'DEPARTMENT_HEAD', web: 'FULL', zalo: true },
  { username: 'minh.anh', name: 'Nguyễn Minh Anh', dept: 'truyen-thong', k: 2, className: 'KT23A', skills: ['Thiết kế đồ họa', 'Dựng video', 'Viết nội dung', 'Figma'], tagline: 'Poster nào cũng làm được, cho mình ba ngày.', position: 'DEPARTMENT_HEAD', zalo: true },
  { username: 'ngoc.vy', name: 'Đinh Ngọc Vy', dept: 'su-kien', k: 3, className: 'SE24A', skills: ['Tổ chức sự kiện', 'MC'], tagline: 'Có checklist cho mọi thứ.', position: 'DEPARTMENT_HEAD', web: 'FULL', zalo: true },
  { username: 'thao.nguyen', name: 'Bùi Thảo Nguyên', dept: 'nhan-su', k: 2, className: 'SE23B', skills: ['Tổ chức sự kiện', 'Dựng video'], tagline: 'Nhớ tên mọi người sau một lần gặp.', position: 'DEPARTMENT_HEAD', web: 'FULL', zalo: true },
  { username: 'techadmin', name: 'Ngô Hải Đăng', dept: 'chuyen-mon', k: 3, className: 'SE24A', skills: ['Linux', 'Docker'], web: 'NAME' },
  { username: 'gia.minh', name: 'Phạm Gia Minh', dept: 'chuyen-mon', k: 4, className: 'SE25B', skills: ['React', 'TypeScript'], tagline: 'Đang học làm web cho ra web.', web: 'FULL', zalo: true },
  { username: 'hoang.nam', name: 'Vũ Hoàng Nam', dept: 'chuyen-mon', k: 5, className: 'SE26B', skills: ['Python', 'AI'], tagline: 'Đang sửa đúng một lỗi, thật đó.', web: 'FULL' },
  { username: 'tuan.kiet', name: 'Lý Tuấn Kiệt', dept: 'chuyen-mon', k: 3, className: 'SE24B', skills: ['AI', 'Python'] },
  { username: 'quoc.thai', name: 'Trương Quốc Thái', dept: 'chuyen-mon', k: 4, className: 'SE25A', skills: ['Java'], web: 'NAME' },
  { username: 'bao.long', name: 'Đinh Bảo Long', dept: 'chuyen-mon', k: 4, className: 'SE25A', skills: ['C++', 'Thuật toán'], web: 'FULL' },
  { username: 'khoi.nguyen', name: 'Nguyễn Khôi Nguyên', dept: 'chuyen-mon', k: 5, className: 'SE26A', skills: ['Python'], web: 'FULL' },
  { username: 'hoang.son', name: 'Lưu Hoàng Sơn', dept: 'chuyen-mon', k: 3, className: 'SE24B', skills: ['Node.js', 'PostgreSQL'], web: 'FULL' },
  { username: 'nhat.linh', name: 'Phạm Nhật Linh', dept: 'chuyen-mon', k: 4, className: 'DS25A', skills: ['Phân tích dữ liệu'], web: 'FULL' },
  { username: 'tuong.vy', name: 'Huỳnh Tường Vy', dept: 'chuyen-mon', k: 5, className: 'DS26A', skills: ['Python', 'Viết nội dung'], web: 'NAME' },
  { username: 'gia.huy', name: 'Bạch Gia Huy', dept: 'chuyen-mon', k: 4, className: 'SE25B', skills: ['React'] },
  { username: 'mai.chi', name: 'Trịnh Mai Chi', dept: 'truyen-thong', k: 5, className: 'KT26A', skills: ['Dựng video', 'Viết nội dung'], tagline: 'Đi đâu cũng mang máy quay.', web: 'FULL', zalo: true },
  { username: 'khanh.van', name: 'Đào Khánh Vân', dept: 'truyen-thong', k: 5, className: 'SE26A', skills: ['Thiết kế đồ họa'] },
  { username: 'quynh.nhu', name: 'Phan Quỳnh Như', dept: 'truyen-thong', k: 4, className: 'KT25A', skills: [] },
  { username: 'thanh.dat', name: 'Dương Thành Đạt', dept: 'truyen-thong', k: 3, className: 'KT24A', skills: ['Chụp ảnh', 'Thiết kế đồ họa'], web: 'FULL' },
  { username: 'kieu.oanh', name: 'Hà Kiều Oanh', dept: 'su-kien', k: 4, className: 'QT25A', skills: ['MC', 'Tổ chức sự kiện'], web: 'FULL' },
  { username: 'the.vinh', name: 'Nguyễn Thế Vinh', dept: 'su-kien', k: 5, className: 'QT26B', skills: ['Hậu cần'], web: 'NAME' },
  { username: 'thien.an', name: 'Mạc Thiên Ân', dept: 'su-kien', k: 3, className: 'SE24A', skills: ['Hậu cần', 'Chụp ảnh'] },
  { username: 'khanh.linh', name: 'Đỗ Khánh Linh', dept: 'nhan-su', k: 2, className: 'KT23A', skills: ['Dựng video', 'Quản lý'], web: 'FULL', zalo: true },
  { username: 'nhat.ha', name: 'Lâm Nhật Hạ', dept: 'nhan-su', k: 3, className: 'SE24B', skills: ['Viết nội dung'], web: 'NAME' },
  { username: 'phuong.thao', name: 'Bùi Phương Thảo', dept: 'nhan-su', k: 4, className: 'QT25B', skills: ['Tổ chức sự kiện'], web: 'FULL' },
  { username: 'huu.nghia', name: 'Trần Hữu Nghĩa', dept: 'nhan-su', k: 5, className: 'SE26B', skills: ['Hậu cần'], web: 'FULL' },
  { username: 'my.duyen', name: 'Đoàn Mỹ Duyên', dept: 'nhan-su', k: 4, className: 'KT25A', skills: ['Viết nội dung', 'MC'] },
  { username: 'dinh.phong', name: 'Vũ Đình Phong', dept: 'nhan-su', k: 5, className: 'DS26A', skills: ['Chụp ảnh'], web: 'NAME' },
]
const CHAIR = PEOPLE[0]!.name
const ALUMNUS = { username: 'cuu.tv', name: 'Phan Đức Anh' }

const MAJOR: Record<string, [string, string]> = {
  SE: ['Công nghệ', 'Kỹ thuật phần mềm'],
  DS: ['Công nghệ', 'Khoa học dữ liệu'],
  KT: ['Kinh doanh', 'Truyền thông đa phương tiện'],
  QT: ['Kinh doanh', 'Quản trị kinh doanh'],
}
const phone = (n: number) => `0900000${String(n).padStart(3, '0')}`
const mail = (username: string) => `${username}@example.com`

type Guest = { name: string; email: string; kind: 'UMT' | 'OTHER_SCHOOL'; school?: string; className?: string; studentId?: string; phone?: string; keep?: boolean }
const GUESTS = {
  phuoc: { name: 'Phạm Hữu Phước', email: mail('phuoc.ph'), kind: 'OTHER_SCHOOL', school: 'Đại học Kinh tế TP.HCM', phone: phone(301), keep: true },
  hoaiAn: { name: 'Nguyễn Hoài An', email: mail('hoai.an'), kind: 'UMT', className: 'KT25A', studentId: '20250121', phone: phone(302), keep: true },
  chau: { name: 'Lương Bảo Châu', email: mail('bao.chau'), kind: 'UMT', className: 'QT24B', studentId: '20240093', phone: phone(303), keep: true },
  tung: { name: 'Trần Thanh Tùng', email: mail('thanh.tung'), kind: 'OTHER_SCHOOL', school: 'Đại học Sài Gòn', phone: phone(304), keep: true },
  vinh: { name: 'Đặng Quang Vinh', email: mail('quang.vinh'), kind: 'UMT', className: 'SE26B', studentId: '20260188', phone: phone(305), keep: true },
  minhThu: { name: 'Cao Minh Thư', email: mail('minh.thu'), kind: 'UMT', className: 'KT24A', studentId: '20240117', phone: phone(306), keep: true },
  phat: { name: 'Vương Tấn Phát', email: mail('tan.phat'), kind: 'UMT', className: 'SE25A', studentId: '20250166', phone: phone(307) },
  huy: { name: 'Lê Quang Huy', email: mail('quang.huy'), kind: 'UMT', className: 'SE26C', studentId: '20260207', phone: phone(308) },
  khoi: { name: 'Đoàn Minh Khôi', email: mail('minh.khoi'), kind: 'UMT', className: 'SE25C', studentId: '20250177', phone: phone(309) },
  dat: { name: 'Lâm Hữu Đạt', email: mail('huu.dat'), kind: 'UMT', className: 'SE24C', studentId: '20240190', phone: phone(310) },
  ky: { name: 'Trương Nhã Kỳ', email: mail('nha.ky'), kind: 'UMT', className: 'DS24B', studentId: '20240182', phone: phone(311) },
} satisfies Record<string, Guest>
type GuestKey = keyof typeof GUESTS
/** Khách lấp cho đủ số, không có mặt ở danh sách nào khác. */
const CROWD = [
  'Tô Hải Yến', 'Hứa Minh Triết', 'Kim Bảo Hân', 'La Quốc Đại', 'Mã Gia Linh', 'Nghiêm Tuệ Mẫn', 'Ông Khánh Duy', 'Phó Thanh Trà', 'Quan Hiếu Nghĩa', 'Sầm Ngọc Lam',
  'Thạch Phương Anh', 'Ung Bảo Khang', 'Viên Hồng Nhung', 'Xa Tuấn Tú', 'Yên Nhật Minh', 'Âu Mỹ Kim', 'Biện Quốc Huy', 'Chế Thảo Vân', 'Diệp Gia Hân', 'Đàm Trung Kiên',
].map((name, index): Guest => {
  const email = mail(`khach${index + 1}`)
  if (index % 4 === 3) return { name, email, kind: 'OTHER_SCHOOL', school: index % 8 === 3 ? 'Đại học Kinh tế TP.HCM' : 'Đại học Sài Gòn' }
  return { name, email, kind: 'UMT', className: ['SE26A', 'KT26B', 'QT25A'][index % 4]!, studentId: `2025${String(500 + index).padStart(4, '0')}` }
})

// ─── Xóa dữ liệu mẫu cũ ──────────────────────────────────────────────────────

/** Những gì `db:seed` tạo ra. */
const BASE = {
  users: ['board.pending', 'manager.a', 'manager.b', 'member.a', 'member.b', 'pending', 'locked', 'inactive', 'alumni'],
  departments: ['ban-a', 'ban-b', 'ban-c'],
  events: ['event-upcoming', 'event-cancelled', 'event-ended', 'event-past-published', 'event-internal-ban-a', 'event-club', 'event-draft', 'event-archived'],
  posts: ['post-1', 'post-2', 'post-3', 'post-4', 'post-draft', 'post-archived', 'post-internal'],
  projects: ['project-1', 'project-2', 'project-draft', 'project-archived'],
  rounds: ['round-open', 'round-closed', 'round-draft', 'round-archived'],
}
/** Người và ban của bản dữ liệu mẫu trước. */
const RETIRED = { users: ['quoc.bao', 'hai.dang', 'duc.anh'], departments: ['ky-thuat', 'hoc-thuat'] }
const demoOr = (slugs: string[]) => ({ OR: [{ slug: { startsWith: 'demo-' } }, { slug: { in: slugs } }] })

async function clearOld() {
  const usernames = [...PEOPLE.map((person) => person.username), ALUMNUS.username, ...RETIRED.users]
  const people = (await db.user.findMany({ where: { username: { in: usernames } }, select: { id: true } })).map((user) => user.id)
  const mine = { in: people }
  const events = demoOr(BASE.events)
  const rounds = demoOr(BASE.rounds)
  const contacts = { OR: [{ keeperId: mine }, { userId: mine }] }

  // Đồng ý không có khóa ngoại nên phải gom id trước khi xóa chủ thể.
  const subjects = [
    ...(await db.membershipApplication.findMany({ where: { recruitmentRound: rounds }, select: { id: true } })),
    ...(await db.eventRegistration.findMany({ where: { event: events }, select: { id: true } })),
    ...(await db.contact.findMany({ where: contacts, select: { id: true } })),
    ...(await db.recruitmentReminder.findMany({ where: { phoneNumber: { startsWith: '0900000' } }, select: { id: true } })),
  ].map((row) => row.id)
  await db.consentRecord.deleteMany({ where: { subjectId: { in: [...subjects, ...people] } } })

  await db.ledgerEntry.deleteMany({ where: { createdById: mine } })
  await db.certificate.deleteMany({ where: { OR: [{ registration: { event: events } }, { userId: mine }] } })
  await db.eventRegistration.deleteMany({ where: { event: events } })
  await db.event.deleteMany({ where: events })
  await db.documentVersion.deleteMany({ where: { document: { createdById: mine } } })
  await db.document.deleteMany({ where: { createdById: mine } })

  await db.membershipApplication.deleteMany({ where: { recruitmentRound: rounds } })
  await db.recruitmentReminder.deleteMany({ where: { phoneNumber: { startsWith: '0900000' } } })
  await db.contact.deleteMany({ where: contacts })
  await db.recruitmentRound.deleteMany({ where: rounds })

  const feed = { post: { authorId: mine } }
  await db.feedCommentLike.deleteMany({ where: { comment: feed } })
  await db.feedComment.deleteMany({ where: { ...feed, parentId: { not: null } } })
  await db.feedComment.deleteMany({ where: feed })
  await db.feedLike.deleteMany({ where: feed })
  await db.feedPost.deleteMany({ where: { authorId: mine } })
  await db.post.deleteMany({ where: demoOr(BASE.posts) })
  await db.project.deleteMany({ where: demoOr(BASE.projects) })

  // Dữ liệu theo năm ở máy phát triển đều do tệp này tạo.
  await db.handover.deleteMany()
  await db.memberReview.deleteMany()
  await db.semesterReport.deleteMany()
  await db.yearProgram.deleteMany()
  await db.clubYearOfficer.deleteMany()
  await db.clubYearMember.deleteMany()

  await db.memberNotice.deleteMany({ where: { userId: mine } })
  await db.memberFollowUp.deleteMany({ where: { userId: mine } })
  await db.memberNote.deleteMany({ where: { userId: mine } })
  await db.achievement.deleteMany({ where: { userId: mine } })
  await db.memberStatusChange.deleteMany({ where: { userId: mine } })
  await db.faceCard.deleteMany({ where: { userId: mine } })
  await db.departmentTask.deleteMany({ where: { createdById: mine } })
  await db.sharedAsset.deleteMany({ where: { holderId: mine } })
  await db.roleDecision.deleteMany({ where: { userId: mine } })
  await db.userRole.deleteMany({ where: { userId: mine } })
  await db.dataRequest.deleteMany({ where: { OR: [{ requesterId: mine }, { subjectEmail: { endsWith: '@example.com' } }] } })
  await db.notificationDelivery.deleteMany({ where: { recipient: { endsWith: '@example.com' } } })

  for (const username of [...BASE.users, ...RETIRED.users]) {
    const user = await db.user.findUnique({ where: { username }, select: { id: true } })
    if (!user) continue
    try {
      await db.$transaction([
        db.userRole.deleteMany({ where: { userId: user.id } }),
        db.session.deleteMany({ where: { userId: user.id } }),
        db.user.delete({ where: { id: user.id } }),
      ])
    } catch {
      // Đã có dữ liệu khác trỏ tới thì chỉ cho nghỉ.
      await db.user.update({ where: { id: user.id }, data: { status: 'INACTIVE', memberStatus: 'LEFT', departmentId: null } })
    }
  }
  for (const code of [...BASE.departments, ...RETIRED.departments]) {
    try {
      await db.department.deleteMany({ where: { code } })
    } catch {
      await db.department.updateMany({ where: { code }, data: { status: 'ARCHIVED' } })
    }
  }
}

// ─── Tệp ─────────────────────────────────────────────────────────────────────

/** Một trang PDF tối giản, chữ không dấu, để nút tải có tệp thật. */
function pdf(title: string) {
  const text = title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[()\\]/g, '')
  const stream = `BT /F1 20 Tf 60 760 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = body.length
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  return Buffer.from(`${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`)
}

const storage = createS3Storage(loadConfig())
let storageReady = true
/** Kho tệp chưa chạy thì vẫn tạo dòng, chỉ là không tải được. */
async function storeFile(name: string, content: Buffer, mimeType: string, purpose: FilePurpose, uploadedById: string) {
  const storageKey = `files/demo-${name}`
  if (storageReady) {
    try {
      await storage.put(storageKey, content, mimeType)
    } catch (error) {
      storageReady = false
      console.warn('Kho tệp chưa chạy, tệp mẫu sẽ không tải được:', error instanceof Error ? error.message : error)
    }
  }
  const visibility = purpose === 'EVENT_RULES' || purpose === 'CONTENT_IMAGE' ? ('PUBLIC' as const) : ('INTERNAL' as const)
  const fields = { originalName: name, mimeType, size: content.length, purpose, visibility, scanStatus: 'CLEAN' as const, scannedAt: new Date(), uploadedById }
  return (await db.storedFile.upsert({ where: { storageKey }, update: fields, create: { ...fields, storageKey } })).id
}

/** Ảnh có sẵn của web làm ảnh mẫu; kho tệp chưa chạy thì để trống cho giao diện tự lấy hình thay. */
async function storePhoto(file: string, purpose: 'CONTENT_IMAGE' | 'FEED_IMAGE') {
  const name = path.basename(file)
  const content = await readFile(path.resolve(import.meta.dirname, '../../../web/public/assets/home', file))
  const fileId = await storeFile(purpose === 'FEED_IMAGE' ? `bang-tin-${name}` : name, content, 'image/jpeg', purpose, u('board'))
  return storageReady ? fileId : null
}

// ─── Người, vai, đồng ý ──────────────────────────────────────────────────────

const id: Record<string, string> = {}
const dept = {} as Record<Dept, string>
const need = (map: Record<string, string>, key: string) => {
  const value = map[key]
  if (!value) throw new Error(`Dữ liệu mẫu chưa có "${key}"`)
  return value
}
/** Id của một người theo tên đăng nhập. */
const u = (username: string) => need(id, username)

type Consent = Prisma.ConsentRecordCreateManyInput
const consent = (subjectType: Consent['subjectType'], subjectId: string, purposes: Consent['purpose'][], grantedAt = ago(20 * DAY)): Consent[] =>
  purposes.map((purpose) => ({ subjectType, subjectId, purpose, policyVersion: PRIVACY_POLICY_VERSION, grantedAt }))

async function seedPeople() {
  for (const [order, { code, zalo, ...department }] of DEPARTMENTS.entries()) {
    const fields = {
      ...department,
      status: 'ACTIVE' as const,
      order,
      contactPoint: 'Fanpage APC',
      zaloGroupUrl: zalo ? `https://zalo.me/g/demo-${code}` : null,
      jobDescriptionUrl: `https://example.com/mo-ta/${code}`,
    }
    dept[code] = (await db.department.upsert({ where: { code }, update: fields, create: { ...fields, code } })).id
  }

  const passwordHash = await hashPassword(seedPassword!)
  const totpKey = loadConfig().TOTP_ENCRYPTION_KEY
  for (const [index, person] of PEOPLE.entries()) {
    const isNew = person.username === 'khanh.van'
    const pending = person.username === 'quynh.nhu'
    const locked = person.username === 'gia.huy'
    const privileged = person.username === 'techadmin' || (!!person.position && person.position !== 'DEPARTMENT_HEAD')
    const joinedAt = isNew ? ago(3 * HOUR) : person.k === 5 ? inYear(YEAR, 10, 8 + (index % 5)) : inYear(person.k < 3 ? YEAR - 2 : YEAR - 1, 10, 10 + (index % 5))
    const [faculty, major] = MAJOR[person.className.slice(0, 2)]!
    const fields = {
      fullName: person.name,
      passwordHash,
      status: pending ? ('PENDING_ACTIVATION' as const) : locked ? ('LOCKED' as const) : ('ACTIVE' as const),
      mustChangePassword: pending,
      isTemporaryPassword: pending,
      temporaryPasswordExpiresAt: pending ? later(new Date(now), 2 * DAY) : null,
      memberStatus: person.username === 'khanh.linh' ? ('PAUSED' as const) : ('ACTIVE' as const),
      departmentId: dept[person.dept],
      studentId: `${2021 + person.k}${String(101 + index * 7).padStart(4, '0')}`,
      className: person.className,
      cohort: `Khóa ${person.k}`,
      faculty,
      major,
      phoneNumber: phone(200 + index),
      showZalo: person.zalo ?? false,
      skills: person.skills,
      interestAreas: person.skills.slice(0, 1),
      tagline: person.tagline ?? null,
      links: person.links ?? [],
      bio: person.username === 'gia.minh' ? 'Mình vào APC vì muốn làm một thứ cho trường dùng thật. Giờ đang lo giao diện web của UMTOJ.' : null,
      joinedAt,
      createdAt: isNew || pending ? ago(3 * HOUR) : joinedAt,
      ...(privileged ? { totpSecret: encryptTotpSecret(seedTotpSecret, totpKey), totpEnabledAt: new Date(), totpLastTimeStep: null } : { totpSecret: null, totpEnabledAt: null }),
    }
    id[person.username] = (await db.user.upsert({ where: { username: person.username }, update: fields, create: { ...fields, username: person.username, email: mail(person.username) } })).id
  }
  await db.user.update({ where: { id: u('gia.huy') }, data: { lockedAt: ago(13 * DAY), lockReason: 'Bạn ấy báo mất điện thoại', lockedById: u('board') } })
  await db.user.update({ where: { id: u('gia.minh') }, data: { mentorId: u('khanh.linh') } })
  await db.user.update({ where: { id: u('khanh.van') }, data: { mentorId: u('mai.chi'), onboarding: { steps: [] } } })

  const alumnus = {
    fullName: ALUMNUS.name,
    passwordHash,
    status: 'ACTIVE' as const,
    memberStatus: 'ALUMNI' as const,
    mustChangePassword: false,
    departmentId: dept['chuyen-mon'],
    studentId: '20220019',
    className: 'DS22A',
    cohort: 'Khóa 1',
    faculty: 'Công nghệ',
    major: 'Khoa học dữ liệu',
    contactEmail: mail('duc.anh'),
    phoneNumber: phone(410),
    skills: ['Python', 'Phân tích dữ liệu'],
    joinedAt: inYear(YEAR - 3, 10, 12),
    createdAt: inYear(YEAR - 1, 10, 1),
  }
  id[ALUMNUS.username] = (await db.user.upsert({ where: { username: ALUMNUS.username }, update: alumnus, create: { ...alumnus, username: ALUMNUS.username, email: mail(ALUMNUS.username) } })).id

  await db.siteSetting.updateMany({
    where: { id: 'singleton' },
    data: { termEndsAt: TERM_END, internal: { certificateSignerName: CHAIR, zaloGroups: [{ label: 'Nhóm Zalo thành viên', url: 'https://zalo.me/g/demo-apc' }] } },
  })
  const board = u('board')
  const startsAt = ago(50 * DAY)
  await db.userRole.createMany({
    data: [
      ...PEOPLE.filter((person) => person.position).map((person) =>
        person.position === 'DEPARTMENT_HEAD'
          ? { userId: u(person.username), role: 'DEPARTMENT_MANAGER' as const, departmentId: dept[person.dept], position: null, status: 'ACTIVE' as const }
          : { userId: u(person.username), role: 'BOARD' as const, position: person.position ?? null, departmentId: null, status: 'ACTIVE' as const },
      ),
      { userId: u('techadmin'), role: 'TECH_ADMIN' as const, position: null, departmentId: null, status: 'ACTIVE' as const },
    ].map((role) => ({ ...role, startsAt, expiresAt: TERM_END, reason: 'Đầu nhiệm kỳ', grantedById: role.userId === board ? null : board })),
  })
  await db.roleDecision.create({ data: { action: 'GRANT', role: 'TECH_ADMIN', userId: u('hoang.nam'), expiresAt: TERM_END, reason: 'Phụ giữ máy chủ UMTOJ', decidedById: board, createdAt: ago(5 * HOUR) } })

  await db.consentRecord.createMany({
    data: [
      ...PEOPLE.flatMap((person) => {
        const purposes: Consent['purpose'][] = person.web === 'FULL' ? ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE', 'EVENT_MEDIA'] : person.web === 'NAME' ? ['PUBLIC_NAME'] : person.username === 'minh.anh' ? ['EVENT_MEDIA'] : []
        return consent('USER', u(person.username), purposes)
      }),
      ...consent('USER', u(ALUMNUS.username), ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE', 'CONTACT_KEEP']),
    ],
  })
  // Minh Anh vừa được mời lên Gương mặt, chưa trả lời.
  await db.faceCard.createMany({
    data: PEOPLE.filter((person) => person.web || person.username === 'minh.anh').map((person, order) => ({
      userId: u(person.username),
      order,
      invitedAt: person.web ? ago(30 * DAY) : ago(DAY),
      answeredAt: person.web ? ago(20 * DAY) : null,
    })),
  })

  await db.memberStatusChange.createMany({
    data: [
      { userId: u('khanh.linh'), action: 'PAUSE', reasonKind: 'INTERNSHIP', note: 'Đi thực tập, xin nghỉ một học kỳ.', effectiveAt: ago(3 * DAY), returnAt: at(100, 0), appliedAt: ago(3 * DAY), createdById: board },
      { userId: u(ALUMNUS.username), action: 'GRADUATE', effectiveAt: inYear(YEAR - 1, 7, 15), appliedAt: inYear(YEAR - 1, 7, 15), createdById: board },
    ],
  })
  await db.memberNote.createMany({
    data: [
      { userId: u('gia.minh'), authorId: u('thu.ha'), body: 'Muốn thử đứng lớp một buổi, hỏi lại đầu tháng sau.', createdAt: ago(12 * DAY) },
      { userId: u('mai.chi'), authorId: board, body: 'Quay dựng tốt, có thể giữ mảng video.', createdAt: ago(6 * DAY) },
    ],
  })
  await db.memberFollowUp.createMany({
    data: [
      { userId: u('tuan.kiet'), source: 'ABSENCE', reason: 'Vắng 3 buổi liền', assigneeId: u('ngoc.vy'), createdById: board, createdAt: ago(5 * DAY) },
      { userId: u('hoang.nam'), source: 'MANUAL', reason: 'Dạo này ít nói', assigneeId: u('gia.long'), messagedAt: ago(2 * DAY), createdById: board, createdAt: ago(4 * DAY) },
      { userId: u('techadmin'), source: 'ABSENCE', reason: 'Vắng 3 buổi liền', assigneeId: u('gia.long'), messagedAt: ago(6 * DAY), outcome: 'BUSY_EXAM', reviewAt: at(13, 0), createdById: board, createdAt: ago(7 * DAY) },
      { userId: u('mai.chi'), source: 'MANUAL', assigneeId: u('minh.anh'), messagedAt: ago(9 * DAY), outcome: 'OTHER', outcomeNote: 'Đi lại rồi', closedAt: ago(6 * DAY), createdById: board, createdAt: ago(10 * DAY) },
      { userId: u('khanh.linh'), source: 'ABSENCE', reason: 'Vắng 3 buổi liền', assigneeId: u('thao.nguyen'), messagedAt: ago(5 * DAY), outcome: 'WANTS_PAUSE', closedAt: ago(3 * DAY), createdById: board, createdAt: ago(6 * DAY) },
      { userId: u('thanh.dat'), source: 'ABSENCE', reason: 'Vắng 3 buổi liền', assigneeId: u('minh.anh'), messagedAt: ago(36 * DAY), outcome: 'BUSY_EXAM', closedAt: ago(31 * DAY), createdById: board, createdAt: ago(38 * DAY) },
    ],
  })
}

// ─── Sự kiện ─────────────────────────────────────────────────────────────────

const events: Record<string, string> = {}
const e = (key: string) => need(events, key)

type DemoEvent = {
  key: string
  title: string
  type: string
  dept: Dept
  start: Date
  hours?: number
  place?: string
  /** Người trong CLB giữ chỗ, người giữ sau cùng đứng đầu. */
  members?: string[]
  guests?: GuestKey[]
  /** Lấp thêm khách cho đủ tổng số lượt. */
  total?: number
  absent?: (string | GuestKey)[]
  excused?: string[]
  /** Chưa điểm danh, chỉ dùng cho buổi chưa chốt. */
  unmarked?: string[]
  /** Đã giữ chỗ rồi hủy, không tính vào `total`. */
  cancelled?: GuestKey[]
  /** Mấy khách lấp chỗ ở cuối danh sách không tới. */
  crowdAbsent?: number
  /** Số câu trả lời khảo sát, từ 5 xuống 1 điểm. */
  survey?: [number, number, number, number, number]
  comments?: string[]
  /** Đã qua mà chưa chốt điểm danh. */
  open?: boolean
  data?: Partial<Prisma.EventUncheckedCreateInput>
}

const ACTIVE = PEOPLE.map((person) => person.username).filter((username) => !['khanh.van', 'quynh.nhu', 'khanh.linh'].includes(username))
/** `count` người đang hoạt động, trừ vài bạn; luôn cùng thứ tự. */
const some = (count: number, except: string[] = []) => ACTIVE.filter((username) => !except.includes(username)).slice(0, count)

function eventList(rulesFileId: string): DemoEvent[] {
  const club = { audience: 'CLUB' as const, allowGuestRegistration: false }
  const gitFirst = ['gia.minh', 'hoang.nam', 'thao.nguyen', 'mai.chi']
  return [
    {
      key: 'thuc-tap', title: 'Tech talk: Đi thực tập năm hai', type: 'Tech Talk', dept: 'truyen-thong', start: TONIGHT, place: 'Phòng 502', total: 36, members: some(20), guests: ['phuoc', 'hoaiAn', 'chau', 'vinh', 'huy'],
      data: {
        description: 'Năm hai đi thực tập được không? Được chứ. Chị Trâm kể chuyện hồ sơ, phỏng vấn và những tuần đầu đi làm.',
        summary: 'Hỏi thẳng, trả lời thật về kỳ thực tập đầu tiên.',
        capacity: 40,
        speaker: 'Đặng Thùy Trâm',
        speakerNote: 'Trưởng nhóm tuyển thực tập, từng đọc hơn một nghìn hồ sơ.',
        agenda: ['Hồ sơ năm hai nên có gì', 'Đi phỏng vấn không run', 'Hỏi đáp tới khi hết câu hỏi'],
        arriveAt: later(TONIGHT, -30 * MINUTE),
        groupUrl: 'https://zalo.me/g/demo-thuc-tap',
      },
    },
    {
      key: 'workshop-git', title: 'Workshop Git cho người mới', type: 'Workshop', dept: 'su-kien', start: at(3, 19), place: 'Phòng 502', total: 28, members: [...gitFirst, ...some(9, [...gitFirst, 'minh.anh']), 'minh.anh'], guests: ['hoaiAn', 'chau', 'phuoc', 'tung'], cancelled: ['minhThu', 'phat'],
      data: {
        description: 'Từ commit đầu tiên tới lúc mở pull request.\n\nMột bạn đứng lớp, hai bạn đi quanh phòng. Kẹt đâu gọi đó.',
        summary: 'Từ commit đầu tiên tới lúc mở pull request.',
        capacity: 40,
        speaker: 'Hồ Gia Long',
        speakerNote: 'Một bạn đứng lớp, hai bạn đi quanh phòng. Kẹt đâu gọi đó.',
        agenda: ['Cài Git và VS Code cùng nhau', 'Nhánh, gộp nhánh, gỡ xung đột', 'Mở pull request đầu tiên'],
        bringNote: 'Laptop đã sạc đầy',
        arriveAt: at(3, 18, 45),
        groupUrl: 'https://zalo.me/g/demo-git',
        partner: { name: 'Quán cà phê Góc Sân', contribution: 'Đồng hành, mời nước cả phòng', url: null, logoUrl: null },
        previousStartAt: at(3, 18, 30),
        noticeAt: ago(2 * HOUR),
        guestCertificate: true,
        questions: [{ id: 'tung-dung-git', type: 'single_choice', label: 'Bạn từng dùng Git chưa?', required: false, options: [{ id: 'chua', label: 'Chưa' }, { id: 'roi', label: 'Rồi, chút chút' }] }],
      },
    },
    { key: 'ca-phe', title: 'Cà phê cuối năm với anh chị khóa trước', type: 'Giao lưu', dept: 'nhan-su', start: at(5, 15), place: 'Quán cà phê Góc Sân', total: 9, members: some(6, ['minh.anh']), guests: ['minhThu'], data: { description: 'Ngồi uống nước, hỏi chuyện đi làm, chuyện học tiếp.', summary: 'Ngồi uống nước, hỏi chuyện đi làm.', capacity: 15 } },
    { key: 'on-olympic', title: 'Ôn Olympic Tin cuối năm', type: 'Training', dept: 'chuyen-mon', start: at(7, 8), hours: 4, place: 'Phòng 402', total: 42, members: some(22, ['minh.anh']), guests: ['dat', 'khoi'], data: { description: 'Luyện đề theo nhóm. Ai mới cũng theo được, nhớ mang laptop.', summary: 'Luyện đề theo nhóm, ai mới cũng theo được.', capacity: 60, bringNote: 'Laptop, giấy nháp' } },
    { key: 'hop-ban', title: 'Họp ban Truyền thông', type: 'Khác', dept: 'truyen-thong', start: at(1, 20), hours: 1, place: 'Phòng 501', data: { audience: 'DEPARTMENT', allowGuestRegistration: false, description: 'Kế hoạch đăng bài tuần Training.' } },
    { key: 'react-2', title: 'Sinh hoạt tuần: React buổi 2', type: 'Training', dept: 'chuyen-mon', start: at(9, 18), data: { ...club, onlineUrl: 'https://meet.example.com/react-buoi-2', seriesName: 'Sinh hoạt tuần: React', description: 'State, effect và gọi API.' } },
    {
      key: 'contest-2', title: 'APC Contest 2', type: 'Cuộc thi', dept: 'su-kien', start: inYear(YEAR, 4, 17, 13), hours: 3, place: 'Phòng máy 501', total: 3, guests: ['khoi', 'ky', 'hoaiAn'],
      data: { description: 'Thi cá nhân. Sơ loại online, chung kết tại trường. Máy chấm từng phần, làm tới đâu ăn điểm tới đó.', summary: 'Thi cá nhân, máy chấm từng phần.', qualifierStartAt: inYear(YEAR, 3, 27, 13), qualifierEndAt: inYear(YEAR, 3, 27, 16), registrationClosesAt: endOfVnDay(inYear(YEAR, 3, 15)), rulesFileId, guestCertificate: true },
    },
    { key: 'giai-de', title: 'Đêm giải đề theo cặp', type: 'Training', dept: 'chuyen-mon', start: at(12, 18, 30), place: 'Phòng 402', total: 12, members: some(8, ['minh.anh']), guests: ['khoi', 'dat'], data: { description: 'Hai người một máy, đổi tay gõ sau mỗi bài.', summary: 'Hai người một máy, đổi tay gõ sau mỗi bài.', capacity: 12 } },
    { key: 'tham-quan', title: 'Tham quan văn phòng Dữ liệu Xanh', type: 'Giao lưu', dept: 'nhan-su', start: at(14, 9), hours: 3, place: 'Công ty Dữ liệu Xanh', total: 14, members: some(9, ['minh.anh']), guests: ['chau'], data: { description: 'Đi xem một nhóm dữ liệu làm việc thật. Danh sách chốt sớm để công ty làm thẻ vào cửa.', summary: 'Xem một nhóm dữ liệu làm việc thật.', capacity: 20, registrationClosesAt: ago(DAY) } },
    { key: 'kiem-thu', title: 'Tech talk: Nghề kiểm thử', type: 'Tech Talk', dept: 'su-kien', start: at(16, 18, 30), place: 'Phòng 502', total: 6, members: some(3, ['minh.anh']), guests: ['hoaiAn', 'vinh'], data: { description: 'Tìm lỗi cũng là một nghề, và vui.', summary: 'Tìm lỗi cũng là một nghề.', capacity: 40, postponedAt: ago(5 * HOUR), postponeReason: 'Phòng 502 sửa máy lạnh, tụi mình báo ngày mới sau.', noticeAt: ago(5 * HOUR) } },
    { key: 'hoi-xuan', title: 'Hội xuân', type: 'Giao lưu', dept: 'su-kien', start: at(30, 8), hours: 6, place: 'Sân trường', data: { status: 'DRAFT', description: 'Gian hàng đoán kết quả đoạn code, nhận lì xì.', publishRequestedAt: ago(DAY) } },
    { key: 'chatbot-2', title: 'Tech talk: Chatbot học vụ phần 2', type: 'Tech Talk', dept: 'chuyen-mon', start: at(2, 18, 30), place: 'Phòng 502', data: { status: 'CANCELLED', description: 'Kể tiếp chuyện dữ liệu và câu trả lời sai.', cancelReason: 'Người đứng lớp bận đột xuất, tụi mình hẹn lại sau.', cancelledAt: ago(4 * DAY), noticeAt: ago(4 * DAY) } },

    // Đã qua trong năm học này. Ba buổi đã chốt gần nhất đều vắng Tuấn Kiệt và Hải Đăng.
    { key: 'react-1', title: 'Sinh hoạt tuần: React buổi 1', type: 'Training', dept: 'chuyen-mon', start: at(-6, 18), place: 'Phòng 503', members: some(16, ['tuan.kiet', 'techadmin']), excused: ['bao.long'], unmarked: ['nhat.linh', 'tuong.vy', 'kieu.oanh'], open: true, data: { ...club, seriesName: 'Sinh hoạt tuần: React', description: 'Component, props và state.' } },
    {
      key: 'seminar-ml', title: 'Seminar Machine Learning', type: 'Tech Talk', dept: 'chuyen-mon', start: at(-9, 18), place: 'Phòng 501', total: 32, members: some(17), guests: ['phuoc', 'minhThu', 'huy'], absent: ['tuan.kiet', 'techadmin', 'huy'], excused: ['quoc.thai'], crowdAbsent: 4,
      survey: [13, 7, 1, 1, 0], comments: ['Muốn có thêm buổi làm bài tập cùng nhau.', 'Phòng hơi lạnh, còn lại quá ổn.', 'Cho xin file slide với ạ.'],
      data: { description: 'Từ hồi quy tuyến tính tới mô hình đầu tay.', capacity: 40, guestCertificate: true, albumUrl: 'https://example.com/anh/seminar-ml', handoverNote: 'Nhắc mọi người cài thư viện ở nhà trước, mất 30 phút đầu chỉ để cài. Mượn thêm hai ổ điện dài.' },
    },
    { key: 'ngay-hoi', title: 'Ngày hội CLB', type: 'Giao lưu', dept: 'su-kien', start: at(-14, 8), hours: 6, place: 'Sân trường', total: 23, members: some(12), guests: ['hoaiAn', 'chau', 'vinh', 'minhThu', 'phuoc'], absent: ['tuan.kiet', 'techadmin'], survey: [6, 5, 1, 0, 0], data: { description: 'Gian hàng APC và trò chơi gỡ lỗi nhận quà.', albumUrl: 'https://example.com/anh/ngay-hoi' } },
    { key: 'umtoj', title: 'Workshop làm quen UMTOJ', type: 'Workshop', dept: 'chuyen-mon', start: at(-31, 18), place: 'Phòng 503', total: 17, members: some(12), guests: ['hoaiAn', 'vinh', 'phat'], absent: ['tuan.kiet', 'techadmin'], survey: [4, 5, 1, 0, 0], data: { description: 'Nộp bài đầu tiên trên máy chấm của Khoa.', capacity: 30 } },
    { key: 'chatbot', title: 'Tech talk: Chatbot học vụ', type: 'Tech Talk', dept: 'chuyen-mon', start: at(-45, 18, 30), place: 'Phòng 502', total: 20, members: some(13), guests: ['hoaiAn', 'phat', 'tung'], absent: ['quoc.thai'], survey: [6, 5, 0, 0, 0], data: { description: 'Làm chatbot trả lời quy chế, từ dữ liệu tới bản chạy thử.', capacity: 40, speaker: ALUMNUS.name } },
    { key: 'python', title: 'Training Python cho người mới', type: 'Training', dept: 'chuyen-mon', start: at(-59, 18), place: 'Phòng 503', total: 24, members: some(15), guests: ['hoaiAn', 'chau', 'tung', 'huy'], absent: ['minh.anh', 'bao.long'], survey: [6, 6, 1, 0, 0], data: { description: 'Biến, vòng lặp, hàm và một trò chơi nhỏ cuối buổi.', capacity: 40, speaker: ALUMNUS.name } },
    { key: 'chao-tan', title: 'Chào tân sinh viên', type: 'Giao lưu', dept: 'nhan-su', start: at(-73, 18), place: 'Giảng đường lầu 8', total: 32, members: some(20), guests: ['phuoc', 'minhThu', 'vinh'], absent: ['thanh.dat'], survey: [12, 6, 1, 0, 0], data: { description: 'Gặp mặt đầu năm học, chơi trò chơi và hỏi đủ chuyện về CLB.' } },

    // Năm học trước
    { key: 'cu-ngay-hoi', title: 'Ngày hội CLB', type: 'Giao lưu', dept: 'su-kien', start: inYear(YEAR - 1, 12, 6, 8), hours: 6, place: 'Sân trường', members: some(10, ['hoang.nam']), data: { description: 'Gian hàng đầu tiên mang tên APC.' } },
    {
      key: 'contest-1', title: 'APC Contest 1', type: 'Cuộc thi', dept: 'su-kien', start: inYear(YEAR - 1, 2, 7, 13), hours: 3, place: 'Phòng máy 501', total: 24, guests: ['khoi', 'dat', 'tung', 'ky', 'chau', 'hoaiAn', 'phat'], members: ['gia.minh', 'bao.long', 'nhat.linh', 'quoc.thai', 'gia.huy'], survey: [10, 7, 2, 1, 0],
      data: {
        description: 'Cuộc thi lập trình đầu tiên của CLB: hai vòng, thi cá nhân.',
        qualifierStartAt: inYear(YEAR - 1, 11, 24, 13),
        qualifierEndAt: inYear(YEAR - 1, 11, 24, 16),
        rulesFileId,
        guestCertificate: true,
        resultsPublishedAt: inYear(YEAR - 1, 2, 9, 20),
        handoverNote: 'Nộp tờ trình và giấy mượn phòng trước một tháng. Mở đèn, máy lạnh, bật sẵn máy phòng thi. Cần ba người vì phòng máy có ba dãy.',
        publicNote: '22 bạn, hai vòng',
      },
    },
    { key: 'beyond-code', title: 'Seminar Beyond Code', type: 'Tech Talk', dept: 'chuyen-mon', start: inYear(YEAR - 1, 10, 11, 18), place: 'Giảng đường lầu 8', data: { description: 'Nghề lập trình ngoài những dòng code.', publicNote: '35 bạn tới nghe' } },
    { key: 'bonding', title: 'APC Bonding', type: 'Giao lưu', dept: 'nhan-su', start: inYear(YEAR - 1, 11, 15, 15), place: 'Quán cà phê Góc Sân', members: some(14, ['hoang.nam', 'khoi.nguyen', 'tuong.vy']), data: { description: 'Buổi gặp đầu tiên sau khi đổi tên.', publicNote: '20 bạn, buổi gặp đầu tiên' } },
    { key: 'olympic-cu', title: 'Ôn Olympic Tin', type: 'Training', dept: 'chuyen-mon', start: inYear(YEAR - 1, 3, 1, 8), hours: 4, place: 'Phòng 402', data: { description: 'Học cuối tuần, từ tháng 11 tới tháng 3.', publicNote: '12 bạn, học cuối tuần' } },
    { key: 'olympic-toan', title: 'Olympic Toán UMT', type: 'Cuộc thi', dept: 'chuyen-mon', start: inYear(YEAR - 1, 3, 15, 8), hours: 4, place: 'Phòng 402', data: { clubRole: 'CO_HOST', description: 'Phối hợp với Khoa ra đề và coi thi.', publicNote: '15 bạn' } },
    { key: 'techgen', title: 'UMT TechGen', type: 'Cuộc thi', dept: 'chuyen-mon', start: inYear(YEAR - 1, 5, 16, 8), hours: 8, data: { clubRole: 'SUPPORT', onlineUrl: 'https://example.com/techgen', description: 'Học sinh cấp ba thi online trên hệ thống tụi mình vận hành từ đầu tới cuối.', publicNote: 'hơn 500 bạn' } },

    // Hai năm học trước
    { key: 'cu-khoi-dong', title: 'Làm quen C++', type: 'Training', dept: 'chuyen-mon', start: inYear(YEAR - 2, 11, 9, 8), hours: 3, place: 'Phòng 402', data: { description: 'Buổi học lập trình đầu tiên của nhóm.', publicNote: '14 bạn' } },
  ]
}

async function seedEvents() {
  const board = u('board')
  const rulesFileId = await storeFile('the-le-apc-contest.pdf', pdf('The le APC Contest'), 'application/pdf', 'EVENT_RULES', board)
  for (const event of eventList(rulesFileId)) {
    const endAt = later(event.start, (event.hours ?? 2) * HOUR)
    const past = endAt.getTime() < now
    const finalized = past && !event.open
    const row = await db.event.create({
      data: {
        slug: `demo-${event.key}`,
        title: event.title,
        description: event.title,
        eventType: event.type,
        status: past ? 'ENDED' : 'PUBLISHED',
        audience: 'PUBLIC',
        allowGuestRegistration: true,
        departmentId: dept[event.dept],
        contactPoint: 'Fanpage APC',
        createdById: board,
        location: event.place ?? null,
        mapUrl: event.place?.startsWith('Phòng') ? 'https://maps.google.com/?q=UMT' : null,
        startAt: event.start,
        endAt,
        registrationOpensAt: later(event.start, -150 * DAY),
        registrationClosesAt: event.start,
        surveyToken: past ? randomUUID() : null,
        createdAt: new Date(Math.min(now, event.start.getTime()) - 14 * DAY),
        ...(finalized ? { attendanceFinalizedAt: later(endAt, 20 * MINUTE), attendanceFinalizedById: board } : {}),
        ...event.data,
      },
    })
    events[event.key] = row.id

    const away = new Set<string>(event.absent)
    const members = event.members ?? []
    const named = event.guests ?? []
    const crowd = CROWD.slice(0, Math.max(0, (event.total ?? 0) - members.length - named.length))
    const mark = (username: string) => (event.excused?.includes(username) ? ('EXCUSED' as const) : event.unmarked?.includes(username) ? ('NOT_MARKED' as const) : null)
    const seats: { id: string; away: boolean; mark?: 'EXCUSED' | 'NOT_MARKED' | null; userId: string | null; guest: Guest | null; name: string }[] = [
      ...members.map((username) => ({ away: away.has(username) || !!mark(username), mark: mark(username), userId: u(username), guest: null, name: PEOPLE.find((person) => person.username === username)!.name })),
      ...named.map((key) => ({ away: away.has(key), userId: null, guest: GUESTS[key], name: GUESTS[key].name })),
      ...crowd.map((guest, index) => ({ away: index >= crowd.length - (event.crowdAbsent ?? 0), userId: null, guest, name: guest.name })),
    ].map((seat) => ({ ...seat, id: randomUUID() }))
    const present = past ? seats.filter((seat) => !seat.away) : []
    const answered = new Set(present.slice(0, event.survey?.reduce((sum, count) => sum + count, 0) ?? 0).map((seat) => seat.id))
    const isContest = event.type === 'Cuộc thi'
    const lastSeatAt = Math.min(now - 20 * MINUTE, event.start.getTime() - 5 * HOUR)

    await db.eventRegistration.createMany({
      data: seats.map(({ guest, ...seat }, index) => ({
        id: seat.id,
        eventId: row.id,
        userId: seat.userId,
        guestFullName: guest?.name ?? null,
        guestEmail: guest?.email ?? null,
        guestStudentId: guest?.studentId ?? null,
        guestKind: guest?.kind ?? null,
        guestClass: guest?.className ?? null,
        guestSchool: guest?.school ?? null,
        guestPhone: guest?.phone ?? null,
        guestCohort: isContest && guest?.studentId ? `Khóa ${Number(guest.studentId.slice(0, 4)) - 2021}` : null,
        guestFaculty: isContest && guest?.studentId ? 'Công nghệ' : null,
        notForPrize: isContest && guest?.kind === 'OTHER_SCHOOL',
        // Contest 2 còn hai bạn chưa có tài khoản máy chấm.
        judgeAccount: isContest && !(event.key === 'contest-2' && index > 0) ? `apc${String(index + 1).padStart(3, '0')}` : null,
        registrationCode: publicCode(),
        registeredAt: new Date(lastSeatAt - index * 5 * HOUR),
        attendanceStatus: !past ? ('NOT_MARKED' as const) : seat.mark ? seat.mark : seat.away ? ('ABSENT' as const) : ('PRESENT' as const),
        checkedInAt: past && !seat.away ? later(event.start, ((index % 20) - 12) * MINUTE) : null,
        noPhoto: event.key === 'workshop-git' && (seat.name === GUESTS.hoaiAn.name || seat.name === GUESTS.phuoc.name),
        surveyAnswered: answered.has(seat.id),
      })),
    })
    if (event.cancelled) {
      await db.eventRegistration.createMany({
        data: event.cancelled.map((key, index) => {
          const guest: Guest = GUESTS[key]
          return { eventId: row.id, guestFullName: guest.name, guestEmail: guest.email, guestStudentId: guest.studentId ?? null, guestKind: guest.kind, guestClass: guest.className ?? null, guestPhone: guest.phone ?? null, registrationCode: publicCode(), status: 'CANCELLED' as const, registeredAt: ago((3 + index) * DAY), cancelledAt: ago((1 + index) * DAY) }
        }),
      })
    }
    await db.consentRecord.createMany({
      data: seats.flatMap((seat) =>
        seat.guest
          ? consent('EVENT_REGISTRATION', seat.id, ['EVENT_REGISTRATION', ...(seat.guest.keep ? (['CONTACT_KEEP'] as const) : []), ...(isContest ? (['PUBLIC_NAME', 'EVENT_MEDIA'] as const) : [])], new Date(lastSeatAt))
          : [],
      ),
    })
    if (event.survey) {
      const ratings = event.survey.flatMap((count, index) => Array.from({ length: count }, () => 5 - index))
      await db.surveyResponse.createMany({ data: ratings.map((rating, index) => ({ eventId: row.id, rating, comment: event.comments?.[index] ?? null })) })
    }
    if (event.key === 'contest-1') await seedContest(row.id, event.title, event.start, seats)
    else if (finalized) {
      await db.certificate.createMany({
        data: present.filter((seat) => seat.userId || event.data?.guestCertificate).map((seat) => ({
          code: publicCode(),
          kind: 'ATTENDANCE' as const,
          userId: seat.userId,
          registrationId: seat.id,
          recipientName: seat.name,
          roleLabel: 'Tham dự',
          signerName: CHAIR,
          content: { eventTitle: event.title, startAt: event.start.toISOString(), location: event.place ?? 'Online' },
          issuedAt: later(endAt, 20 * MINUTE),
        })),
      })
    }
  }

  await db.eventRegistration.update({
    where: { eventId_userId: { eventId: e('python'), userId: u('minh.anh') } },
    data: { appealNote: 'Mình tới trễ 10 phút nên chưa kịp quét, có ngồi cạnh Gia Minh.', appealWitnessId: u('gia.minh'), appealAt: ago(58 * DAY) },
  })
  await db.eventRegistration.update({ where: { eventId_userId: { eventId: e('thuc-tap'), userId: u('quoc.thai') } }, data: { busyReason: 'EXAM', busyNote: 'Mai mình thi giữa kỳ.', busyAt: ago(6 * HOUR) } })
  await seedOtherCertificates()
  await seedPreparation()
}

/** Giấy thời gian và vai của Minh Anh; giấy đã thu hồi vì sửa lại điểm danh. */
async function seedOtherCertificates() {
  const joinedAt = inYear(YEAR - 2, 10, 14)
  const headFrom = inYear(YEAR, 11, 1)
  await db.certificate.create({
    data: {
      code: publicCode(), kind: 'TENURE', userId: u('minh.anh'), recipientName: 'Nguyễn Minh Anh', roleLabel: 'Trưởng ban Truyền thông', signerName: CHAIR, issuedAt: ago(30 * DAY),
      content: {
        joinedAt: joinedAt.toISOString(),
        leftAt: null,
        periods: [
          { from: joinedAt.toISOString(), to: headFrom.toISOString(), role: 'Thành viên, Ban Truyền thông', events: 3 },
          { from: headFrom.toISOString(), to: null, role: 'Trưởng ban Truyền thông', events: 1 },
        ],
      },
    },
  })
  const seat = await db.eventRegistration.findUniqueOrThrow({ where: { eventId_userId: { eventId: e('chao-tan'), userId: u('thanh.dat') } }, include: { event: true } })
  await db.certificate.create({
    data: {
      code: publicCode(), kind: 'ATTENDANCE', userId: u('thanh.dat'), registrationId: seat.id, recipientName: 'Dương Thành Đạt', roleLabel: 'Tham dự', signerName: CHAIR, issuedAt: later(seat.event.endAt, 20 * MINUTE), revokedAt: later(seat.event.endAt, 2 * DAY),
      content: { eventTitle: seat.event.title, startAt: seat.event.startAt.toISOString(), location: seat.event.location },
    },
  })
}

async function seedPreparation() {
  const LEAD = 'Trưởng ban tổ chức'
  const organizers: [string, string, string][] = [
    ['thuc-tap', 'minh.anh', LEAD], ['thuc-tap', 'mai.chi', 'Chụp ảnh'],
    ['workshop-git', 'ngoc.vy', LEAD], ['workshop-git', 'gia.long', 'Đứng lớp'], ['workshop-git', 'mai.chi', 'Chụp ảnh'],
    ['ca-phe', 'thu.ha', LEAD], ['on-olympic', 'gia.minh', LEAD], ['contest-2', 'ngoc.vy', LEAD], ['react-1', 'gia.long', LEAD], ['react-2', 'gia.long', LEAD],
    ['seminar-ml', 'ngoc.vy', LEAD], ['ngay-hoi', 'minh.anh', LEAD], ['umtoj', 'gia.long', LEAD], ['chatbot', 'ngoc.vy', LEAD], ['python', 'gia.long', LEAD], ['chao-tan', 'thao.nguyen', LEAD],
    ['cu-khoi-dong', 'gia.long', 'Đứng lớp'], ['cu-ngay-hoi', 'gia.long', 'Dựng gian hàng'], ['contest-1', 'gia.long', LEAD], ['contest-1', 'ngoc.vy', 'Coi thi'], ['beyond-code', 'nhat.quang', LEAD], ['bonding', 'thu.ha', LEAD], ['techgen', 'gia.long', 'Vận hành máy chấm'],
  ]
  await db.eventOrganizer.createMany({ data: organizers.map(([key, username, label]) => ({ eventId: e(key), userId: u(username), label, isLead: label === LEAD })) })

  const task = (key: string, phase: TaskPhase, title: string, who: string, dueAt: Date, extra: { doneAt?: Date; auto?: TaskAuto } = {}) => ({ eventId: e(key), phase, title, assigneeId: u(who), dueAt, createdById: u('board'), ...extra })
  await db.departmentTask.createMany({
    data: [
      task('workshop-git', 'BEFORE', 'Đăng bài mời kèm poster', 'minh.anh', at(-4, 20), { doneAt: at(-4, 15) }),
      task('workshop-git', 'BEFORE', 'Gửi hướng dẫn cài Git cho người đã giữ chỗ', 'ngoc.vy', endOfVnDay(at(-1, 12))),
      task('workshop-git', 'BEFORE', 'Mượn hai ổ điện dài', 'hoang.nam', endOfVnDay(at(2, 12))),
      task('workshop-git', 'DURING', 'Chiếu mã điểm danh', 'ngoc.vy', at(3, 18, 45), { auto: 'SHOW_CODE' }),
      task('workshop-git', 'DURING', 'Chụp ảnh cả lớp', 'mai.chi', at(3, 20, 45)),
      task('workshop-git', 'AFTER', 'Chốt điểm danh', 'ngoc.vy', endOfVnDay(at(3, 12)), { auto: 'FINALIZE' }),
      task('workshop-git', 'AFTER', 'Viết tin tổng kết', 'minh.anh', endOfVnDay(at(6, 12)), { auto: 'RECAP_POST' }),
      task('workshop-git', 'AFTER', 'Nộp báo cáo sau buổi cho Khoa', 'ngoc.vy', endOfVnDay(at(9, 12)), { auto: 'SUBMIT_REPORT' }),
      task('thuc-tap', 'BEFORE', 'Đón diễn giả ở sảnh', 'mai.chi', later(TONIGHT, -30 * MINUTE)),
    ],
  })

  const plan = await storeFile('ke-hoach-workshop-git.pdf', pdf('Ke hoach Workshop Git'), 'application/pdf', 'DOCUMENT', u('board'))
  const approved = (key: string, kinds: ('PLAN' | 'PROPOSAL' | 'REPORT')[], days: number) => kinds.map((kind) => ({ eventId: e(key), kind, status: 'APPROVED' as const, statusDate: ago(days * DAY) }))
  await db.eventPaper.createMany({
    data: [
      { eventId: e('workshop-git'), kind: 'PLAN', status: 'APPROVED', statusDate: ago(43 * DAY), place: 'Văn phòng Khoa', storedFileId: plan },
      { eventId: e('workshop-git'), kind: 'PROPOSAL', status: 'RETURNED', statusDate: ago(DAY), place: 'Phòng Công tác sinh viên', note: 'Thiếu số khách mời.' },
      { eventId: e('workshop-git'), kind: 'ROOM', status: 'APPROVED', statusDate: ago(4 * DAY), place: 'Phòng Quản trị cơ sở vật chất', note: 'Phòng 502' },
      ...approved('thuc-tap', ['PLAN', 'PROPOSAL'], 12),
      ...approved('seminar-ml', ['PLAN', 'PROPOSAL'], 18),
      ...approved('ngay-hoi', ['PLAN', 'PROPOSAL', 'REPORT'], 10),
      ...approved('umtoj', ['PLAN', 'REPORT'], 28),
      ...approved('chatbot', ['PLAN', 'PROPOSAL', 'REPORT'], 40),
      { eventId: e('contest-1'), kind: 'PLAN', status: 'APPROVED', statusDate: inYear(YEAR - 1, 11, 12) },
      { eventId: e('contest-1'), kind: 'REPORT', status: 'SUBMITTED', statusDate: inYear(YEAR - 1, 3, 5) },
    ],
  })
  await db.eventPrize.createMany({ data: PRIZES.map(([name, quantity], order) => ({ eventId: e('contest-2'), name, quantity, order })) })
}

const PRIZES: [string, number][] = [['Nhất', 1], ['Nhì', 1], ['Ba', 1], ['Tiềm năng', 3]]

async function seedContest(eventId: string, title: string, start: Date, seats: { id: string; userId: string | null; name: string }[]) {
  const top: [string, number, number, number][] = [
    ['Đoàn Minh Khôi', 290, 344, 9660],
    ['Lâm Hữu Đạt', 251, 270, 10_500],
    ['Trần Thanh Tùng', 230, 245, 9000],
    ['Trương Nhã Kỳ', 214, 220, 8280],
    ['Lương Bảo Châu', 205, 200, 10_020],
    ['Nguyễn Hoài An', 190, 190, 7920],
  ]
  const ranked = [
    ...top.map(([name, first, last, seconds]) => ({ seat: seats.find((seat) => seat.name === name)!, first, last, seconds })),
    ...seats.filter((seat) => !top.some(([name]) => name === seat.name)).map((seat, index) => ({ seat, first: 176 - index * 6, last: 170 - index * 6, seconds: 9000 + index * 60 })),
  ]
  // Hai bạn cuối bảng bỏ chung kết nên không có giấy.
  const finalists = ranked.slice(0, -2)
  await db.contestScore.createMany({
    data: [
      ...ranked.map(({ seat, first, seconds }) => ({ registrationId: seat.id, round: 'QUALIFIER' as const, points: first, seconds })),
      ...finalists.map(({ seat, last, seconds }) => ({ registrationId: seat.id, round: 'FINAL' as const, points: last, seconds: seconds - 600 })),
    ],
  })
  const label = new Map<string, string>()
  const winners = [['Đoàn Minh Khôi'], ['Lâm Hữu Đạt'], ['Trương Nhã Kỳ'], ['Lương Bảo Châu', 'Phạm Gia Minh']]
  for (const [order, [name, quantity]] of PRIZES.entries()) {
    const won = seats.filter((candidate) => winners[order]!.includes(candidate.name))
    for (const seat of won) label.set(seat.id, `Giải ${name}`)
    await db.eventPrize.create({ data: { eventId, name, quantity, order, winners: { connect: won.map(({ id }) => ({ id })) } } })
  }
  await db.certificate.createMany({
    data: finalists.map(({ seat }) => ({
      code: publicCode(),
      kind: 'CONTEST' as const,
      userId: seat.userId,
      registrationId: seat.id,
      recipientName: seat.name,
      roleLabel: label.get(seat.id) ?? 'Thí sinh',
      signerName: CHAIR,
      content: { eventTitle: title, startAt: start.toISOString(), location: 'Phòng máy 501' },
      issuedById: u('board'),
      issuedAt: later(start, 2 * DAY),
    })),
  })
}

// ─── Tuyển ───────────────────────────────────────────────────────────────────

type Vote = ['YES' | 'UNSURE' | 'NO', string]
type DemoInterview = { start: Date; who: [string, string]; votes?: Vote[]; online?: boolean; data?: Partial<Prisma.InterviewUncheckedCreateWithoutApplicationInput> }
type DemoApplication = {
  name: string
  user: string
  k: number
  dept: Dept | null
  status: 'NEW' | 'REVIEWING' | 'INTERVIEW' | 'WAITLISTED' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN'
  data?: Partial<Prisma.MembershipApplicationUncheckedCreateInput>
  interviews?: DemoInterview[]
}

function applicationList(replyDueAt: Date): DemoApplication[] {
  const board = u('board')
  const cm: [string, string] = ['gia.long', 'board']
  const tt: [string, string] = ['minh.anh', 'board']
  // Báo kết quả và ghi hộ trả lời chỉ Ban Chủ nhiệm làm.
  const read = (by: string, hours: number) => ({ reviewedById: u(by), reviewedAt: ago(hours * HOUR) })
  const invited = (by: string, hours: number) => ({ invitedAt: ago(hours * HOUR), invitedById: u(by) })
  const decided = (decision: 'ACCEPT' | 'WAITLIST' | 'REJECT', to: Dept | null, days: number) => ({ decision, decidedDepartmentId: to ? dept[to] : null, decidedAt: ago(days * DAY), decidedById: board })
  const notified = (days: number, by: 'board' | 'thu.ha' = 'board') => ({ resultNotifiedAt: ago(days * DAY), resultNotifiedById: u(by), replyDueAt })
  const replied = (offerReply: 'JOIN' | 'DECLINE', days: number, by?: 'board' | 'thu.ha') => ({ offerReply, offerRepliedAt: ago(days * DAY), offerRepliedById: by ? u(by) : null })
  const good: Vote[] = [['YES', 'Nói chuyện dễ chịu, có tìm hiểu trước.'], ['YES', 'Nên nhận.']]
  const done = (who: [string, string], days: number, votes = good): DemoInterview[] => [{ start: at(-days, 18), who, votes, data: invited('board', (days + 1) * 24) }]
  return [
    { name: GUESTS.vinh.name, user: 'vinh.dang', k: 5, dept: 'su-kien', status: 'NEW' },
    { name: 'Mai Thanh Trúc', user: 'thanh.truc', k: 3, dept: null, status: 'NEW' },
    { name: 'Hoàng Yến Nhi', user: 'yen.nhi', k: 4, dept: 'truyen-thong', status: 'REVIEWING', data: { internalNote: 'Viết có đầu tư, nên gặp.', ...read('minh.anh', 8) } },
    { name: 'Lý Gia Bảo', user: 'gia.bao', k: 5, dept: 'chuyen-mon', status: 'REVIEWING', data: read('board', 9) },
    { name: 'Kiều Thanh Hằng', user: 'thanh.hang', k: 5, dept: 'truyen-thong', status: 'REVIEWING', data: read('minh.anh', 9) },
    { name: 'Lê Ngọc Hân', user: 'ngoc.han', k: 5, dept: 'truyen-thong', status: 'INTERVIEW', data: { internalNote: 'Viết có đầu tư, nên gặp.' }, interviews: [{ start: at(1, 18), who: tt, online: true, data: invited('minh.anh', 20) }] },
    { name: 'Trần Đức Huy', user: 'duc.huy', k: 5, dept: 'chuyen-mon', status: 'INTERVIEW', interviews: [{ start: at(1, 18, 30), who: cm, online: true, data: invited('board', 20) }] },
    { name: 'Võ Bảo Ngọc', user: 'bao.ngoc', k: 5, dept: 'truyen-thong', status: 'INTERVIEW', interviews: [{ start: at(1, 18, 30), who: tt, online: true, data: { previousStartAt: at(1, 19), rescheduleReason: 'Minh Anh kẹt lịch lúc 19:00' } }] },
    {
      name: 'Ngô Hà Vy', user: 'ha.vy', k: 4, dept: 'truyen-thong', status: 'INTERVIEW', data: { source: 'INVITE' },
      interviews: [
        { start: at(-1, 19, 30), who: tt, data: { status: 'NO_SHOW', ...invited('minh.anh', 72) } },
        { start: at(2, 18), who: ['minh.anh', 'thu.ha'], data: { ...invited('minh.anh', 10), rescheduleRequest: '18:00 còn kẹt xe buýt, xin 18:30' } },
      ],
    },
    { name: 'Đỗ Nhật Nam', user: 'nhat.nam', k: 4, dept: 'chuyen-mon', status: 'INTERVIEW', interviews: [{ start: at(-1, 18), who: cm, votes: [['YES', 'Tự làm bot Discord, hỏi tới đâu đào tới đó.'], ['UNSURE', 'Thích code, nhưng tối trong tuần ít rảnh.']], data: invited('board', 72) }] },
    { name: 'Bùi Khánh An', user: 'khanh.an', k: 5, dept: 'chuyen-mon', status: 'INTERVIEW', interviews: [{ start: at(-1, 18, 30), who: cm, votes: [['YES', 'Học nhanh, hỏi đúng chỗ.'], ['YES', 'Nên nhận.']], data: invited('board', 72) }] },
    { name: 'Tạ Minh Quân', user: 'minh.quan', k: 3, dept: null, status: 'INTERVIEW', interviews: [{ start: at(-1, 19), who: ['thao.nguyen', 'board'], votes: [['UNSURE', 'Chưa rõ thích mảng nào.']], data: invited('board', 72) }] },
    { name: 'La Hoàng Phúc', user: 'hoang.phuc', k: 4, dept: 'chuyen-mon', status: 'INTERVIEW', data: decided('ACCEPT', 'chuyen-mon', 1), interviews: done(cm, 3) },
    { name: 'Châu Tường Vi', user: 'tuong.vi', k: 5, dept: 'su-kien', status: 'INTERVIEW', data: decided('ACCEPT', 'su-kien', 1), interviews: done(['ngoc.vy', 'board'], 3) },
    { name: 'Thái Minh Thư', user: 'thai.thu', k: 5, dept: 'truyen-thong', status: 'INTERVIEW', data: decided('WAITLIST', 'truyen-thong', 2), interviews: done(tt, 3, [['UNSURE', 'Ổn, nhưng ban đang đủ người.'], ['YES', 'Có thể gọi sau.']]) },
    { name: 'Lê Hoài Thương', user: 'hoai.thuong', k: 4, dept: 'truyen-thong', status: 'INTERVIEW', data: decided('REJECT', null, 1), interviews: done(tt, 3, [['NO', 'Lịch học kín cả tuần.'], ['NO', 'Hẹn bạn đợt sau.']]) },
    { name: 'Phùng Bảo Trân', user: 'bao.tran', k: 5, dept: 'truyen-thong', status: 'ACCEPTED', data: { ...decided('ACCEPT', 'truyen-thong', 2), ...notified(1, 'thu.ha'), ...replied('JOIN', 0.8, 'thu.ha') }, interviews: done(tt, 4) },
    { name: 'Vũ Thùy Dương', user: 'thuy.duong', k: 5, dept: 'nhan-su', status: 'ACCEPTED', data: { ...decided('ACCEPT', 'nhan-su', 3.5), ...notified(3.4, 'thu.ha'), ...replied('JOIN', 3, 'thu.ha') }, interviews: done(['thao.nguyen', 'board'], 5) },
    { name: 'Lâm Tuấn Anh', user: 'tuan.anh', k: 4, dept: 'chuyen-mon', status: 'ACCEPTED', data: { ...decided('ACCEPT', 'chuyen-mon', 3.5), ...notified(3.4), ...replied('JOIN', 3) }, interviews: done(cm, 5) },
    { name: 'Chu Phương Linh', user: 'phuong.linh', k: 5, dept: 'truyen-thong', status: 'ACCEPTED', data: { ...decided('ACCEPT', 'truyen-thong', 3.5), ...notified(3, 'thu.ha') }, interviews: done(tt, 5) },
    { name: 'Giáp Thanh Tuyền', user: 'thanh.tuyen', k: 4, dept: 'nhan-su', status: 'ACCEPTED', data: { ...decided('ACCEPT', 'nhan-su', 4), ...notified(3.8), replyDueAt: endOfVnDay(at(-1, 12)) }, interviews: done(['thao.nguyen', 'board'], 6) },
    { name: 'Quách Tấn Lộc', user: 'tan.loc', k: 4, dept: 'chuyen-mon', status: 'ACCEPTED', data: { ...decided('ACCEPT', 'chuyen-mon', 3.5), ...notified(3.4), ...replied('DECLINE', 2, 'board') }, interviews: done(cm, 5) },
    { name: 'Đào Khánh Vân', user: 'khanh.van', k: 5, dept: 'truyen-thong', status: 'ACCEPTED', data: { ...decided('ACCEPT', 'truyen-thong', 3), ...notified(2, 'thu.ha'), ...replied('JOIN', 1), convertedUserId: u('khanh.van'), convertedAt: ago(3 * HOUR) }, interviews: done(tt, 5) },
    { name: 'Tô Đăng Khôi', user: 'dang.khoi', k: 5, dept: 'chuyen-mon', status: 'WAITLISTED', data: { ...decided('WAITLIST', 'chuyen-mon', 1.5), ...notified(1) }, interviews: done(cm, 4, [['UNSURE', 'Cần thêm thời gian làm quen.'], ['UNSURE', 'Để dự bị.']]) },
    { name: 'Phan Thảo My', user: 'thao.my', k: 5, dept: 'truyen-thong', status: 'REJECTED', data: { ...decided('REJECT', null, 2), ...notified(1) }, interviews: done(tt, 4, [['NO', 'Chưa rảnh trong học kỳ này.'], ['NO', 'Mời đợt sau.']]) },
    { name: 'Nguyễn Tuệ Lâm', user: 'tue.lam', k: 4, dept: 'nhan-su', status: 'WITHDRAWN' },
  ]
}

/** Các bước đi từ "Đơn mới" tới trạng thái hiện tại. */
const STEPS: Record<DemoApplication['status'], DemoApplication['status'][]> = {
  NEW: [],
  REVIEWING: ['REVIEWING'],
  INTERVIEW: ['REVIEWING', 'INTERVIEW'],
  WAITLISTED: ['REVIEWING', 'INTERVIEW', 'WAITLISTED'],
  ACCEPTED: ['REVIEWING', 'INTERVIEW', 'ACCEPTED'],
  REJECTED: ['REVIEWING', 'INTERVIEW', 'REJECTED'],
  WITHDRAWN: ['WITHDRAWN'],
}

async function seedRecruitment() {
  const board = u('board')
  const departments = { connect: Object.values(dept).map((departmentId) => ({ id: departmentId })) }
  const replyDueAt = endOfVnDay(at(13, 12))
  const opensAt = at(-10, 8)
  const round = await db.recruitmentRound.create({
    data: {
      slug: `demo-dot-tuyen-${YEAR}`,
      title: `Đợt tuyển ${YEAR}-${YEAR + 1}`,
      description: 'Không cần biết code, chỉ cần đi đều. Đọc xem tụi mình làm gì rồi chọn ban hợp với bạn.',
      audience: 'Sinh viên UMT, năm nào cũng được.',
      requirements: 'Đi sinh hoạt đều và chịu khó hỏi.',
      status: 'OPEN',
      opensAt,
      closesAt: endOfVnDay(at(9, 12)),
      questions: [
        { id: 'vi-sao', type: 'long_text', label: 'Vì sao bạn muốn vào APC?', required: true, options: [] },
        { id: 'ranh', type: 'multiple_choice', label: 'Bạn rảnh lúc nào?', required: true, allowOther: true, options: [{ id: 'toi', label: 'Tối trong tuần' }, { id: 't7', label: 'Thứ Bảy' }, { id: 'cn', label: 'Chủ Nhật' }] },
        { id: 'tu-tin', type: 'scale', label: 'Bạn tự tin code tới đâu?', required: false, options: [], lowLabel: 'Chưa biết gì cũng không sao', highLabel: 'Làm được sản phẩm' },
        { id: 'da-code', type: 'long_text', label: 'Bạn đã viết code bao giờ chưa? Kể một chút.', required: false, options: [], departmentId: dept['chuyen-mon'] },
        { id: 'link', type: 'link', label: 'Gửi link một thứ bạn từng viết hoặc thiết kế', required: false, options: [], departmentId: dept['truyen-thong'] },
      ],
      interviewQuestions: ['Giới thiệu chút về bạn, năm nay muốn học gì?', 'Ngoài APC, bạn còn ở CLB nào?', 'Bạn tự thấy mình code tới đâu?', '6 tháng tới bạn muốn làm được gì, APC giúp gì được?', 'Theo bạn, một CLB tốt làm việc ra sao?'].map((label, index) => ({ id: `pv-${index + 1}`, label })),
      clubYear: YEAR,
      targetCount: 10,
      interviewFrom: at(-6, 8),
      interviewTo: endOfVnDay(at(10, 12)),
      resultsBy: endOfVnDay(at(11, 12)),
      replyDueAt,
      firstMeetingAt: at(17, 19),
      createdById: board,
      createdAt: later(opensAt, -5 * DAY),
      departments,
    },
  })
  const oldOpensAt = inYear(YEAR - 1, 9, 27, 8)
  const oldRound = await db.recruitmentRound.create({
    data: {
      slug: `demo-dot-tuyen-${YEAR - 1}`,
      title: `Algo Gen, đợt ${YEAR - 1}-${YEAR}`,
      description: 'Đợt tuyển đầu tiên sau khi đổi tên thành APC.',
      status: 'CLOSED',
      opensAt: oldOpensAt,
      closesAt: endOfVnDay(inYear(YEAR - 1, 10, 10)),
      questions: ['Bạn biết APC qua đâu?', 'Một năm tới bạn định học gì?', 'Bạn rảnh lúc nào?', 'Vào APC bạn mong gì?'].map((label, index) => ({ id: `cu-${index + 1}`, type: 'short_text', label, required: false, options: [] })),
      clubYear: YEAR - 1,
      importedStats: { applications: 18, accepted: 18, retentionText: '70%' },
      createdById: board,
      createdAt: oldOpensAt,
      departments,
    },
  })

  for (const [index, app] of applicationList(replyDueAt).entries()) {
    // Hai đơn mới nộp hôm nay; đơn đã mời phỏng vấn thì nộp trước lời mời đầu tiên một ngày.
    const invites = (app.interviews ?? []).flatMap(({ data }) => (data?.invitedAt instanceof Date ? [data.invitedAt.getTime()] : []))
    const invitedAt = invites.length ? new Date(Math.min(...invites)) : ago(18 * HOUR)
    const submittedAt = index < 2 ? ago((index + 1) * 30 * MINUTE) : later(invitedAt, -DAY - index * 7 * MINUTE)
    const notifiedAt = app.data?.resultNotifiedAt instanceof Date ? app.data.resultNotifiedAt : ago(12 * HOUR)
    const stepAt: Record<DemoApplication['status'], Date> = { NEW: submittedAt, REVIEWING: later(submittedAt, 5 * HOUR), INTERVIEW: invitedAt, WAITLISTED: notifiedAt, ACCEPTED: notifiedAt, REJECTED: notifiedAt, WITHDRAWN: notifiedAt }
    const steps = STEPS[app.status]
    const row = await db.membershipApplication.create({
      data: {
        recruitmentRoundId: round.id,
        profileCode: publicCode(),
        applicantName: app.name,
        applicantEmail: mail(app.user),
        studentId: app.name === GUESTS.vinh.name ? GUESTS.vinh.studentId : `${2021 + app.k}${String(601 + index).padStart(4, '0')}`,
        cohort: `Khóa ${app.k}`,
        faculty: 'Công nghệ',
        major: index % 3 === 0 ? 'Quản trị kinh doanh' : 'Công nghệ thông tin',
        phoneNumber: app.name === GUESTS.vinh.name ? GUESTS.vinh.phone : phone(100 + index),
        desiredDepartmentId: app.dept ? dept[app.dept] : null,
        answers: {
          'vi-sao': 'Em xem demo day kỳ trước, muốn tự làm một thứ cho trường dùng thật.',
          ranh: ['toi', 'cn', ...(index % 3 === 0 ? ['other:chiều thứ Tư, sau 15:00'] : [])],
          'tu-tin': (index % 5) + 1,
          ...(app.dept === 'chuyen-mon' ? { 'da-code': 'Em có làm một con bot nhỏ nhắc lịch học cho lớp.' } : {}),
          ...(app.dept === 'truyen-thong' ? { link: `https://example.com/tac-pham/${app.user}` } : {}),
        },
        status: app.status,
        submittedAt,
        updatedAt: stepAt[app.status],
        ...app.data,
      },
    })
    await db.applicationStatusHistory.createMany({
      data: steps.map((toStatus, step) => ({
        applicationId: row.id,
        fromStatus: steps[step - 1] ?? 'NEW',
        toStatus,
        changedById: app.status === 'WITHDRAWN' ? null : board,
        changedAt: stepAt[toStatus],
      })),
    })
    for (const { start, who, votes, online, data } of app.interviews ?? []) {
      await db.interview.create({
        data: {
          applicationId: row.id,
          startAt: start,
          endAt: later(start, 30 * MINUTE),
          mode: online ? 'ONLINE' : 'IN_PERSON',
          location: online ? null : 'Phòng 503',
          onlineUrl: online ? 'https://meet.example.com/phong-van-apc' : null,
          createdById: board,
          ...data,
          assessments: {
            create: who.map((username, seat) => {
              const vote = votes?.[seat]
              return { interviewerId: u(username), ...(vote ? { recommendation: vote[0], comment: vote[1], answers: { 'pv-1': 'Muốn học làm web.', 'pv-4': 'Làm xong một sản phẩm nhỏ.' }, submittedAt: later(start, HOUR) } : {}) }
            }),
          },
        },
      })
    }
    await db.consentRecord.createMany({ data: consent('APPLICATION', row.id, ['RECRUITMENT_PROCESSING'], submittedAt) })
    if (app.data?.source === 'INVITE') {
      await db.recruitmentInvite.create({ data: { recruitmentRoundId: round.id, fullName: app.name, phoneNumber: phone(100 + index), departmentId: app.dept ? dept[app.dept] : null, tokenHash: randomUUID(), expiresAt: round.closesAt, applicationId: row.id, createdById: board, createdAt: later(submittedAt, -HOUR) } })
    }
  }
  await db.recruitmentInvite.create({ data: { recruitmentRoundId: round.id, fullName: 'Thi Hoàng Yến', phoneNumber: phone(140), departmentId: dept['su-kien'], tokenHash: randomUUID(), expiresAt: round.closesAt, createdById: board, createdAt: ago(DAY) } })

  // Một đơn của đợt trước, để khách quen này hiện là từng nộp.
  const oldSent = later(oldOpensAt, 3 * DAY)
  const oldResult = later(oldOpensAt, 20 * DAY)
  const oldApplication = await db.membershipApplication.create({
    data: {
      recruitmentRoundId: oldRound.id, profileCode: publicCode(), applicantName: GUESTS.minhThu.name, applicantEmail: GUESTS.minhThu.email, studentId: GUESTS.minhThu.studentId, cohort: 'Khóa 3', phoneNumber: GUESTS.minhThu.phone, desiredDepartmentId: dept['nhan-su'], answers: {},
      status: 'REJECTED', submittedAt: oldSent, updatedAt: oldResult, decision: 'REJECT', decidedAt: oldResult, decidedById: board, resultNotifiedAt: oldResult, resultNotifiedById: board,
      statusHistories: { create: [{ fromStatus: 'NEW', toStatus: 'REVIEWING', changedById: board, changedAt: later(oldSent, DAY) }, { fromStatus: 'REVIEWING', toStatus: 'REJECTED', changedById: board, changedAt: oldResult }] },
    },
  })
  await db.consentRecord.createMany({ data: consent('APPLICATION', oldApplication.id, ['RECRUITMENT_PROCESSING'], oldSent) })

  const waiting = ['Hoàng Minh Tuấn', 'Lê Thảo Nguyên', 'Đoàn Gia Hân', 'Bành Quốc Việt', 'Tăng Ngọc Diệp', 'Giang Hoài Nam', 'Khổng Tú Anh', 'Lục Bảo Trâm', 'Ninh Đức Thịnh', 'Phí Thu Uyên', 'Thân Nhật Huy', 'Triệu Mỹ Tâm', 'Từ Khải Minh', 'Văn Ngọc Ánh']
  for (const [index, fullName] of waiting.entries()) {
    const createdAt = ago((14 + index) * DAY)
    const reminder = await db.recruitmentReminder.create({ data: { fullName, phoneNumber: phone(500 + index), code: publicCode(), source: index % 2 ? 'Ngày hội CLB' : 'Trang Gia nhập', contactedAt: index === 1 || index === 2 ? ago(2 * HOUR) : null, createdAt } })
    await db.consentRecord.createMany({ data: consent('RECRUITMENT_REMINDER', reminder.id, ['RECRUITMENT_REMINDER'], createdAt) })
  }
  return round.id
}

// ─── Người quanh CLB ─────────────────────────────────────────────────────────

async function seedContacts(roundId: string) {
  const board = u('board')
  const guest = ({ name, email, phone: phoneNumber, school, className }: Guest) => ({ fullName: name, email, phoneNumber: phoneNumber ?? null, affiliation: school ?? `UMT, ${className}`, groups: ['GUEST' as const], keeperId: u('thao.nguyen'), keep: true })
  const school = (fullName: string, affiliation: string, keeperId: string, joined: [string, string][]) => ({ fullName, affiliation, keeperId, joined, groups: ['PARTNER' as const], partnerKind: 'SCHOOL' as const })
  const first = { cohort: 'Khóa 1', groups: ['ALUMNI' as const] }
  const list: (Prisma.ContactUncheckedCreateInput & { keep?: boolean; joined?: [string, string][] })[] = [
    {
      ...first, fullName: ALUMNUS.name, groups: ['ALUMNI', 'PARTNER'], partnerKind: 'SPEAKER', userId: u(ALUMNUS.username), graduatedYear: YEAR, pastRole: 'Ban Chuyên môn, đứng lớp 4 buổi', currentJob: 'Kỹ sư dữ liệu', currentCity: 'TP.HCM', affiliation: 'Cựu thành viên, kỹ sư dữ liệu',
      helpWith: ['TALK', 'MENTOR'], answeredAt: ago(150 * DAY), note: 'Đã về nói 2 buổi, rảnh cuối tuần.', keeperId: u('ngoc.vy'), joined: [['chatbot', 'Diễn giả'], ['python', 'Đứng lớp']],
    },
    { ...first, fullName: 'Đỗ Minh Quang', email: mail('minh.quang.cuu'), phoneNumber: phone(411), major: 'Kỹ thuật phần mềm', graduatedYear: YEAR, pastRole: 'Ban Chuyên môn, làm UMTOJ', currentJob: 'Lập trình viên web', helpWith: ['MENTOR'], keeperId: u('gia.long'), keep: true },
    { ...first, fullName: 'Vương Khả Di', email: mail('kha.di'), phoneNumber: phone(412), major: 'Kỹ thuật phần mềm', graduatedYear: YEAR, pastRole: `Trưởng ban Sự kiện ${YEAR - 1}-${YEAR}`, keeperId: u('ngoc.vy'), doNotContactAt: ago(40 * DAY) },
    { ...first, fullName: 'Tạ Bích Ngọc', phoneNumber: phone(413), major: 'Khoa học dữ liệu', graduatedYear: YEAR - 1, pastRole: 'Chủ nhiệm đầu tiên', keeperId: board },
    { ...first, fullName: 'Lại Hoàng Vũ', phoneNumber: phone(414), major: 'Kỹ thuật phần mềm', graduatedYear: YEAR - 1, pastRole: 'Phó Chủ nhiệm thường trực, giờ là cố vấn', helpWith: ['TALK', 'JUDGE'], keeperId: board, keep: true },
    { ...first, fullName: 'Hàn Thục Quyên', phoneNumber: phone(415), major: 'Khoa học dữ liệu', graduatedYear: YEAR - 1, pastRole: 'Phó Chủ nhiệm chuyên môn', keeperId: board },
    guest(GUESTS.phuoc),
    { ...guest(GUESTS.tung), invitedAt: ago(4 * DAY), invitedRoundId: roundId },
    { ...guest(GUESTS.minhThu), note: 'Từng nộp đợt trước.' },
    { fullName: 'Đặng Thùy Trâm', groups: ['PARTNER'], partnerKind: 'SPEAKER', email: mail('thuy.tram'), phoneNumber: phone(420), affiliation: 'Trưởng nhóm tuyển thực tập', helpWith: ['TALK'], note: 'Rảnh tối thứ Ba, thứ Năm. Nhớ gửi thư cảm ơn sau buổi.', keeperId: u('minh.anh'), joined: [['thuc-tap', 'Diễn giả']] },
    { fullName: 'Quán cà phê Góc Sân', groups: ['PARTNER'], partnerKind: 'OUTSIDE', phoneNumber: phone(421), affiliation: 'Mời nước, cho mượn chỗ', keeperId: u('mai.chi'), joined: [['workshop-git', 'Đồng hành'], ['ca-phe', 'Cho mượn chỗ']] },
    { fullName: 'Công ty Dữ liệu Xanh', groups: ['PARTNER'], partnerKind: 'OUTSIDE', email: mail('lien.he'), affiliation: 'Tài trợ giải thưởng', keeperId: u('ngoc.vy'), joined: [['contest-1', 'Tài trợ giải thưởng']] },
    school('Khoa Công nghệ', 'Duyệt kế hoạch, đứng tên tờ trình', board, [['workshop-git', 'Duyệt kế hoạch']]),
    school('Phòng Công tác sinh viên', 'Đăng ký hoạt động, nhận báo cáo', u('ngoc.vy'), [['contest-1', 'Nhận báo cáo']]),
    school('Phòng Quản trị cơ sở vật chất', 'Cấp phòng', u('ngoc.vy'), [['workshop-git', 'Cấp phòng 502']]),
    school('Phòng Công nghệ thông tin', 'Phòng máy, mạng', u('gia.long'), [['contest-1', 'Phòng máy 501']]),
    school('Phòng Tuyển sinh và Truyền thông', 'Đăng tin giúp', u('minh.anh'), []),
  ]
  const contacts: Record<string, string> = {}
  for (const { keep, joined, ...fields } of list) {
    const row = await db.contact.create({ data: fields })
    contacts[row.fullName] = row.id
    if (joined) await db.eventContact.createMany({ data: joined.map(([key, part]) => ({ eventId: e(key), contactId: row.id, part })) })
    if (keep) await db.consentRecord.createMany({ data: consent('CONTACT', row.id, ['CONTACT_KEEP']).map((record) => ({ ...record, askedById: fields.keeperId ?? null, askedAt: ago(20 * DAY), evidence: 'Hỏi qua Zalo' })) })
  }
  // Trên trang Gương mặt: một cựu thành viên đã đồng ý, ba người còn chờ trả lời.
  await db.faceCard.createMany({
    data: [
      { userId: u(ALUMNUS.username), order: 0, invitedAt: ago(100 * DAY), answeredAt: ago(99 * DAY) },
      ...['Tạ Bích Ngọc', 'Lại Hoàng Vũ', 'Hàn Thục Quyên'].map((name, index) => ({ contactId: need(contacts, name), order: index + 1, invitedAt: ago(8 * DAY) })),
    ],
  })
}

// ─── Bài viết, dự án, Bảng tin ───────────────────────────────────────────────

/** Bài dài có đủ kiểu định dạng, để xem trang đọc bài. */
const contestStory = (photo: string | null) => `## Lần đầu đi thi *cũng không sao đâu*

Có bạn đã quen thi từ cấp ba, có bạn lần đầu ngồi viết code khi đồng hồ đếm ngược. Mọi người thi cá nhân, mỗi bạn tự làm bài của mình. Sau hai vòng thi, tụi mình tổng hợp lại ba điều mà bạn nào lần đầu đi thi cũng nên biết trước.
${photo ? `\n![Thi xong, cả nhóm ngồi lại kể nhau nghe bài nào khó.](${photo})\n` : ''}
## Ba điều *bạn nên biết*

1. **Bạn nên nắm rõ chỗ lưu bài trước khi bắt đầu.** Máy ở phòng thi chạy Linux. Khi vào phòng, bạn sẽ được hướng dẫn chỗ lưu code và cách chạy thử trước khi bắt đầu tính giờ.
2. **Bạn không cần làm hết cả bài mới có điểm.** Mỗi bài đều chia thành nhiều phần. Khi làm được phần dễ, bạn vẫn có điểm cho phần đó nên bạn cứ làm, đừng bỏ trống nhé.
3. **Bạn nên để ý thời gian và đừng vội ra sớm.** Sau ba phần tư thời gian, bạn có thể nộp bài và ra sớm. Tuy vậy, nếu vẫn còn giờ thì bạn nên dành chút thời gian soát lại bài.

Đề thi và lời giải nằm trong mục Tài liệu dành cho thành viên. Hẹn bạn ở cuộc thi sau.`

async function seedPosts() {
  const published = (publishedAt: Date, by: string) => ({ status: 'PUBLISHED' as const, publishedAt, createdAt: publishedAt, publishedById: u(by) })
  const photo = (name: string) => storePhoto(`photos/${name}.jpg`, 'CONTENT_IMAGE')
  type Row = { key: string; title: string; category: string; author: string; summary: string; content: string; data: Partial<Prisma.PostUncheckedCreateInput> }
  const list: Row[] = [
    { key: 'mo-don', title: `Mở đơn vào APC ${YEAR}-${YEAR + 1}`, category: 'Tin CLB', author: 'minh.anh', summary: 'Không cần biết code, chỉ cần đi đều. Đọc xem tụi mình làm gì và vào ban nào.', content: 'Tụi mình đang nhận đơn vào CLB.\n\nBạn điền chừng ba phút, không cần biết code trước. Bốn ban đang chờ bạn: Chuyên môn, Truyền thông, Sự kiện và Nhân sự.\n\nNộp xong bạn có một mã để tự xem đơn tới đâu.', data: { ...published(ago(7 * DAY), 'minh.anh'), pinnedAt: ago(7 * DAY), thumbnailUrl: await photo('teamwork') } },
    { key: 'on-olympic', title: 'Ôn Olympic Tin cuối năm: tìm đội ở đâu', category: 'Tin CLB', author: 'thanh.dat', summary: 'Chưa có đội cũng tới được, tụi mình ghép ngay tại chỗ.', content: 'Buổi ôn dành cho cả bạn mới. Ai chưa có đội thì tới sớm 15 phút, tụi mình ghép.', data: { ...published(ago(3 * DAY), 'minh.anh'), thumbnailUrl: await photo('training') } },
    { key: 'seminar-ml', title: 'Seminar Machine Learning: 24 bạn và ba câu hỏi khó', category: 'Chuyên môn', author: 'ngoc.vy', summary: 'Vì sao mô hình đoán sai, và ba câu cả phòng cùng nghĩ.', content: 'Buổi tối bắt đầu bằng một đường thẳng và kết thúc bằng ba câu hỏi chưa ai trả lời trọn.\n\nCảm ơn 24 bạn đã ở lại tới cuối.', data: { ...published(ago(8 * DAY), 'minh.anh'), eventId: e('seminar-ml'), thumbnailUrl: await photo('techtalk') } },
    { key: 'ngay-hoi', title: `Nhìn lại Ngày hội CLB ${YEAR}`, category: 'Chia sẻ', author: 'mai.chi', summary: 'Một gian hàng nhỏ, một trò gỡ lỗi và rất nhiều kẹo.', content: 'Tụi mình đặt một đoạn code sai lên bàn và mời mọi người sửa. Ai sửa được thì lấy kẹo.', data: { ...published(ago(12 * DAY), 'minh.anh'), eventId: e('ngay-hoi'), thumbnailUrl: await photo('hackathon') } },
    { key: 'techgen', title: `UMT TechGen ${YEAR}: hơn 500 bạn, một hệ thống chấm`, category: 'Chuyên môn', author: 'gia.long', summary: 'Từ tháng 12 tới tháng 5, tụi mình lo máy chấm cho cả cuộc thi.', content: 'Hơn 500 bạn cấp ba nộp bài cùng lúc. Đây là chuyện tụi mình đã chuẩn bị ra sao.', data: { ...published(inYear(YEAR - 1, 5, 20, 9), 'board'), eventId: e('techgen'), thumbnailUrl: await photo('contest') } },
    { key: 'contest-1', title: 'APC Contest 1: ba điều nên biết khi lần đầu đi thi', category: 'Chuyên môn', author: 'nhat.quang', summary: 'Đọc đề hết một lượt, nộp sớm, và đừng sợ điểm từng phần.', content: contestStory(await photo('teamwork')), data: { ...published(inYear(YEAR - 1, 2, 12, 9), 'board'), eventId: e('contest-1'), thumbnailUrl: await photo('award') } },
    { key: 'ca-phe', title: 'Cà phê cuối năm: hỏi gì anh chị khóa trước', category: 'Chia sẻ', author: 'mai.chi', summary: 'Mười câu tụi mình gom được từ nhóm lớp.', content: 'Lương thử việc bao nhiêu, có nên học cao học, và tám câu nữa.', data: { submittedAt: ago(DAY) } },
    { key: 'meo-umtoj', title: 'Mẹo luyện bài trên UMTOJ cho người mới', category: 'Chuyên môn', author: 'gia.long', summary: 'Chọn bài vừa sức và đọc lỗi cho đúng.', content: 'Bắt đầu từ nhóm bài một sao, làm đều mỗi ngày một bài.', data: { submittedAt: ago(2 * DAY) } },
    { key: 'workshop-git', title: 'Workshop Git thứ Sáu: mang gì theo', category: 'Tin CLB', author: 'minh.anh', summary: 'Laptop, dây sạc và một tài khoản GitHub.', content: 'Cài Git trước ở nhà thì tới lớp vào bài luôn.', data: {} },
    { key: 'ngay-hoi-cu', title: 'Nhìn lại Ngày hội CLB (bản nháp cũ)', category: 'Chia sẻ', author: 'mai.chi', summary: 'Bản viết đầu, đã có bài khác thay.', content: 'Bản viết đầu.', data: { status: 'ARCHIVED', archivedAt: ago(4 * DAY) } },
    { key: 'nghi-tet', title: 'Phòng CLB nghỉ Tết từ 25 tháng Chạp', category: 'Tin CLB', author: 'board', summary: 'Mở lại mùng 10. Cần mượn thiết bị thì nhắn Ban Chuyên môn trước nhé.', content: 'Phòng CLB nghỉ từ 25 tháng Chạp và mở lại mùng 10 tháng Giêng. Cần mượn thiết bị trong dịp nghỉ thì nhắn Ban Chuyên môn trước nhé.', data: { ...published(ago(2 * HOUR), 'board'), scope: 'INTERNAL', audience: 'ALL' } },
  ]
  const lastEdit = ({ publishedAt, submittedAt, archivedAt }: Row['data']) => [archivedAt, submittedAt, publishedAt].find((value) => value instanceof Date) ?? ago(3 * HOUR)
  const posts: Record<string, string> = {}
  for (const { key, author, data, ...fields } of list) {
    const authorDept = PEOPLE.find((person) => person.username === author)!.dept
    posts[key] = (await db.post.create({ data: { ...fields, slug: `demo-${key}`, authorId: u(author), departmentId: dept[authorDept], createdAt: ago(4 * DAY), updatedAt: lastEdit(data), ...data } })).id
  }
  return posts
}

async function seedProjects() {
  type Member = { who: string; part: string; done?: string[] } & Partial<Pick<Prisma.ProjectMemberCreateManyInput, 'since' | 'leftAt' | 'isMentor'>>
  type Row = { key: string; title: string; summary: string; stage: 'BUILDING' | 'COMING_SOON' | 'RUNNING' | 'DONE'; problem: string; tech: string[]; features: [string, string][]; members: Member[]; data?: Partial<Prisma.ProjectUncheckedCreateInput> }
  const list: Row[] = [
    {
      key: 'umtoj', title: 'UMTOJ', stage: 'RUNNING', summary: 'Máy chấm bài lập trình của Khoa Công nghệ, nộp code là có điểm.', tech: ['React', 'Node.js', 'PostgreSQL', 'Docker'],
      problem: 'Trước đây chấm bài bằng tay mất cả buổi tối, cả tuần mới có điểm. Giờ bạn nộp code, vài giây sau biết đúng sai ở đâu, sửa liền rồi luyện tiếp.',
      features: [['Chấm từng phần', 'Làm tới đâu ăn điểm tới đó'], ['Bảng điểm', 'Xem được trên điện thoại'], ['Kho đề', 'Xếp theo độ khó']],
      members: [
        { who: 'gia.long', part: 'Máy chấm bài', done: ['Chấm từng phần', 'Chạy thử Python'], since: inYear(YEAR - 1, 9, 10) },
        { who: 'gia.minh', part: 'Giao diện web', done: ['Bảng điểm trên điện thoại'], since: inYear(YEAR - 1, 3, 1) },
        { who: 'hoang.nam', part: 'Bộ đề và sửa lỗi', since: ago(35 * DAY) },
        { who: 'hoang.son', part: 'Bảng điểm', since: inYear(YEAR - 1, 9, 10), leftAt: ago(55 * DAY) },
        { who: ALUMNUS.username, part: 'Kèm cả nhóm', isMentor: true, since: ago(40 * DAY) },
      ],
      data: { projectUrl: 'https://example.com/umtoj', thumbnailUrl: await storePhoto('06-umt-online-judge.jpg', 'CONTENT_IMAGE'), internal: { repository: 'https://example.com/ma/umtoj', host: 'Máy chủ của trường', keeperId: u('gia.long'), backupKeeperId: null, domainExpiresAt: inYear(YEAR, 8, 15).toISOString(), backupNote: 'Mỗi đêm lúc 02:00', setupGuideUrl: null } },
    },
    {
      key: 'portal', title: 'APC Portal', stage: 'COMING_SOON', summary: 'Cổng của CLB: nộp đơn, giữ chỗ, điểm danh, giấy xác nhận.', tech: ['React', 'TypeScript', 'Fastify', 'PostgreSQL'],
      problem: 'Giấy tờ, danh sách và đơn tuyển nằm rải nhiều nơi, Portal gom về một chỗ để ai cũng tự xem phần của mình.',
      features: [['Nộp đơn vào CLB', 'Điền chừng 3 phút, tự xem đơn tới đâu'], ['Giữ chỗ, quét mã', 'Tới buổi chỉ cần giơ điện thoại'], ['Bảng tin trong nhà', 'Thả tim, bình luận, rủ nhau đi'], ['Giấy xác nhận', 'Xong buổi là tải được']],
      members: [{ who: 'board', part: 'Email và máy chủ' }, { who: 'nhat.quang', part: 'Đăng nhập, phân quyền' }, { who: 'gia.minh', part: 'Tuyển thành viên' }, { who: 'bao.long', part: 'Sự kiện' }, { who: 'minh.anh', part: 'Tin tức, thiết kế' }, { who: 'nhat.linh', part: 'Số liệu' }, { who: 'ngoc.vy', part: 'Kiểm thử, nội dung' }],
      data: { stageNote: `Mở cửa tháng 1/${YEAR + 1}`, thumbnailUrl: await storePhoto('07-apc-event-manager.jpg', 'CONTENT_IMAGE') },
    },
    { key: 'chatbot', title: 'Chatbot học vụ', stage: 'BUILDING', summary: 'Hỏi quy chế, học vụ của Khoa, có câu trả lời ngay.', problem: 'Quy chế dài, câu hỏi thì lặp lại mỗi kỳ. Chatbot tìm đúng đoạn cần đọc.', tech: ['Python', 'FastAPI'], features: [['Có dẫn nguồn', 'Trả lời kèm điều khoản gốc']], members: [{ who: 'hoang.nam', part: 'Dữ liệu và câu trả lời' }, { who: 'khoi.nguyen', part: 'Giao diện chat' }] },
    { key: 'techgen', title: 'Hệ thống thi UMT TechGen', stage: 'DONE', summary: 'Hơn 500 bạn tham dự, tụi mình vận hành từ đầu tới cuối.', problem: 'Cuộc thi cần một chỗ thi online chịu được vài trăm bạn cùng lúc.', tech: ['React', 'Docker'], features: [['Thi cùng lúc', 'Hơn 500 bạn trong một buổi']], members: [{ who: 'gia.long', part: 'Hệ thống chấm' }, { who: 'hoang.son', part: 'Trang thí sinh' }], data: { type: 'PRODUCT' } },
    { key: 'nhac-lich', title: 'Bot nhắc lịch sinh hoạt', stage: 'BUILDING', summary: 'Nhắc lịch vào nhóm trước buổi một ngày.', problem: 'Ai cũng có lúc quên lịch.', tech: ['Node.js'], features: [], members: [{ who: 'gia.huy', part: 'Làm một mình, đang tìm bạn' }], data: { status: 'DRAFT', publishedAt: null } },
  ]
  const projects: Record<string, string> = {}
  for (const [order, { key, tech, features, members, data, ...fields }] of list.entries()) {
    const row = await db.project.create({
      data: {
        ...fields,
        slug: `demo-${key}`,
        description: fields.problem,
        technologies: tech,
        features: features.map(([title, text]) => ({ title, text })),
        order,
        status: 'PUBLISHED',
        publishedAt: ago((60 + order) * DAY),
        departmentId: dept['chuyen-mon'],
        createdById: u('board'),
        ...data,
        members: { create: members.map(({ who, done, ...member }) => ({ ...member, userId: u(who), doneItems: done ?? [] })) },
      },
    })
    projects[key] = row.id
  }
  const umtoj = need(projects, 'umtoj')
  await db.projectMilestone.createMany({
    data: [
      { title: 'Chạy cho cả CLB', date: inYear(YEAR, 10, 15), doneAt: inYear(YEAR, 10, 15) },
      { title: 'Chấm thêm Python', date: at(20, 12) },
      { title: 'Sơ loại APC Contest', date: inYear(YEAR, 3, 27) },
      { title: 'Chung kết tại trường', date: inYear(YEAR, 4, 17) },
      { title: 'Demo Day', date: inYear(YEAR, 7, 10) },
    ].map((milestone) => ({ ...milestone, projectId: umtoj })),
  })
  await db.projectLog.createMany({
    data: [
      { authorId: u('hoang.nam'), createdAt: ago(3 * DAY), body: 'Sửa xong lỗi nộp bài bị treo khi code chạy quá lâu.' },
      { authorId: u('gia.minh'), createdAt: ago(10 * DAY), body: 'Bảng điểm xem được trên điện thoại.' },
      { authorId: u('gia.long'), createdAt: ago(17 * DAY), body: 'Máy chấm chạy thử Python, còn chậm với bài lớn.' },
    ].map((log) => ({ ...log, projectId: umtoj })),
  })
  return projects
}

async function seedFeed(posts: Record<string, string>) {
  const team = (code: Dept) => ({ audience: 'DEPARTMENT' as const, departmentId: dept[code] })
  type Comment = { who: string; body: string; minutes: number; reply?: string; hidden?: boolean }
  const list: { author: string; hours: number; body: string; likes: string[]; comments?: Comment[]; data?: Partial<Prisma.FeedPostUncheckedCreateInput> }[] = [
    { author: 'board', hours: 2, body: 'Phòng CLB nghỉ Tết từ 25 tháng Chạp, mở lại mùng 10. Cần mượn thiết bị thì nhắn Ban Chuyên môn trước nhé.', likes: ['thu.ha', 'gia.minh'], data: { pinned: true } },
    { author: 'board', hours: 2.2, body: 'Ôn Olympic Tin cuối năm còn 18 chỗ nha. Ai mới cũng theo được, nhớ mang laptop.', likes: some(14, ['board']), comments: [{ who: 'thanh.dat', body: 'Ban mình lo poster nhé, tối nay có bản nháp.', minutes: 60, reply: 'Cảm ơn Đạt, cần ảnh năm ngoái thì nhắn mình.' }, { who: 'gia.minh', body: 'Năm nhất tham gia được không anh chị?', minutes: 45 }], data: { eventId: e('on-olympic'), imageFileId: await storePhoto('photos/training.jpg', 'FEED_IMAGE') } },
    { author: 'minh.anh', hours: 7 * 24, body: 'Tụi mình mở đơn rồi. Bạn nào có bạn bè muốn vào thì gửi link giúp nhé.', likes: some(9, ['minh.anh']), data: { newsPostId: need(posts, 'mo-don') } },
    { author: 'minh.anh', hours: 5, body: 'Poster Ôn Olympic Tin cuối năm, bản nháp đây. Góp ý giúp mình trước 20:00 tối nay nhé.', likes: ['mai.chi', 'thanh.dat'], comments: [{ who: 'mai.chi', body: 'Chữ ngày giờ nên to hơn một chút chị ơi.', minutes: 20 }, { who: 'thanh.dat', body: 'Mình gửi nhầm ảnh, bỏ qua giúp mình nha.', minutes: 90, hidden: true }], data: team('truyen-thong') },
    { author: 'minh.anh', hours: 26, body: 'Lịch đăng fanpage tuần này: ngày mai ảnh buổi Tech talk, ngày mốt nhá hàng Workshop Git.', likes: ['mai.chi'], data: team('truyen-thong') },
    { author: 'gia.long', hours: 30, body: 'Tuần này ai rảnh thì vào giải thử ba bài mới trên UMTOJ, báo lỗi đề giúp mình.', likes: ['gia.minh', 'hoang.nam', 'bao.long'], data: team('chuyen-mon') },
  ]
  for (const { author, hours, body, likes, comments, data } of list) {
    const post = await db.feedPost.create({ data: { authorId: u(author), audience: 'ALL', body, createdAt: ago(hours * HOUR), ...data } })
    await db.feedLike.createMany({ data: likes.map((username) => ({ postId: post.id, userId: u(username) })) })
    for (const { who, body: text, minutes, reply, hidden } of comments ?? []) {
      const comment = await db.feedComment.create({ data: { postId: post.id, authorId: u(who), body: text, createdAt: ago(minutes * MINUTE), ...(hidden ? { status: 'HIDDEN' as const, hiddenById: u(author) } : {}) } })
      if (reply) await db.feedComment.create({ data: { postId: post.id, parentId: comment.id, authorId: u(author), body: reply, createdAt: ago((minutes - 10) * MINUTE) } })
    }
  }
}

// ─── Tài liệu ────────────────────────────────────────────────────────────────

async function seedDocuments(projects: Record<string, string>) {
  /** Mỗi bản: ai đưa lên, cách đây mấy ngày, bản này sửa gì. */
  type Version = [string, number, string?]
  const list: { title: string; category: string; versions: Version[]; data?: Partial<Prisma.DocumentUncheckedCreateInput> }[] = [
    { title: 'Điều lệ CLB', category: 'Biên bản và văn bản', versions: [['ngoc.vy', 65]] },
    { title: 'Quy chế hoạt động', category: 'Biên bản và văn bản', versions: [['ngoc.vy', 40], ['ngoc.vy', 10, 'Thêm mục cựu thành viên']] },
    { title: 'Biên bản họp đầu học kỳ', category: 'Biên bản và văn bản', versions: [['thao.nguyen', 78]], data: { allowedRoles: ['BOARD'] } },
    { title: 'Kế hoạch APC Contest', category: 'Biên bản và văn bản', versions: [['gia.long', 30], ['gia.long', 12]], data: { eventId: e('contest-2') } },
    { title: `Kế hoạch năm học ${YEAR}-${YEAR + 1}`, category: 'Biên bản và văn bản', versions: [['board', 54]] },
    { title: `Kế hoạch năm học ${YEAR - 1}-${YEAR}`, category: 'Biên bản và văn bản', versions: [['board', 400]] },
    { title: `Báo cáo tổng kết năm học ${YEAR - 1}-${YEAR}`, category: 'Biên bản và văn bản', versions: [['board', 60]] },
    { title: `Tờ trình công nhận Ban Chủ nhiệm ${YEAR - 1}-${YEAR}`, category: 'Biên bản và văn bản', versions: [['board', 395]], data: { allowedRoles: ['BOARD'] } },
    { title: 'Quy trình tổ chức sự kiện', category: 'Quy trình', versions: [['minh.anh', 37], ['gia.long', 20, 'Thêm hạn nộp giấy'], ['ngoc.vy', 2, 'Thêm bước mượn phòng']] },
    { title: 'Phiếu đăng ký phòng', category: 'Mẫu giấy tờ', versions: [['thao.nguyen', 4]] },
    { title: 'Danh sách tham dự', category: 'Mẫu giấy tờ', versions: [['minh.anh', 17]] },
    { title: 'Báo cáo sau buổi', category: 'Mẫu giấy tờ', versions: [['minh.anh', 17]] },
    { title: 'Đề APC Contest 1', category: 'Đề và lời giải', versions: [], data: { linkUrl: 'https://example.com/umtoj/contest-1', createdById: u('gia.long'), createdAt: inYear(YEAR - 1, 2, 8), eventId: e('contest-1') } },
    { title: 'Lời giải APC Contest 1', category: 'Đề và lời giải', versions: [['gia.long', 300]], data: { eventId: e('contest-1') } },
    { title: 'Slide Git buổi 1', category: 'Slide buổi học', versions: [['gia.long', 5], ['gia.long', 1, 'Thêm phần gỡ xung đột']], data: { eventId: e('workshop-git') } },
    { title: 'Slide React buổi 1', category: 'Slide buổi học', versions: [['gia.long', 6]], data: { eventId: e('react-1') } },
    { title: 'Slide Seminar Machine Learning', category: 'Slide buổi học', versions: [['ngoc.vy', 9]], data: { eventId: e('seminar-ml') } },
    { title: 'Hướng dẫn chạy UMTOJ ở máy mình', category: 'Quy trình', versions: [['gia.long', 25]], data: { projectId: need(projects, 'umtoj'), scope: 'DEPARTMENT', departmentId: dept['chuyen-mon'] } },
    { title: 'Bộ nhận diện APC', category: 'Truyền thông', versions: [['minh.anh', 90], ['minh.anh', 40], ['minh.anh', 12]] },
    { title: 'Kịch bản MC Tech talk', category: 'Truyền thông', versions: [['minh.anh', 0]], data: { scope: 'DEPARTMENT', departmentId: dept['truyen-thong'], eventId: e('thuc-tap') } },
    { title: 'Slide Git bản nháp', category: 'Slide buổi học', versions: [['gia.long', 25]], data: { status: 'ARCHIVED', archivedAt: ago(17 * DAY), archivedById: u('gia.long') } },
    { title: 'Kịch bản MC cũ', category: 'Truyền thông', versions: [['minh.anh', 30]], data: { status: 'ARCHIVED', archivedAt: ago(4 * DAY), archivedById: u('ngoc.vy') } },
  ]
  const documents: Record<string, string> = {}
  for (const [index, { title, category, versions, data }] of list.entries()) {
    const rows: Prisma.DocumentVersionUncheckedCreateWithoutDocumentInput[] = []
    for (const [version, [who, days, note]] of versions.entries()) {
      const storedFileId = await storeFile(`tai-lieu-${index + 1}-v${version + 1}.pdf`, pdf(`${title}, ban ${version + 1}`), 'application/pdf', 'DOCUMENT', u(who))
      rows.push({ versionNumber: version + 1, storedFileId, uploadedById: u(who), note: note ?? null, createdAt: ago(days * DAY) })
    }
    const first = versions[0]
    const last = versions.at(-1)
    documents[title] = (await db.document.create({
      data: { title, category, scope: 'CLUB', createdById: u(first?.[0] ?? 'board'), createdAt: ago((first?.[1] ?? 0) * DAY), ...data, updatedAt: last ? ago(last[1] * DAY) : (data?.createdAt ?? ago(0)), versions: { create: rows } },
    })).id
  }
  return documents
}

// ─── Năm học, bàn giao ───────────────────────────────────────────────────────

async function seedYears(roundId: string, projects: Record<string, string>, documents: Record<string, string>) {
  const board = u('board')
  const closed = (year: number) => ({ status: 'CLOSED' as const, closedAt: endOfVnDay(`${year + 1}-10-30`), lockedAt: endOfVnDay(`${year + 1}-10-30`) })
  const years: Omit<Prisma.ClubYearUncheckedCreateInput, 'programs' | 'officers' | 'members' | 'reports' | 'reviews' | 'handover'>[] = [
    { startYear: YEAR - 3, ...closed(YEAR - 3), isManual: true, tag: 'GDSC-UMT', headline: `Mọi chuyện bắt đầu từ tháng 9/${YEAR - 3}.`, highlights: [{ title: '17 bạn đầu tiên' }], manualStats: { members: '17', accepted: '17' } },
    { startYear: YEAR - 2, ...closed(YEAR - 2), isManual: true, tag: 'GDSC-UMT', headline: 'Một cái tên mới đang tới.', highlights: [{ title: '2 giải Olympic Tin' }], note: `Tạm ngừng 01 tới 08/${YEAR - 1}`, manualStats: { programs: '2' } },
    {
      startYear: YEAR - 1, ...closed(YEAR - 1), tag: 'Đổi tên thành APC', headline: `UMT TechGen ${YEAR}: hơn 500 bạn tham dự.`,
      highlights: [{ title: 'Seminar Beyond Code', text: '35 bạn tới nghe' }, { title: 'APC Contest 1', text: '22 bạn, hai vòng' }, { title: 'APC Bonding', text: '20 bạn, buổi gặp đầu tiên' }, { title: 'Ôn Olympic Tin', text: '12 bạn, học cuối tuần' }],
      planDocumentId: need(documents, `Kế hoạch năm học ${YEAR - 1}-${YEAR}`), manualStats: { visits: 'Hơn 620, có TechGen 500' }, finalStats: { members: 31, programs: 7, applications: 18, accepted: 18, posts: 19 },
    },
    {
      startYear: YEAR, status: 'RUNNING', tag: 'Đang chạy', headline: `APC Portal mở cửa tháng 1/${YEAR + 1}.`,
      highlights: [{ title: 'Hội xuân, tháng 1', text: 'Đoán kết quả đoạn code, nhận lì xì' }, { title: 'APC Contest 2, tháng 4', text: 'Sơ loại online, chung kết tại trường' }, { title: 'Demo Day, tháng 7', text: 'Các nhóm khoe sản phẩm' }],
      targetPrograms: 11, targetVisits: 200, targetMembers: 20, targetPosts: 40, advisors: 'Lại Hoàng Vũ', planDocumentId: need(documents, `Kế hoạch năm học ${YEAR}-${YEAR + 1}`), semester2StartsAt: inYear(YEAR, 1, 4), semester3StartsAt: inYear(YEAR, 5, 10),
    },
    { startYear: YEAR + 1, status: 'PLANNED' },
  ]
  // Chỉ một năm được chạy, nên khép hết trước khi mở năm này.
  await db.clubYear.updateMany({ where: { status: 'RUNNING' }, data: { status: 'CLOSED' } })
  for (const { startYear, ...fields } of years) await db.clubYear.upsert({ where: { startYear }, update: fields, create: { ...fields, startYear } })

  const officers = PEOPLE.filter((person) => person.position)
  const officer = (year: number, position: OfficerPosition, fullName: string, extra: { userId?: string; departmentId?: string } = {}) => ({ year, position, fullName, ...extra, startsAt: vnDate(year, 11, 1), endsAt: endOfVnDay(`${year + 1}-10-31`) })
  await db.clubYearOfficer.createMany({
    data: [
      ...officers.map((person) => officer(YEAR, person.position!, person.name, { userId: u(person.username), ...(person.position === 'DEPARTMENT_HEAD' ? { departmentId: dept[person.dept] } : {}) })),
      ...officers.slice(0, 3).map((person) => officer(YEAR - 1, person.position!, person.name, { userId: u(person.username) })),
      officer(YEAR - 1, 'DEPARTMENT_HEAD', 'Bùi Thảo Nguyên', { userId: u('thao.nguyen'), departmentId: dept['nhan-su'] }),
      officer(YEAR - 1, 'DEPARTMENT_HEAD', 'Vương Khả Di', { departmentId: dept['su-kien'] }),
      officer(YEAR - 3, 'CHAIR', 'Tạ Bích Ngọc'),
      officer(YEAR - 3, 'VICE_STANDING', 'Lại Hoàng Vũ'),
      officer(YEAR - 3, 'VICE_ACADEMIC', 'Hàn Thục Quyên'),
    ],
  })
  await db.clubYearMember.createMany({
    data: [
      ...PEOPLE.map((person) => ({ year: YEAR, userId: u(person.username), departmentId: dept[person.dept] })),
      ...PEOPLE.filter((person) => person.k < 5).map((person) => ({ year: YEAR - 1, userId: u(person.username), departmentId: dept[person.dept] })),
      { year: YEAR - 1, userId: u(ALUMNUS.username), departmentId: dept['chuyen-mon'] },
      { year: YEAR - 2, userId: u('gia.long'), departmentId: dept['chuyen-mon'] },
    ],
  })

  type Program = Omit<Prisma.YearProgramCreateManyInput, 'year' | 'month'> & { year?: number; m: number }
  const extra = (key: string, title: string, who: string, done = false): Program => ({ m: vnNow.getUTCMonth() + 1, title, inPlan: false, ownerId: u(who), eventId: e(key), status: done ? 'DONE' : 'PLANNED' })
  const old = (m: number, title: string, dateLabel: string, data: Partial<Program> = {}): Program => ({ year: YEAR - 1, m, title, dateLabel, status: 'DONE', ...data })
  const programs: Program[] = [
    { m: 10, title: 'APC Portal', description: `Làm tới tháng 12, chạy từ 01/${YEAR + 1}`, ownerId: board, projectId: need(projects, 'portal') },
    { m: 11, title: 'Tuyển thành viên', description: 'Chỉ tiêu 10 bạn', ownerId: board, recruitmentRoundId: roundId },
    { m: 12, title: `Tổng kết ${YEAR - 1}-${YEAR} và gắn kết`, description: 'Sau đợt tuyển', ownerId: u('thu.ha') },
    { m: 12, title: 'Training thành viên mới', description: 'Sau đợt tuyển', ownerId: u('ngoc.vy') },
    { m: 12, title: 'Dự án UMTOJ bản mới', description: `Tới tháng 7/${YEAR + 1}`, ownerId: u('gia.long'), projectId: need(projects, 'umtoj') },
    { m: 12, title: 'Dự án Chatbot học vụ', description: `Tới tháng 7/${YEAR + 1}`, ownerId: u('hoang.nam'), projectId: need(projects, 'chatbot') },
    extra('ngay-hoi', 'Ngày hội CLB', 'minh.anh', true),
    extra('seminar-ml', 'Seminar Machine Learning', 'ngoc.vy', true),
    extra('thuc-tap', 'Tech talk: Đi thực tập năm hai', 'minh.anh'),
    extra('workshop-git', 'Workshop Git cho người mới', 'ngoc.vy'),
    extra('ca-phe', 'Cà phê cuối năm', 'thu.ha'),
    extra('on-olympic', 'Ôn Olympic Tin cuối năm', 'gia.minh'),
    { m: 1, title: 'Hội xuân', description: 'Gian hàng: đoán kết quả đoạn code, nhận lì xì', ownerId: u('thu.ha'), eventId: e('hoi-xuan') },
    { m: 1, title: 'Thi cuối kỳ', kind: 'MARKER' },
    { m: 2, title: 'Nghỉ Tết', kind: 'MARKER' },
    { m: 4, title: 'APC Contest 2', description: 'Sơ loại online, chung kết tại trường', ownerId: u('ngoc.vy'), eventId: e('contest-2') },
    { m: 7, title: 'Demo Day', description: 'Khoe cả ba dự án', ownerId: board },
    { m: 8, title: `Chào đón tân sinh viên khóa ${YEAR + 1}`, ownerId: u('thu.ha') },
    // Tháng 22 là tháng 10 của năm kế tiếp, tháng cuối cùng của kế hoạch.
    { m: 22, title: 'Tổng kết, kiện toàn Ban Chủ nhiệm', description: `Tháng 10 tới 11, bàn giao 01/11/${YEAR + 1}`, ownerId: u('thu.ha') },
    old(9, 'Seminar Beyond Code', `09-10/${YEAR - 1}`, { eventId: e('beyond-code'), attendeeText: '35', rating: 4.5 }),
    old(10, 'Tuyển Algo Gen', `09-11/${YEAR - 1}`, { attendeeText: '18' }),
    old(11, 'APC Bonding', `15/11/${YEAR - 1}`, { eventId: e('bonding'), attendeeText: '20' }),
    old(11, 'APC Contest 1', `11/${YEAR - 1}-02/${YEAR}`, { eventId: e('contest-1'), attendeeText: '22', rating: 4.4, lesson: 'Nộp tờ trình và giấy mượn phòng trước một tháng. Dặn thí sinh cách lưu bài, cách chạy, chấm từng phần.' }),
    old(11, 'Ôn Olympic Tin', `11/${YEAR - 1}-03/${YEAR}`, { eventId: e('olympic-cu'), attendeeText: '12' }),
    old(1, 'Olympic Toán UMT', `01-03/${YEAR}`, { eventId: e('olympic-toan'), attendeeText: '15' }),
    old(12, `UMT TechGen ${YEAR}`, `12/${YEAR - 1}-05/${YEAR}`, { eventId: e('techgen'), attendeeText: '500+' }),
    old(9, 'Chào tân sinh viên', `09/${YEAR - 2}`, { year: YEAR - 2 }),
    old(12, 'Olympic Tin lần 1', `12/${YEAR - 2}`, { year: YEAR - 2 }),
  ]
  await db.yearProgram.createMany({ data: programs.map(({ m, year = YEAR, ...program }) => ({ ...program, year, month: new Date(Date.UTC(m >= 9 ? year : year + 1, m - 1, 1)) })) })

  await db.semesterReport.createMany({
    data: [
      { year: YEAR, term: 1, copiedAt: ago(7 * DAY), copiedText: `Báo cáo học kỳ 1, năm học ${YEAR}-${YEAR + 1}.` },
      { year: YEAR - 1, term: 0, fanpageFollowers: 1240, fanpagePosts: 38, topPost: 'Nhìn lại UMT TechGen', strengths: 'Đổi tên suôn sẻ, giữ được nhịp sinh hoạt.', weaknesses: 'Giấy tờ nộp trễ hai lần.', proposals: 'Lên kế hoạch cả năm từ tháng 10.', retentionText: '70%', reviewsFinalizedAt: endOfVnDay(`${YEAR}-08-31`), submittedDocumentId: need(documents, `Báo cáo tổng kết năm học ${YEAR - 1}-${YEAR}`) },
    ],
  })
  // Còn sáu bạn chưa chọn mức.
  const waiting = ['nhat.ha', 'quynh.nhu', 'thanh.dat', 'tuan.kiet', 'khanh.linh', 'khanh.van']
  const praise: Record<string, string> = { 'ngoc.vy': 'Đi đủ buổi, phụ trách 3 buổi', 'gia.long': 'Đi đủ buổi, giữ UMTOJ chạy', 'minh.anh': 'Viết 4 bài, làm Portal', 'gia.minh': 'Làm UMTOJ và Portal' }
  await db.memberReview.createMany({
    data: PEOPLE.filter((person) => !waiting.includes(person.username)).map((person, index) => ({
      year: YEAR,
      term: 1,
      userId: u(person.username),
      level: praise[person.username] ? ('HIGH' as const) : index % 9 === 8 ? ('LOW' as const) : ('STEADY' as const),
      praise: praise[person.username] ?? null,
      praised: !!praise[person.username],
      reviewerId: board,
    })),
  })

  await db.handover.create({ data: { year: YEAR - 1, effectiveAt: vnDate(YEAR - 1, 11, 1), status: 'DONE', proposalDocumentId: need(documents, `Tờ trình công nhận Ban Chủ nhiệm ${YEAR - 1}-${YEAR}`) } })
  const assets = await seedAssets()
  const seat = (title: string, position: 'CHAIR' | 'VICE_STANDING', from: string, to: string, note?: string) => ({ kind: 'ROLE' as const, title, role: 'BOARD' as const, position, refType: 'ROLE', refId: position, fromUserId: u(from), toUserId: u(to), note: note ?? null })
  const head = (title: string, code: Dept, from: string, to?: string) => ({ kind: 'ROLE' as const, title, refType: 'ROLE', refId: dept[code], role: 'DEPARTMENT_MANAGER' as const, position: 'DEPARTMENT_HEAD' as const, departmentId: dept[code], fromUserId: u(from), toUserId: to ? u(to) : null })
  const asset = (title: string, from: string, to: string) => ({ kind: 'ASSET' as const, title, refType: 'ASSET', refId: need(assets, title), fromUserId: u(from), toUserId: u(to) })
  await db.handover.create({
    data: {
      year: YEAR + 1,
      effectiveAt: vnDate(YEAR + 1, 11, 1),
      minutesDocumentId: need(documents, 'Biên bản họp đầu học kỳ'),
      items: {
        create: [
          seat('Chủ nhiệm', 'CHAIR', 'board', 'minh.anh', 'Giữ lịch họp Khoa đầu tháng.'),
          seat('Phó Chủ nhiệm thường trực', 'VICE_STANDING', 'thu.ha', 'phuong.thao'),
          head('Trưởng ban Truyền thông', 'truyen-thong', 'minh.anh', 'mai.chi'),
          head('Trưởng ban Chuyên môn', 'chuyen-mon', 'gia.long'),
          { kind: 'TASK', title: 'Dự án APC Portal', refType: 'PROJECT', refId: need(projects, 'portal'), fromUserId: board, toUserId: u('gia.minh') },
          { kind: 'TASK', title: 'Dự án UMTOJ', refType: 'PROJECT', refId: need(projects, 'umtoj'), fromUserId: u('gia.long'), toUserId: u('hoang.nam') },
          { kind: 'TASK', title: `Đợt tuyển ${YEAR + 1}-${YEAR + 2}`, refType: 'ROUND', refId: 'year' },
          asset('Fanpage', 'minh.anh', 'mai.chi'),
          asset('Máy chủ', 'gia.long', 'hoang.nam'),
        ],
      },
    },
  })
}

/** Giải tự thêm đủ ba trạng thái. Trang của Gia Long có đủ giải, dự án và buổi tổ chức qua ba năm học. */
async function seedAchievements(projects: Record<string, string>) {
  const board = u('board')
  const proofUrl = 'https://example.com/minh-chung'
  const approved = (who: string, title: string, organizer: string, year: number, days: number, month: number | null = null) => ({
    userId: u(who), title, organizer, year, month, proofUrl, status: 'APPROVED' as const, reviewedById: who === 'board' ? u('thu.ha') : board, reviewedAt: ago(days * DAY), createdAt: ago((days + 2) * DAY),
  })
  const proofs: { storedFileId: string; order: number }[] = []
  for (const [order, name] of ['contest.jpg', 'award.jpg', 'demoday.jpg', 'hackathon.jpg'].entries()) {
    const photo = await readFile(path.resolve(import.meta.dirname, '../../../web/public/assets/home/photos', name))
    proofs.push({ storedFileId: await storeFile(`minh-chung-${name}`, photo, 'image/jpeg', 'ACHIEVEMENT_PROOF', u('gia.long')), order })
  }
  const [olympic] = await db.achievement.createManyAndReturn({
    data: [
      approved('gia.long', 'Giải Ba khối chuyên Tin', 'Olympic Tin học Sinh viên miền Nam', YEAR - 1, 20, 11),
      approved('gia.long', 'Giải Nhì Hackathon Thành phố xanh', 'Trung tâm Sáng tạo trẻ', YEAR, 12, 1),
      approved('gia.long', 'Giải Khuyến khích Lập trình ứng dụng', 'Ngày hội Công nghệ sinh viên', YEAR, 10),
      approved('nhat.quang', 'Giải Nhất Olympic Tin học cấp trường', 'Khoa Công nghệ', YEAR, 15),
      approved('board', 'Giải Ba Phân tích dữ liệu trẻ', 'CLB Dữ liệu Miền Nam', YEAR, 18, 1),
      { userId: u('gia.long'), title: 'Giải Ba Đêm lập trình 24 giờ', organizer: 'Cộng đồng Mã nguồn mở', year: YEAR, proofUrl, createdAt: ago(2 * DAY) },
      { userId: u('gia.minh'), title: 'Giải Nhì Thiết kế web sinh viên', organizer: 'Nhà văn hóa Sinh viên', year: YEAR, proofUrl, createdAt: ago(4 * DAY) },
      { userId: u('mai.chi'), title: 'Giải Ba Phim ngắn học đường', organizer: 'Hội Sinh viên trường', year: YEAR, createdAt: ago(DAY) },
      { userId: u('gia.long'), title: 'Top 10 Thử thách thuật toán', organizer: 'Câu lạc bộ Toán Tin', year: YEAR - 1, status: 'RETURNED', reviewNote: 'Bạn thêm giúp link bảng kết quả nhé.', reviewedById: board, reviewedAt: ago(5 * DAY), createdAt: ago(7 * DAY) },
    ],
    select: { id: true, title: true },
  }).then(async (rows) => {
    const pending = rows.find((row) => row.title === 'Giải Ba Đêm lập trình 24 giờ')!
    await db.achievementProof.createMany({ data: proofs.map((proof) => ({ ...proof, achievementId: pending.id })) })
    return rows
  })
  // Mã cố định để mở thẳng /people/demo-long1.
  await db.user.update({ where: { id: u('gia.long') }, data: { shareCode: 'demo-long1', showcasePins: [`achievement:${olympic!.id}`, `project:${need(projects, 'umtoj')}`, `event:${e('contest-1')}`] } })
}

async function seedAssets() {
  const list: [string, string, string, string | null, Date | null][] = [
    ['Tên miền apc.example.vn', 'Địa chỉ web và Portal', 'techadmin', null, at(23, 12)],
    ['Máy chủ', 'Chạy web và Portal', 'gia.long', null, inYear(YEAR, 6, 30)],
    ['Fanpage', 'Kênh chính với người ngoài', 'minh.anh', 'mai.chi', null],
    ['Hộp thư Outlook của trường', 'Trường và đối tác gửi vào', 'thu.ha', 'board', null],
    ['Gmail của CLB', 'Đăng ký các dịch vụ', 'thu.ha', 'minh.anh', null],
    ['Nhóm Zalo thành viên', 'Báo lịch cho cả nhà', 'minh.anh', 'thu.ha', null],
    ['UMTOJ quản trị', 'Ra đề, mở contest', 'gia.long', 'hoang.nam', null],
    ['Web UMT TechGen', 'Trang của cuộc thi THPT', 'gia.long', 'gia.minh', null],
    ['Kho mã', 'Mã các dự án', 'gia.long', 'gia.minh', null],
    ['Google Drive', 'Bản sao lưu và tệp chung', 'thu.ha', 'board', null],
  ]
  const assets: Record<string, string> = {}
  for (const [name, purpose, holder, backup, expiresAt] of list) {
    const row = await db.sharedAsset.create({ data: { name, purpose, holderId: u(holder), backupId: backup ? u(backup) : null, expiresAt, address: 'https://example.com', recovery: 'Lấy lại qua Gmail của CLB. Không được thì nhờ Khoa giúp.' } })
    assets[name] = row.id
  }
  return assets
}

// ─── Sổ thu chi ──────────────────────────────────────────────────────────────

/** Một buổi đã qua có dự trù, đủ khoản thu và chi; một khoản chi còn thiếu ảnh hóa đơn. */
async function seedLedger() {
  await db.event.update({ where: { id: e('chao-tan') }, data: { budget: 2_600_000 } })
  const list: [days: number, kind: 'INCOME' | 'EXPENSE', amount: number, title: string, by: string, event: boolean, receipt?: string][] = [
    [-72, 'EXPENSE', 500_000, 'Quà mini-game', 'thu.ha', true],
    [-73, 'EXPENSE', 1_200_000, 'Nước và bánh', 'thu.ha', true, 'teamwork.jpg'],
    [-76, 'EXPENSE', 850_000, 'In standee', 'nhat.quang', true, 'workshop.jpg'],
    [-78, 'INCOME', 1_000_000, 'Quán cà phê Góc Sân đồng hành', 'board', true],
    [-83, 'INCOME', 3_000_000, 'Khoa hỗ trợ', 'board', true],
    [-87, 'INCOME', 2_000_000, 'Quỹ thành viên học kỳ 1', 'thu.ha', false],
  ]
  for (const [days, kind, amount, title, by, event, receipt] of list) {
    const photo = receipt && (await readFile(path.resolve(import.meta.dirname, '../../../web/public/assets/home/photos', receipt)))
    const receiptId = photo ? await storeFile(`hoa-don-${receipt}`, photo, 'image/jpeg', 'RECEIPT', u(by)) : null
    await db.ledgerEntry.create({ data: { kind, amount, title, occurredOn: at(days, 0), eventId: event ? e('chao-tan') : null, receiptId, createdById: u(by) } })
  }
}

// ─── Việc của ban, yêu cầu dữ liệu, chuông, thư, nhật ký ─────────────────────

async function seedOperations() {
  const board = u('board')
  const media = dept['truyen-thong']
  await db.departmentTask.createMany({
    data: [
      { title: 'Bản tin tháng này', assigneeId: u('thanh.dat'), dueAt: endOfVnDay(at(6, 12)) },
      { title: 'Poster Hội xuân', assigneeId: u('minh.anh'), dueAt: endOfVnDay(at(9, 12)) },
      { title: 'Dựng clip Ngày hội CLB', assigneeId: u('mai.chi'), dueAt: endOfVnDay(at(2, 12)) },
    ].map((task) => ({ ...task, departmentId: media, createdById: u('minh.anh') })),
  })

  await db.dataRequest.create({ data: { requesterId: u('minh.anh'), type: 'CORRECTION', reason: 'MSSV của mình bị sai một số.', scopes: ['PROFILE'], createdAt: ago(2 * DAY) } })
  const closedRequest = (result: string) => ({ status: 'COMPLETED' as const, result, handledById: board, processingAt: ago(9 * DAY), closedAt: ago(7 * DAY), executedAt: ago(7 * DAY), createdAt: ago(10 * DAY) })
  const fixed = await db.dataRequest.create({ data: { requesterId: u('minh.anh'), type: 'CORRECTION', reason: 'Lớp của mình là KT23A.', scopes: ['PROFILE'], ...closedRequest('Đã sửa lớp trong hồ sơ.') } })
  await db.dataRequest.createMany({
    data: [
      { subjectName: GUESTS.huy.name, subjectEmail: GUESTS.huy.email, subjectPhone: GUESTS.huy.phone, subjectStudentId: GUESTS.huy.studentId, type: 'DELETION', reason: 'Nhắn Zalo xin xóa dữ liệu.', scopes: [], status: 'PROCESSING', handledById: board, processingAt: ago(15 * DAY), createdAt: ago(18 * DAY) },
      { subjectName: 'Lương Thảo Vy', subjectEmail: mail('thao.vy'), subjectPhone: phone(330), type: 'EXPORT', reason: 'Nhắn Zalo xin xem dữ liệu đơn cũ.', scopes: [], createdAt: ago(2 * DAY) },
      { subjectName: 'Lưu Khánh Hòa', subjectEmail: mail('khanh.hoa'), type: 'PHOTO_REMOVAL', reason: 'Xin gỡ ảnh ở bài Ngày hội.', imageUrl: 'https://example.com/anh/ngay-hoi/12', scopes: [], ...closedRequest('Đã gỡ ảnh khỏi bài.') },
    ],
  })

  const comment = await db.feedComment.findFirstOrThrow({ where: { authorId: u('mai.chi') }, orderBy: { createdAt: 'desc' } })
  const teamPost = await db.feedPost.findFirstOrThrow({ where: { departmentId: media }, orderBy: { createdAt: 'desc' } })
  const certificate = await db.certificate.findFirstOrThrow({ where: { userId: u('minh.anh'), registration: { eventId: e('seminar-ml') } } })
  const notice = (username: string, type: string, refType: string, refId: string, createdAt: Date, actor: string | null, read = false) => ({ userId: u(username), type, refType, refId, createdAt, actorId: actor ? u(actor) : null, readAt: read ? later(createdAt, HOUR) : null })
  await db.memberNotice.createMany({
    data: [
      notice('minh.anh', 'COMMENT_REPLY', 'FEED_COMMENT', comment.id, ago(20 * MINUTE), 'mai.chi'),
      notice('minh.anh', 'EVENT_TIME_CHANGED', 'EVENT', e('workshop-git'), ago(2 * HOUR), 'ngoc.vy'),
      notice('minh.anh', 'FEATURE_INVITE', 'USER', u('minh.anh'), ago(DAY), 'board', true),
      notice('minh.anh', 'CERTIFICATE_READY', 'CERTIFICATE', certificate.id, ago(8.5 * DAY), null, true),
      notice('minh.anh', 'DATA_REQUEST_DONE', 'DATA_REQUEST', fixed.id, ago(7 * DAY), 'board', true),
      notice('mai.chi', 'DEPARTMENT_POST', 'FEED_POST', teamPost.id, ago(5 * HOUR), 'minh.anh'),
      notice('gia.minh', 'EVENT_TIME_CHANGED', 'EVENT', e('workshop-git'), ago(2 * HOUR), 'ngoc.vy'),
    ],
  })

  const app = await db.membershipApplication.findFirstOrThrow({ where: { applicantEmail: mail('thao.my') } })
  const seat = await db.eventRegistration.findFirstOrThrow({ where: { eventId: e('workshop-git'), guestEmail: GUESTS.hoaiAn.email } })
  const about = { refType: 'APPLICATION', refId: app.id, recipient: app.applicantEmail, departmentId: app.desiredDepartmentId }
  await db.notificationDelivery.createMany({
    data: [
      { ...about, type: 'APPLICATION_STATUS', status: 'FAILED', attempts: 5, lastError: 'EENVELOPE 550 5.1.1 User unknown', createdAt: ago(DAY) },
      { type: 'EVENT_REGISTRATION_CONFIRMED', recipient: GUESTS.hoaiAn.email, refType: 'EVENT_REGISTRATION', refId: seat.id, departmentId: dept['su-kien'], status: 'FAILED', attempts: 5, lastError: '552 5.2.2 Mailbox full', createdAt: ago(6 * HOUR) },
      { ...about, type: 'APPLICATION_SUBMITTED', status: 'SENT', attempts: 1, createdAt: ago(5 * DAY) },
      { ...about, type: 'APPLICATION_STATUS', status: 'RETRY', attempts: 1, createdAt: ago(10 * MINUTE), nextAttemptAt: later(new Date(now), 6 * HOUR) },
    ],
  })

  await db.auditLog.deleteMany({ where: { reason: 'Dữ liệu mẫu' } })
  await db.auditLog.createMany({
    data: [
      { action: 'event.publish', targetType: 'EVENT', targetId: e('thuc-tap'), createdAt: ago(9 * DAY) },
      { action: 'event.cancel', targetType: 'EVENT', targetId: e('chatbot-2'), createdAt: ago(4 * DAY) },
      { action: 'recruitment.finalize', targetType: 'APPLICATION', targetId: app.id, createdAt: ago(DAY) },
      {
        action: 'event.reschedule', targetType: 'EVENT', targetId: e('workshop-git'), createdAt: ago(20 * MINUTE),
        metadata: { previousStartAt: at(3, 18, 30), previousEndAt: at(3, 20, 30), startAt: at(3, 19), endAt: at(3, 21) },
      },
      { action: 'member.change_department', targetType: 'USER', targetId: u('khanh.van'), createdAt: ago(DAY + HOUR), metadata: { oldDepartmentId: null, newDepartmentId: dept['truyen-thong'] } },
      { action: 'account.reset_password', targetType: 'USER', targetId: u('quynh.nhu'), createdAt: ago(DAY + 2 * HOUR), actorId: u('thu.ha'), category: 'SECURITY' as const },
      { action: 'account.lock', targetType: 'USER', targetId: u('gia.huy'), createdAt: ago(2 * DAY), actorId: u('nhat.quang'), category: 'SECURITY' as const },
    ].map((log) => ({ actorId: board, category: 'BUSINESS' as const, ...log, actorRole: 'BOARD' as const, result: 'SUCCESS' as const, reason: 'Dữ liệu mẫu' })),
  })
}

async function main() {
  await assertDemoDatabase()
  await clearOld()
  await seedPeople()
  await seedEvents()
  const roundId = await seedRecruitment()
  await seedContacts(roundId)
  await seedFeed(await seedPosts())
  const projects = await seedProjects()
  const documents = await seedDocuments(projects)
  await seedYears(roundId, projects, documents)
  await seedAchievements(projects)
  await seedLedger()
  await seedOperations()
  console.log(`Đã tạo dữ liệu mẫu: ${PEOPLE.length} người trong CLB, năm học ${YEAR}-${YEAR + 1}.`)
}

main()
  .catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
