// Dữ liệu mẫu phong phú để xem giao diện thật (người, bài, sự kiện đều hư cấu). Chạy sau `db:seed`, chạy lại nhiều lần được:
//   pnpm --filter @apc/api db:seed-demo
// Đăng nhập thử: `minh.anh` (trưởng ban) hoặc `gia.minh` (thành viên thường), mật khẩu SEED_PASSWORD; trưởng ban và Ban
// Chủ nhiệm dùng chung mã 2 lớp SEED_TOTP_SECRET với `board`.
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { config } from 'dotenv'

import { loadConfig } from '../config.js'
import { publicCode } from '../lib/ids.js'
import { hashPassword } from '../lib/password.js'
import { encryptTotpSecret, generateRecoveryCodes, hashRecoveryCode } from '../lib/totpCrypto.js'
import { PRIVACY_POLICY_VERSION } from '../modules/consent/service.js'
import { createS3Storage } from '../modules/files/storage.js'
import { db } from './client.js'
import type { Role } from './generated/enums.js'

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

const DAY = 86_400_000
const now = Date.now()
/** Lúc `hour` giờ Việt Nam, cách hôm nay `days` ngày. */
const at = (days: number, hour: number) => {
  const vn = new Date(now + 7 * 3_600_000 + days * DAY)
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate(), hour - 7))
}

const DEPARTMENTS = [
  { code: 'truyen-thong', name: 'Ban Truyền thông', description: 'Kể chuyện APC: poster, video, fanpage và bản tin hằng tháng.' },
  { code: 'ky-thuat', name: 'Ban Kỹ thuật', description: 'Vận hành UMTOJ, dựng website và công cụ cho CLB.' },
  { code: 'su-kien', name: 'Ban Sự kiện', description: 'Lo hậu trường cho workshop, hackathon và ngày hội.' },
  { code: 'hoc-thuat', name: 'Ban Học thuật', description: 'Soạn bài training, ra đề contest và mời diễn giả.' },
]

type Person = { username: string; name: string; dept: string; role?: Role; skills: string[]; interests?: string[]; joined: number; id: string }
const PEOPLE: Person[] = [
  { username: 'quoc.bao', name: 'Trần Quốc Bảo', dept: 'ky-thuat', role: 'BOARD', skills: ['Thiết kế', 'Quản lý'], joined: 700, id: '20210034' },
  { username: 'thu.ha', name: 'Lê Thu Hà', dept: 'truyen-thong', role: 'DEPARTMENT_MANAGER', skills: ['Viết nội dung', 'Quản lý'], joined: 640, id: '20220087' },
  { username: 'minh.anh', name: 'Nguyễn Minh Anh', dept: 'truyen-thong', role: 'DEPARTMENT_MANAGER', skills: ['Thiết kế đồ họa', 'Dựng video', 'Viết nội dung', 'Figma'], interests: ['UI/UX', 'AI'], joined: 470, id: '20230112' },
  { username: 'gia.minh', name: 'Phạm Gia Minh', dept: 'ky-thuat', skills: ['Lập trình', 'React'], interests: ['Web', 'AI'], joined: 90, id: '20250201' },
  { username: 'khanh.linh', name: 'Đỗ Khánh Linh', dept: 'truyen-thong', skills: ['Dựng video', 'Thiết kế'], joined: 400, id: '20230145' },
  { username: 'gia.long', name: 'Hồ Gia Long', dept: 'ky-thuat', skills: ['Thiết kế', 'React'], joined: 380, id: '20220150' },
  { username: 'thao.nguyen', name: 'Bùi Thảo Nguyên', dept: 'su-kien', skills: ['Thiết kế', 'Dựng video'], joined: 360, id: '20230160' },
  { username: 'hai.dang', name: 'Ngô Hải Đăng', dept: 'truyen-thong', skills: ['Thiết kế', 'Minh họa'], joined: 300, id: '20240012' },
  { username: 'ngoc.vy', name: 'Đinh Ngọc Vy', dept: 'hoc-thuat', skills: ['Thiết kế', 'Viết nội dung'], joined: 280, id: '20240033' },
  { username: 'tuan.kiet', name: 'Lý Tuấn Kiệt', dept: 'hoc-thuat', skills: ['Lập trình', 'AI'], joined: 260, id: '20240051' },
  { username: 'hoang.nam', name: 'Vũ Hoàng Nam', dept: 'ky-thuat', skills: ['Lập trình', 'AI'], joined: 4, id: '20260101' },
  { username: 'mai.chi', name: 'Trịnh Mai Chi', dept: 'truyen-thong', skills: ['Thiết kế', 'Viết nội dung'], joined: 5, id: '20260102' },
  { username: 'duc.anh', name: 'Phan Đức Anh', dept: 'su-kien', skills: ['Sự kiện', 'Dựng video'], joined: 6, id: '20260103' },
]

