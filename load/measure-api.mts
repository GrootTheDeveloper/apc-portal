// Đo từng đường API trên database do `seed-large.mts` nạp: số truy vấn, p95 và cỡ phản hồi. Cột "5 dòng" và "100 dòng" lệch
// nhau nghĩa là số truy vấn tăng theo số dòng. Chạy từ gốc repo:
//   DATABASE_URL=postgresql://.../apc_l pnpm --filter @apc/api exec tsx ../../load/measure-api.mts [chữ có trong đường dẫn]
import { randomBytes } from 'node:crypto'

import { buildApp } from '../apps/api/src/app.js'
import { loadConfig } from '../apps/api/src/config.js'
import { db } from '../apps/api/src/db/client.js'
import { createMemoryStorage } from '../apps/api/src/modules/files/storage.js'
import { openSession } from './login.mjs'

const RUNS = 20
const only = process.argv[2] ?? ''
const config = loadConfig()

// Client của ứng dụng không bật nhật ký truy vấn; bật từ ngoài ở đây trước khi nó kết nối lần đầu.
let queries: string[] = []
const inner = db as unknown as { _engineConfig: Record<string, unknown>; _engine: Record<string, unknown> & { config: Record<string, unknown> }; $on(event: 'query', run: (event: { query: string }) => void): void }
inner._engineConfig.logQueries = inner._engine.logQueries = inner._engine.config.logQueries = true
inner.$on('query', ({ query }) => { if (!/^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|DEALLOCATE)/.test(query)) queries.push(query) })

const app = buildApp(config, { storage: createMemoryStorage().storage, logStream: { write() {} } })
const routes: string[] = []
app.addHook('onRoute', ({ method, url }) => { if ([method].flat().includes('GET')) routes.push(url) })
await app.ready()

const cookies = { board: await openSession('board'), member: await openSession('gia.minh'), techadmin: await openSession('techadmin') }
type Who = keyof typeof cookies | 'guest'

const first = async <T,>(row: Promise<T | null>) => (await row) ?? ({ id: 'khong-co', slug: 'khong-co', shareCode: 'khong-co' } as unknown as T)
const big = await db.event.findUniqueOrThrow({ where: { slug: 'tai-buoi-0040' } })
const upcoming = await db.event.findUniqueOrThrow({ where: { slug: 'tai-buoi-0005' } })
const application = await db.membershipApplication.findFirstOrThrow({ where: { status: 'INTERVIEW', applicantEmail: { startsWith: 'ung.vien' } } })
const person = await db.user.findUniqueOrThrow({ where: { username: 'tai.0000' } })
await db.user.update({ where: { id: person.id }, data: { shareCode: person.shareCode ?? randomBytes(8).toString('hex') } })
const shared = await db.user.findUniqueOrThrow({ where: { id: person.id } })
const year = await first(db.clubYear.findFirst({ orderBy: { startYear: 'desc' } }))
const project = await db.project.findUniqueOrThrow({ where: { slug: 'tai-du-an-0000' } })
const news = await db.post.findUniqueOrThrow({ where: { slug: 'tai-bai-0001' } })
const internal = await db.post.findUniqueOrThrow({ where: { slug: 'tai-bai-0000' } })
const round = await db.recruitmentRound.findUniqueOrThrow({ where: { id: application.recruitmentRoundId } })
const ids: [string, string][] = [
  ['/admin/recruitment/', application.recruitmentRoundId], ['/admin/events/', big.id], ['/portal/events/', big.id], ['/public/events/', upcoming.slug],
  ['/public/news/', news.slug], ['/public/projects/', project.slug], ['/public/recruitment-rounds/', round.slug], ['/admin/content/posts/', news.id],
  ['/admin/content/projects/', project.id], ['/portal/announcements/', internal.id], ['/portal/feed/', (await first(db.feedPost.findFirst({ orderBy: { createdAt: 'desc' } }))).id],
  ['/admin/documents/', (await first(db.document.findFirst({ where: { scope: 'CLUB' } }))).id], ['/portal/documents/', (await first(db.document.findFirst({ where: { scope: 'CLUB' } }))).id],
  ['/admin/audit-logs/', (await first(db.auditLog.findFirst())).id], ['/admin/data-requests/', (await first(db.dataRequest.findFirst())).id],
  ['/admin/years/', String(year.startYear)], ['/public/members/', shared.shareCode!], ['/admin/', person.id], ['/portal/', person.id], ['/public/', shared.shareCode!],
]
const fill = (route: string) => {
  const id = ids.find(([prefix]) => route.startsWith(prefix))?.[1] ?? 'khong-co'
  return route.replace(':applicationId', application.id).replace(':term', '1').replace(/:userId/, person.id).replace(/:(id|slug|code|startYear)\b/, id)
}

