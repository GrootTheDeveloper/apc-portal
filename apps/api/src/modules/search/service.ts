import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { foldVi } from '../../lib/ids.js'
import { currentUser, departmentScope, hasRole } from '../auth/rbac.js'
import { currentYear, eventTurnout } from '../years/clubYears.js'

// Tìm trong quản trị (PAGE-MGT-02): mỗi nhóm lọc phạm vi ngay trong truy vấn, đúng những gì người đó mở được ở khu quản trị.

const LIMIT = 20
const searchSchema = z.strictObject({
  q: z.string().trim().min(2, 'Bạn gõ ít nhất hai ký tự giúp tụi mình nhé.').max(100, 'Từ khóa dài quá, bạn gõ ngắn lại giúp tụi mình nhé.'),
  year: z.number().int().min(2000).max(2100).optional(),
})

type Sql = Prisma.Sql
const { sql, join } = Prisma

/** Cùng cách bỏ dấu với `foldVi`, chạy trong Postgres. */
const fold = (text: Sql) => sql`lower(translate(regexp_replace(normalize(${text}, NFD), '[\\u0300-\\u036f]', '', 'g'), 'đĐ', 'dd'))`
/** Năm học của một cột giờ UTC: lùi 8 tháng thì 01/09 thành 01/01. */
const schoolYearSql = (at: Sql) => sql`EXTRACT(YEAR FROM ${at} + interval '7 hours' - interval '8 months')::int`

type Query = {
  board: boolean
  current: number
  year: number | null
  /** mọi từ khóa đều có trong chữ (chữ đã bỏ dấu) */
  has: (folded: Sql) => Sql
  /** cả cụm nằm liền nhau: xếp lên trước */
  phrase: (folded: Sql) => Sql
  /** số di động chứa dãy số đang tìm */
  hasPhone: (column: Sql) => Sql
  /** cột ban nằm trong phạm vi quản lý */
  inScope: (department: Sql) => Sql
  inYear: (year: Sql) => Sql
}

type Item = { id: string; title: string; note: string; year: number | null; manual: boolean }
type Group<T extends Item = Item> = { total: number; items: T[] }
type Counted = { total: number }

const group = <R extends Counted, T extends Item>(rows: R[], toItem: (row: R) => T): Group<T> => ({ total: rows[0]?.total ?? 0, items: rows.map(toItem) })
const NONE: Group<never> = { total: 0, items: [] }

const vnDate = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })

type EventRow = Counted & { id: string; title: string; startAt: Date; location: string | null; eventType: string; coverImageUrl: string | null; status: string; finalized: boolean; publicNote: string | null; year: number; exact: boolean }

async function findEvents({ has, phrase, inScope, inYear }: Query) {
  const rows = await db.$queryRaw<EventRow[]>`
    SELECT e.id, e.title, e."startAt", e.location, e."eventType", e."coverImageUrl", e.status::text AS status, e."publicNote",
      e."attendanceFinalizedAt" IS NOT NULL AS finalized, y.year, ${phrase(sql`f.title`)} AS exact, COUNT(*) OVER()::int AS total
    FROM events e
    LEFT JOIN year_programs p ON p."eventId" = e.id
    CROSS JOIN LATERAL (SELECT COALESCE(p.year, ${schoolYearSql(sql`e."startAt"`)}) AS year) y
    CROSS JOIN LATERAL (SELECT ${fold(sql`e.title`)} AS title, ${fold(sql`concat_ws(' ', e.title, e."seriesName", e.speaker)`)} AS hay) f
    WHERE ${has(sql`f.hay`)} AND ${inScope(sql`e."departmentId"`)} AND ${inYear(sql`y.year`)}
    ORDER BY exact DESC, e."startAt" DESC, e.id
    LIMIT ${LIMIT}`
  const turnout = await eventTurnout(db, rows.flatMap((row) => (row.finalized ? [row.id] : [])))
  return group(rows, (row) => {
    const { present } = turnout(row.id)
    const tail =
      row.status === 'DRAFT' ? 'bản nháp' : row.status === 'CANCELLED' ? 'đã hủy' : present > 0 ? `${present} người tới` : (row.publicNote ?? row.location ?? (row.status === 'PUBLISHED' ? 'sắp diễn ra' : 'chưa chốt điểm danh'))
    return { id: row.id, kind: 'EVENT' as const, title: row.title, note: `${vnDate.format(row.startAt)}, ${tail}`, year: row.year, manual: false, eventType: row.eventType, coverImageUrl: row.coverImageUrl, sortAt: row.startAt, exact: row.exact }
  })
}