type DemoEvent = { slug: string; title: string; type: string; dept: string; day: number; hour: number; place: string; capacity?: number; description: string }
const EVENTS: DemoEvent[] = [
  { slug: 'demo-workshop-git', title: 'Workshop Git cho người mới', type: 'Workshop', dept: 'ky-thuat', day: 3, hour: 19, place: 'Hội trường A', capacity: 40, description: 'Làm quen Git từ commit đầu tiên tới lúc mở pull request.\n\nMang theo laptop, tụi mình cài sẵn cùng nhau trong 15 phút đầu.' },
  { slug: 'demo-hackathon-mua-dong', title: 'Hackathon APC mùa đông', type: 'Hackathon', dept: 'su-kien', day: 7, hour: 8, place: 'Hội trường B', capacity: 80, description: 'Mỗi đội 3 đến 5 bạn, làm một sản phẩm trong 24 giờ.' },
  { slug: 'demo-tech-talk-ui-ux', title: 'Tech talk: UI/UX cho dân lập trình', type: 'Tech Talk', dept: 'truyen-thong', day: 9, hour: 19, place: 'Phòng C2.05', capacity: 60, description: 'Vì sao màn hình đẹp vẫn khó dùng, và sửa nó thế nào.' },
  { slug: 'demo-hop-ban', title: 'Họp ban Truyền thông', type: 'Khác', dept: 'truyen-thong', day: -6, hour: 19, place: 'Phòng C2.05', description: 'Chốt lịch đăng bài tháng này.' },
  { slug: 'demo-seminar-ml', title: 'Seminar Machine Learning', type: 'Tech Talk', dept: 'hoc-thuat', day: -9, hour: 14, place: 'Phòng C2.05', description: 'Từ hồi quy tuyến tính tới mô hình đầu tay.' },
  { slug: 'demo-ngay-hoi', title: 'Ngày hội CLB', type: 'Khác', dept: 'su-kien', day: -14, hour: 8, place: 'Sân trường', description: 'Gian hàng APC và trò chơi gỡ bug nhận quà.' },
  { slug: 'demo-training-react', title: 'Training React buổi 1', type: 'Training', dept: 'ky-thuat', day: -35, hour: 18, place: 'Lab Công Nghệ', description: 'Component, props và state.' },
  { slug: 'demo-contest-thang-11', title: 'UMTOJ Contest tháng 11', type: 'Cuộc thi', dept: 'hoc-thuat', day: -42, hour: 19, place: 'Trực tuyến', description: 'Năm bài, hai tiếng.' },
  { slug: 'demo-hackathon-mua-thu', title: 'Hackathon APC mùa thu', type: 'Hackathon', dept: 'su-kien', day: -60, hour: 8, place: 'Hội trường B', description: 'Chủ đề: công cụ cho sinh viên.' },
  { slug: 'demo-workshop-figma', title: 'Workshop Figma căn bản', type: 'Workshop', dept: 'truyen-thong', day: -66, hour: 19, place: 'Phòng C2.05', description: 'Dựng một màn hình hoàn chỉnh trong một buổi.' },
  { slug: 'demo-tech-talk-mo-man', title: 'Tech talk mở màn học kỳ', type: 'Tech Talk', dept: 'hoc-thuat', day: -74, hour: 19, place: 'Hội trường A', description: 'Cựu thành viên kể chuyện đi làm.' },
  { slug: 'demo-chao-tan', title: 'Chào thành viên mới', type: 'Khác', dept: 'su-kien', day: -92, hour: 18, place: 'Hội trường A', description: 'Gặp mặt đầu năm học.' },
  { slug: 'demo-training-git', title: 'Training Git nhập môn', type: 'Training', dept: 'ky-thuat', day: -98, hour: 18, place: 'Lab Công Nghệ', description: 'Buổi training đầu tiên của năm học.' },
]
/** Sự kiện đã qua mà Minh Anh vắng; các buổi còn lại có mặt. */
const ABSENT = new Set(['demo-training-react', 'demo-contest-thang-11'])