async function send(who: Who, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) {
  queries = []
  const start = performance.now()
  const response = await app.inject({ method, url, headers: { origin: config.WEB_URL }, ...(who === 'guest' ? {} : { cookies: { apc_session: cookies[who] } }), ...(payload ? { payload } : {}) })
  const ms = performance.now() - start
  // Sự kiện truy vấn tới sau phản hồi một nhịp.
  await new Promise((resolve) => setTimeout(resolve, 3))
  return { status: response.statusCode, ms, kb: response.rawPayload.length / 1024, count: queries.length, queries, body: response.body }
}
const at = (times: number[], share: number) => times.sort((a, b) => a - b)[Math.ceil(times.length * share) - 1]!

const rows: { route: string; status: number; few: number; many: number; half: number; ms: number; kb: number }[] = []
for (const route of [...new Set(routes)].filter((url) => url.includes(only) && !/_test|\*|download|\/preview/.test(url)).sort()) {
  const who: Who = route.startsWith('/admin') ? (/system|audit|email/.test(route) ? 'techadmin' : 'board') : route.startsWith('/portal') || route.startsWith('/auth') ? 'member' : 'guest'
  const url = fill(route)
  const few = await send(who, 'GET', `${url}?page=1&pageSize=5`)
  const paged = few.status === 200
  const many = paged ? `${url}?page=1&pageSize=100` : url
  await send(who, 'GET', many)
  const runs = []
  for (let i = 0; i < RUNS; i++) runs.push(await send(who, 'GET', many))
  const last = runs.at(-1)!
  rows.push({ route, status: last.status, few: paged ? few.count : last.count, many: last.count, half: at(runs.map((run) => run.ms), 0.5), ms: at(runs.map((run) => run.ms), 0.95), kb: last.kb })
  if (process.env.SQL && last.count > few.count) console.log(route, [...new Set(last.queries)].map((query) => query.slice(0, 160)).join('\n   '))
}
console.log('| Đường | Mã | Truy vấn 5 dòng | Truy vấn 100 dòng | p95 (ms) | KB |\n| --- | --- | --- | --- | --- | --- |')
for (const row of rows.sort((a, b) => b.half - a.half)) console.log(`| ${row.route} | ${row.status} | ${row.few} | ${row.many} | ${row.half.toFixed(0)} | ${row.ms.toFixed(0)} | ${row.kb.toFixed(1)} |`)

// Thao tác ghi, mỗi việc một lần trên dữ liệu thật nên chạy lại phải nạp lại database.
if (!only) {
  const seats = await db.eventRegistration.findMany({ where: { eventId: big.id }, select: { id: true, attendanceStatus: true } })
  const people = await db.membershipApplication.findMany({ where: { status: 'INTERVIEW', decision: null, applicantEmail: { startsWith: 'ung.vien' } }, take: 100, select: { id: true, updatedAt: true, desiredDepartmentId: true } })
  const post = ids.find(([prefix]) => prefix === '/portal/feed/')![1]
  const future = await db.event.findFirstOrThrow({ where: { slug: 'tai-buoi-0002' } })
  const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
  const writes: [string, Who, 'POST' | 'PATCH', string, object?][] = [
    ['Đăng nhập', 'guest', 'POST', '/auth/login', { username: 'tai.0001', password: process.env.SEED_PASSWORD }],
    ['Đăng bài lên bảng tin', 'board', 'POST', '/portal/feed', { audience: 'ALL', body: 'Chào cả nhà.' }],
    ['Bình luận', 'member', 'POST', `/portal/feed/${post}/comments`, { body: 'Hay quá.' }],
    ['Thả tim', 'member', 'POST', `/portal/feed/${post}/like`, {}],
    ['Giữ chỗ buổi', 'member', 'POST', `/portal/events/${future.id}/registrations`, {}],
    ['Ghi có mặt 100 người', 'board', 'PATCH', `/admin/events/${big.id}/attendance`, { marks: seats.slice(0, 100).map(({ id, attendanceStatus }) => ({ registrationId: id, from: attendanceStatus, to: attendanceStatus === 'PRESENT' ? 'ABSENT' : 'PRESENT' })) }],
    ['Chốt điểm danh 100 người', 'board', 'POST', `/admin/events/${big.id}/attendance/finalize`, {}],
    ['Hủy buổi có 100 người', 'board', 'POST', `/admin/events/${upcoming.id}/cancel`, { reason: 'Trường đóng cửa' }],
    [`Chốt kết quả ${people.length} đơn`, 'board', 'POST', `/admin/recruitment/${round.id}/decisions`, { items: people.map((row) => ({ applicationId: row.id, updatedAt: row.updatedAt.toISOString(), decision: 'ACCEPT', departmentId: row.desiredDepartmentId })), firstMeetingAt: soon(20), replyDueAt: soon(10) }],
  ]
  console.log('\n| Thao tác ghi | Mã | Truy vấn | ms |\n| --- | --- | --- | --- |')
  for (const [name, who, method, url, payload] of writes) {
    const run = await send(who, method, url, payload)
    console.log(`| ${name} | ${run.status} | ${run.count} | ${run.ms.toFixed(0)} |${run.status >= 400 ? ` ${run.body.slice(0, 200)}` : ''}`)
  }
}

await app.close()
await db.$disconnect()