type ProgramRow = Counted & { id: string; title: string; month: Date; dateLabel: string | null; attendeeText: string | null; description: string | null; year: number; isManual: boolean; exact: boolean }

/** Việc trong kế hoạch năm chưa có buổi, gồm chương trình của năm cũ nhập tay. Kế hoạch thì quản lý ban nào cũng xem được. */
async function findPrograms({ has, phrase, inYear }: Query) {
  const rows = await db.$queryRaw<ProgramRow[]>`
    SELECT p.id, p.title, p.month, p."dateLabel", p."attendeeText", p.description, p.year, c."isManual", ${phrase(sql`f.title`)} AS exact, COUNT(*) OVER()::int AS total
    FROM year_programs p
    JOIN club_years c ON c."startYear" = p.year
    CROSS JOIN LATERAL (SELECT ${fold(sql`p.title`)} AS title) f
    WHERE p."eventId" IS NULL AND p."projectId" IS NULL AND p."recruitmentRoundId" IS NULL AND p.kind = 'PROGRAM' AND p.status <> 'CANCELLED'
      AND ${has(sql`f.title`)} AND ${inYear(sql`p.year`)}
    ORDER BY exact DESC, p.month DESC, p.id
    LIMIT ${LIMIT}`
  return group(rows, (row) => ({
    id: row.id,
    kind: 'PROGRAM' as const,
    title: row.title,
    note: [row.dateLabel ?? `Tháng ${row.month.getUTCMonth() + 1}/${row.month.getUTCFullYear()}`, row.attendeeText ? `${row.attendeeText} người` : row.description].filter(Boolean).join(', '),
    year: row.year,
    manual: row.isManual,
    eventType: null,
    coverImageUrl: null,
    sortAt: row.month,
    exact: row.exact,
  }))
}

type PersonRow = Counted & { id: string; fullName: string; avatarUrl: string | null; memberStatus: string; joinedAt: Date | null; department: string | null; label: string | null; eventTitle: string | null; year: number | null; exact: boolean }
const LEFT_NOTE: Record<string, string> = { PAUSED: 'đang tạm nghỉ', LEFT: 'đã rời CLB', ALUMNI: 'cựu thành viên' }

/** Tìm theo tên, MSSV, số Zalo, hoặc theo buổi bạn ấy từng lo. Không trả MSSV và số Zalo. */
async function findMembers({ current, year, has, phrase, hasPhone, inScope, inYear }: Query) {
  const joinedYear = year === null ? sql`TRUE` : sql`(EXISTS (SELECT 1 FROM club_year_members m WHERE m."userId" = u.id AND m.year = ${year}) OR (${year === current} AND u."memberStatus" IN ('ACTIVE', 'PAUSED')))`
  const rows = await db.$queryRaw<PersonRow[]>`
    WITH helped AS (
      SELECT DISTINCT ON (o."userId") o."userId", o.label, e.title, y.year
      FROM event_organizers o
      JOIN events e ON e.id = o."eventId"
      LEFT JOIN year_programs p ON p."eventId" = e.id
      CROSS JOIN LATERAL (SELECT COALESCE(p.year, ${schoolYearSql(sql`e."startAt"`)}) AS year) y
      CROSS JOIN LATERAL (SELECT ${fold(sql`concat_ws(' ', o.label, e.title)`)} AS hay) f
      WHERE ${has(sql`f.hay`)} AND ${inScope(sql`e."departmentId"`)} AND ${inYear(sql`y.year`)} AND e.status <> 'CANCELLED'
      ORDER BY o."userId", e."startAt" DESC
    )
    SELECT u.id, u."fullName", u."avatarUrl", u."memberStatus"::text AS "memberStatus", u."joinedAt", d.name AS department,
      h.label, h.title AS "eventTitle", h.year, ${phrase(sql`f.name`)} AS exact, COUNT(*) OVER()::int AS total
    FROM users u
    LEFT JOIN departments d ON d.id = u."departmentId"
    LEFT JOIN helped h ON h."userId" = u.id
    CROSS JOIN LATERAL (SELECT ${fold(sql`u."fullName"`)} AS name, ${fold(sql`concat_ws(' ', u."fullName", u."studentId")`)} AS hay) f
    WHERE ${inScope(sql`u."departmentId"`)}
      AND (h."userId" IS NOT NULL OR ((${has(sql`f.hay`)} OR ${hasPhone(sql`u."phoneNumber"`)}) AND ${joinedYear}))
    ORDER BY exact DESC, h.year DESC NULLS LAST, u."fullName", u.id
    LIMIT ${LIMIT}`
  return group(rows, (row) => {
    const did = row.label && `${row.label.charAt(0).toLowerCase()}${row.label.slice(1)} ${row.eventTitle}`
    const note = [row.department ? `Ban ${row.department.replace(/^Ban\s+/i, '')}` : 'Chưa vào ban nào', did || LEFT_NOTE[row.memberStatus] || (row.joinedAt && `vào CLB năm học ${schoolYearOf(row.joinedAt)}-${schoolYearOf(row.joinedAt) + 1}`)]
    return { id: row.id, kind: 'MEMBER' as const, title: row.fullName, note: note.filter(Boolean).join(', '), year: row.year, manual: false, avatarUrl: row.avatarUrl, exact: row.exact }
  })
}