async function main() {
  const passwordHash = await hashPassword(seedPassword!)
  const totpKey = loadConfig().TOTP_ENCRYPTION_KEY
  const deptId = new Map<string, string>()
  for (const [order, department] of DEPARTMENTS.entries()) {
    const fields = { name: department.name, description: department.description, status: 'ACTIVE' as const, order: order + 10, contactPoint: 'Fanpage APC' }
    const row = await db.department.upsert({ where: { code: department.code }, update: fields, create: { ...fields, code: department.code } })
    deptId.set(department.code, row.id)
  }

  const userId = new Map<string, string>()
  for (const person of PEOPLE) {
    const departmentId = deptId.get(person.dept)!
    const fields = {
      fullName: person.name,
      passwordHash,
      status: 'ACTIVE' as const,
      memberStatus: 'ACTIVE' as const,
      mustChangePassword: false,
      departmentId,
      faculty: 'Công nghệ thông tin',
      major: 'Kỹ thuật phần mềm',
      cohort: `K${person.id.slice(0, 4)}`,
      contactEmail: `${person.username.replace('.', '')}@example.com`,
      skills: person.skills,
      interestAreas: person.interests ?? [],
      createdAt: new Date(now - person.joined * DAY),
      ...(person.role ? { totpSecret: encryptTotpSecret(seedTotpSecret, totpKey), totpEnabledAt: new Date(), totpLastTimeStep: null } : {}),
    }
    const user = await db.user.upsert({
      where: { username: person.username },
      update: fields,
      create: { ...fields, username: person.username, email: `${person.username}@example.com`, studentId: person.id },
    })
    userId.set(person.username, user.id)
    // Không có mã khôi phục thì web bắt tạo bộ mới ngay khi đăng nhập.
    if (person.role && !(await db.twoFactorRecoveryCode.count({ where: { userId: user.id, usedAt: null } }))) {
      await db.twoFactorRecoveryCode.createMany({ data: generateRecoveryCodes(10).map((code) => ({ userId: user.id, codeHash: hashRecoveryCode(code, totpKey) })) })
    }

    if (person.role && !(await db.userRole.findFirst({ where: { userId: user.id, role: person.role, status: 'ACTIVE' } }))) {
      await db.userRole.create({
        data: {
          userId: user.id,
          role: person.role,
          departmentId: person.role === 'DEPARTMENT_MANAGER' ? departmentId : null,
          status: 'ACTIVE',
          startsAt: new Date(now - 100 * DAY),
          // Ban Chủ nhiệm không được quá hết nhiệm kỳ (RP-03).
          expiresAt: new Date(person.role === 'BOARD' ? '2027-05-31T16:59:59Z' : '2027-06-30T16:59:59Z'),
          reason: 'Dữ liệu mẫu',
        },
      })
    }
    for (const purpose of ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] as const) {
      const key = { subjectType: 'USER' as const, subjectId: user.id, purpose, targetType: null, revokedAt: null }
      if (!(await db.consentRecord.findFirst({ where: key }))) await db.consentRecord.create({ data: { ...key, policyVersion: PRIVACY_POLICY_VERSION } })
    }
  }
  const boardId = userId.get('quoc.bao')!
  // Tài khoản của `db:seed` vừa tạo nên chiếm hết khối "Thành viên mới": lùi ngày tạo của chúng.
  await db.user.updateMany({
    where: { email: { endsWith: '@example.com' }, username: { notIn: PEOPLE.map((person) => person.username) } },
    data: { createdAt: new Date(now - 900 * DAY) },
  })

  for (const event of EVENTS) {
    const startAt = at(event.day, event.hour)
    const past = event.day < 0
    const fields = {
      title: event.title,
      description: event.description,
      eventType: event.type,
      status: past ? ('ENDED' as const) : ('PUBLISHED' as const),
      audience: 'PUBLIC' as const,
      departmentId: deptId.get(event.dept)!,
      createdById: boardId,
      location: event.place === 'Trực tuyến' ? null : event.place,
      onlineUrl: event.place === 'Trực tuyến' ? 'https://sot.umtoj.edu.vn' : null,
      startAt,
      endAt: new Date(startAt.getTime() + 2 * 3_600_000),
      registrationOpensAt: new Date(startAt.getTime() - 14 * DAY),
      registrationClosesAt: new Date(startAt.getTime() - 3_600_000),
      capacity: event.capacity ?? null,
    }
    const row = await db.event.upsert({ where: { slug: event.slug }, update: fields, create: { ...fields, slug: event.slug } })
    // Minh Anh đi gần hết; người khác đăng ký xen kẽ để số chỗ và "người cùng đi" có dữ liệu.
    const goers = PEOPLE.filter((person, index) => person.username === 'minh.anh' ? event.slug !== 'demo-tech-talk-ui-ux' && event.slug !== 'demo-hackathon-mua-dong' : (index + event.slug.length) % 3 !== 0)
    for (const person of goers) {
      const attendanceStatus = !past ? ('NOT_MARKED' as const) : person.username === 'minh.anh' && ABSENT.has(event.slug) ? ('ABSENT' as const) : ('PRESENT' as const)
      const key = { eventId_userId: { eventId: row.id, userId: userId.get(person.username)! } }
      await db.eventRegistration.upsert({
        where: key,
        update: { attendanceStatus, status: 'REGISTERED' },
        create: { ...key.eventId_userId, attendanceStatus, registrationCode: publicCode(), registeredAt: new Date(Math.min(now, startAt.getTime()) - 2 * DAY) },
      })
    }
  }

  // Bảng tin: chỉ tạo khi chưa có bài mẫu nào.
  if (!(await db.feedPost.findFirst({ where: { authorId: boardId } }))) {
    // Ảnh minh hoạ có sẵn của web; kho tệp chưa chạy thì bài mẫu không có ảnh.
    let imageFileId: string | null = null
    try {
      const content = await readFile(path.resolve(import.meta.dirname, '../../../web/public/assets/home/photos/hackathon.jpg'))
      const storageKey = `files/${randomUUID()}`
      await createS3Storage(loadConfig()).put(storageKey, content, 'image/jpeg')
      const file = await db.storedFile.create({
        data: { storageKey, originalName: 'hackathon.jpg', mimeType: 'image/jpeg', size: content.length, purpose: 'FEED_IMAGE', visibility: 'INTERNAL', scanStatus: 'CLEAN', scannedAt: new Date(), uploadedById: boardId },
      })
      imageFileId = file.id
    } catch (error) {
      console.warn('Không lưu được ảnh bài mẫu:', error instanceof Error ? error.message : error)
    }
    const post = await db.feedPost.create({
      data: {
        imageFileId,
        authorId: boardId,
        audience: 'ALL',
        pinned: true,
        body: 'Chào cả nhà, Hackathon APC mùa đông mở đăng ký từ hôm nay. Mỗi đội 3–5 bạn, ban tổ chức hỗ trợ mentor cho đội chưa đủ người. Đăng ký sớm giữ chỗ nhé!',
        createdAt: new Date(now - 2 * 3_600_000),
      },
    })
    const first = await db.feedComment.create({ data: { postId: post.id, authorId: userId.get('thu.ha')!, body: 'Ban Truyền thông sẽ lo poster và bài giới thiệu ạ.', createdAt: new Date(now - 3_600_000) } })
    await db.feedComment.create({ data: { postId: post.id, parentId: first.id, authorId: boardId, body: 'Cảm ơn Hà, cần ảnh năm ngoái thì nhắn mình.', createdAt: new Date(now - 50 * 60_000) } })
    await db.feedComment.create({ data: { postId: post.id, authorId: userId.get('gia.minh')!, body: 'Cho em hỏi sinh viên năm nhất có tham gia được không anh?', createdAt: new Date(now - 45 * 60_000) } })
    await db.feedLike.createMany({ data: PEOPLE.slice(1).map((person) => ({ postId: post.id, userId: userId.get(person.username)! })) })
    await db.feedCommentLike.createMany({ data: ['quoc.bao', 'minh.anh', 'khanh.linh'].map((name) => ({ commentId: first.id, userId: userId.get(name)! })) })

    const team = await db.feedPost.create({
      data: {
        authorId: userId.get('thu.ha')!,
        audience: 'DEPARTMENT',
        pinned: true,
        departmentId: deptId.get('truyen-thong')!,
        body: 'Nhắc cả ban: họp lên kế hoạch bài đăng tuần sau vào 19:00 thứ Năm tại phòng C2.05. Ai chưa gửi bài tháng này nộp trước thứ Tư.',
        createdAt: new Date(now - 26 * 3_600_000),
      },
    })
    await db.feedComment.create({ data: { postId: team.id, authorId: userId.get('khanh.linh')!, body: 'Em đã nộp rồi chị nhé.', createdAt: new Date(now - 25 * 3_600_000) } })
    await db.feedLike.createMany({ data: ['minh.anh', 'khanh.linh', 'hai.dang', 'mai.chi'].map((name) => ({ postId: team.id, userId: userId.get(name)! })) })

    const design = await db.feedPost.create({
      data: {
        authorId: userId.get('minh.anh')!,
        audience: 'DEPARTMENT',
        departmentId: deptId.get('truyen-thong')!,
        body: 'Mẫu poster Hackathon đã để trong mục Tài liệu. Bạn nào rảnh góp ý giúp mình trước tối mai nhé.',
        createdAt: new Date(now - 30 * 3_600_000),
      },
    })
    await db.feedComment.create({ data: { postId: design.id, authorId: userId.get('hai.dang')!, body: 'Chữ ngày giờ nên to hơn một chút chị ơi.', createdAt: new Date(now - 28 * 3_600_000) } })
    await db.feedLike.createMany({ data: ['thu.ha', 'khanh.linh', 'mai.chi'].map((name) => ({ postId: design.id, userId: userId.get(name)! })) })
  }

  const notice = {
    title: 'Lịch nghỉ Tết và lịch trực phòng CLB',
    summary: 'Phòng CLB nghỉ từ 25 tháng Chạp, mở lại mùng 10.',
    content: 'Phòng CLB nghỉ từ 25 tháng Chạp và mở lại mùng 10 tháng Giêng. Bạn nào cần mượn thiết bị trong dịp nghỉ thì nhắn Ban Sự kiện trước.',
    category: 'Thông báo',
    scope: 'INTERNAL' as const,
    status: 'PUBLISHED' as const,
    audience: 'ALL' as const,
    authorId: boardId,
    publishedById: boardId,
    publishedAt: new Date(now - 3 * DAY),
  }
  await db.post.upsert({ where: { slug: 'demo-lich-nghi-tet' }, update: notice, create: { ...notice, slug: 'demo-lich-nghi-tet' } })

  const media = deptId.get('truyen-thong')!
  if (!(await db.departmentTask.findFirst({ where: { departmentId: media } }))) {
    await db.departmentTask.createMany({
      data: [
        { title: 'Quay clip Workshop Git', dueAt: at(3, 23) },
        { title: 'Poster Hackathon', dueAt: at(1, 23) },
        { title: 'Bản tin tháng 12', dueAt: at(6, 23) },
      ].map((task) => ({ ...task, departmentId: media, createdById: userId.get('thu.ha')! })),
    })
  }
  console.log('Đã tạo dữ liệu mẫu để xem giao diện.')
}

main()
  .catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