type ContactRow = Counted & { id: string; fullName: string; avatarUrl: string | null; pastRole: string | null; affiliation: string | null; graduatedYear: number | null; part: string | null; eventTitle: string | null; year: number | null; exact: boolean }

/** Hồ sơ quanh CLB, chỉ Ban Chủ nhiệm xem (docs/02 mục 7). Cựu thành viên có tài khoản đã nằm trong danh sách thành viên. */
async function findContacts({ year, has, phrase, hasPhone, inYear }: Query, partners: boolean) {
  const kind = partners ? sql`'PARTNER' = ANY(c.groups)` : sql`NOT ('PARTNER' = ANY(c.groups)) AND c."userId" IS NULL`
  const joinedEvents = (extra: Sql) => sql`
    SELECT ec.part, e.title, y.year, e."startAt"
    FROM event_contacts ec
    JOIN events e ON e.id = ec."eventId"
    LEFT JOIN year_programs p ON p."eventId" = e.id
    CROSS JOIN LATERAL (SELECT COALESCE(p.year, ${schoolYearSql(sql`e."startAt"`)}) AS year) y
    WHERE ec."contactId" = c.id AND ${inYear(sql`y.year`)} AND ${extra}
    ORDER BY e."startAt" DESC
    LIMIT 1`
  const rows = await db.$queryRaw<ContactRow[]>`
    SELECT c.id, n.name AS "fullName", u."avatarUrl", c."pastRole", c.affiliation, c."graduatedYear", h.part, h.title AS "eventTitle", COALESCE(h.year, l.year) AS year,
      ${phrase(sql`f.name`)} AS exact, COUNT(*) OVER()::int AS total
    FROM contacts c
    LEFT JOIN users u ON u.id = c."userId"
    CROSS JOIN LATERAL (SELECT COALESCE(u."fullName", c."fullName") AS name) n
    CROSS JOIN LATERAL (SELECT ${fold(sql`n.name`)} AS name, ${fold(sql`concat_ws(' ', n.name, c.affiliation, c."pastRole")`)} AS hay) f
    LEFT JOIN LATERAL (${joinedEvents(has(fold(sql`concat_ws(' ', ec.part, e.title)`)))}) h ON TRUE
    LEFT JOIN LATERAL (${joinedEvents(sql`TRUE`)}) l ON TRUE
    WHERE c."mergedIntoId" IS NULL AND ${kind}
      AND (h.year IS NOT NULL OR ((${has(sql`f.hay`)} OR ${hasPhone(sql`COALESCE(u."phoneNumber", c."phoneNumber")`)}) AND ${year === null ? sql`TRUE` : sql`(l.year IS NOT NULL OR c."graduatedYear" - 1 = ${year})`}))
    ORDER BY exact DESC, year DESC NULLS LAST, n.name, c.id
    LIMIT ${LIMIT}`
  return group(rows, (row) => ({
    id: row.id,
    kind: 'CONTACT' as const,
    title: row.fullName,
    note: (row.eventTitle ? [row.part, row.eventTitle].filter(Boolean).join(', ') : (partners ? row.affiliation : (row.pastRole ?? row.affiliation))) ?? '',
    year: row.year ?? (!partners && row.graduatedYear ? row.graduatedYear - 1 : null),
    manual: !partners,
    avatarUrl: row.avatarUrl,
    exact: row.exact,
  }))
}

type DocumentRow = Counted & { id: string; title: string; category: string; updatedAt: Date; year: number; exact: boolean }

async function findDocuments({ board, has, phrase, inScope, inYear }: Query) {
  const rows = await db.$queryRaw<DocumentRow[]>`
    SELECT d.id, d.title, d.category, d."updatedAt", y.year, ${phrase(sql`f.title`)} AS exact, COUNT(*) OVER()::int AS total
    FROM documents d
    LEFT JOIN events e ON e.id = d."eventId"
    LEFT JOIN year_programs p ON p."eventId" = e.id
    CROSS JOIN LATERAL (SELECT COALESCE(p.year, ${schoolYearSql(sql`COALESCE(e."startAt", d."createdAt")`)}) AS year) y
    CROSS JOIN LATERAL (SELECT ${fold(sql`d.title`)} AS title, ${fold(sql`concat_ws(' ', d.title, d.category, d.description)`)} AS hay) f
    WHERE d.status = 'ACTIVE' AND (${board} OR (d.scope = 'DEPARTMENT' AND ${inScope(sql`d."departmentId"`)}))
      AND ${has(sql`f.hay`)} AND ${inYear(sql`y.year`)}
    ORDER BY exact DESC, d."updatedAt" DESC, d.id
    LIMIT ${LIMIT}`
  return group(rows, (row) => ({ id: row.id, kind: 'DOCUMENT' as const, title: row.title, note: `${row.category}, cập nhật ${vnDate.format(row.updatedAt)}`, year: row.year, manual: false, report: false, sortAt: row.updatedAt, exact: row.exact }))
}

type PaperRow = Counted & { id: string; title: string; kind: string; status: string; statusDate: Date; year: number }
const PAPER_STATUS: Record<string, string> = { SUBMITTED: 'Đã nộp', APPROVED: 'Đã duyệt', RETURNED: 'Bị trả lại' }

/** Giấy tờ nộp trường của từng buổi, mở ra là buổi đó. */
async function findPapers({ has, inScope, inYear }: Query) {
  const rows = await db.$queryRaw<PaperRow[]>`
    SELECT e.id, t.title, ep.kind::text AS kind, ep.status::text AS status, ep."statusDate", y.year, COUNT(*) OVER()::int AS total
    FROM event_papers ep
    JOIN events e ON e.id = ep."eventId"
    LEFT JOIN year_programs p ON p."eventId" = e.id
    CROSS JOIN LATERAL (SELECT COALESCE(p.year, ${schoolYearSql(sql`e."startAt"`)}) AS year) y
    CROSS JOIN LATERAL (SELECT concat_ws(' ', CASE ep.kind WHEN 'PLAN' THEN 'Kế hoạch' WHEN 'PROPOSAL' THEN 'Tờ trình' WHEN 'ROOM' THEN 'Giấy mượn phòng' WHEN 'BUDGET' THEN 'Dự trù kinh phí' ELSE 'Báo cáo sau' END, e.title) AS title) t
    WHERE ${has(fold(sql`t.title`))} AND ${inScope(sql`e."departmentId"`)} AND ${inYear(sql`y.year`)}
    ORDER BY ep."statusDate" DESC, ep.id
    LIMIT ${LIMIT}`
  return group(rows, (row) => ({ id: row.id, kind: 'PAPER' as const, title: row.title, note: `${PAPER_STATUS[row.status]} ${vnDate.format(row.statusDate)}`, year: row.year, manual: false, report: row.kind === 'REPORT', sortAt: row.statusDate, exact: true }))
}

type PostRow = Counted & { id: string; title: string; status: string; scope: string; year: number; exact: boolean }

async function findPosts({ has, phrase, inScope, inYear }: Query) {
  const rows = await db.$queryRaw<PostRow[]>`
    SELECT p.id, p.title, p.status::text AS status, p.scope::text AS scope, y.year, ${phrase(sql`f.title`)} AS exact, COUNT(*) OVER()::int AS total
    FROM posts p
    CROSS JOIN LATERAL (SELECT ${schoolYearSql(sql`COALESCE(p."publishedAt", p."createdAt")`)} AS year) y
    CROSS JOIN LATERAL (SELECT ${fold(sql`p.title`)} AS title, ${fold(sql`concat_ws(' ', p.title, p.summary)`)} AS hay) f
    WHERE ${has(sql`f.hay`)} AND ${inScope(sql`p."departmentId"`)} AND ${inYear(sql`y.year`)}
    ORDER BY exact DESC, COALESCE(p."publishedAt", p."createdAt") DESC, p.id
    LIMIT ${LIMIT}`
  return group(rows, (row) => ({
    id: row.id,
    kind: 'POST' as const,
    title: row.title,
    note: row.status === 'DRAFT' ? 'Bản nháp' : row.status === 'ARCHIVED' ? 'Đã cất' : row.scope === 'PUBLIC' ? 'Trên web' : 'Thông báo nội bộ',
    year: row.year,
    manual: false,
  }))
}

/** Gộp hai nguồn thành một nhóm: khớp cả cụm trước, rồi tới mới nhất. */
function merge<T extends Item & { sortAt: Date; exact: boolean }>(...groups: Group<T>[]) {
  const items = groups
    .flatMap((part) => part.items)
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.sortAt.getTime() - a.sortAt.getTime())
    .slice(0, LIMIT)
    .map(({ sortAt: _sortAt, exact: _exact, ...item }) => item)
  return { total: groups.reduce((sum, part) => sum + part.total, 0), items }
}

export async function searchAdmin(request: FastifyRequest) {
  const user = currentUser(request)
  const { q, year = null } = searchSchema.parse(request.body)
  const phrase = foldVi(q).replace(/\s+/g, ' ')
  const words = phrase.split(' ')
  const digits = /^[\d\s.+()-]+$/.test(q) ? q.replace(/\D/g, '').replace(/^84/, '0') : ''
  const managed = departmentScope(user).departmentId?.in
  const query: Query = {
    board: hasRole(user, 'BOARD'),
    current: await currentYear(),
    year,
    has: (folded) => sql`(${join(words.map((word) => sql`strpos(${folded}, ${word}) > 0`), ' AND ')})`,
    phrase: (folded) => sql`(strpos(${folded}, ${phrase}) > 0)`,
    hasPhone: (column) => (digits.length < 4 ? sql`FALSE` : sql`COALESCE(strpos(regexp_replace(regexp_replace(${column}, '\\D', '', 'g'), '^84', '0'), ${digits}) > 0, FALSE)`),
    inScope: (department) => (managed ? sql`COALESCE(${department} = ANY(${managed}::text[]), FALSE)` : sql`TRUE`),
    inYear: (column) => (year === null ? sql`TRUE` : sql`${column} = ${year}`),
  }
  // Quản trị viên kỹ thuật không đọc giấy tờ nghiệp vụ, kể cả khi còn quản lý một ban.
  const papers = !hasRole(user, 'TECH_ADMIN')
  const [events, programs, members, contacts, documents, eventPapers, posts, partners] = await Promise.all([
    findEvents(query),
    findPrograms(query),
    findMembers(query),
    query.board ? findContacts(query, false) : NONE,
    papers ? findDocuments(query) : NONE,
    papers ? findPapers(query) : NONE,
    findPosts(query),
    query.board ? findContacts(query, true) : NONE,
  ])
  const people = [...members.items, ...contacts.items].sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, LIMIT)
  return {
    events: merge<(typeof events)['items'][number] | (typeof programs)['items'][number]>(events, programs),
    people: { total: members.total + contacts.total, items: people.map(({ exact: _exact, ...item }) => item) },
    documents: merge<(typeof documents)['items'][number] | (typeof eventPapers)['items'][number]>(documents, eventPapers),
    posts,
    partners: { total: partners.total, items: partners.items.map(({ exact: _exact, ...item }) => item) },
  }
}
