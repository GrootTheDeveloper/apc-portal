import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { db } from '../src/db/client.js'
import { createSession, SESSION_COOKIE } from '../src/modules/auth/session.js'
import { createMemoryStorage } from '../src/modules/files/storage.js'
import { passTwoFactor } from './twoFactor.js'

// Đi qua MỌI route đang đăng ký. Thêm route thì thêm vào ACCESS, route có id của một bản ghi thì thêm vào SCOPED:
// quên khai là đỏ. Danh sách lấy từ Fastify nên không route nào lọt.
const routes = vi.hoisted(() => [] as { method: string; url: string }[])
vi.mock('fastify', async (importOriginal) => {
  const real = await importOriginal<typeof import('fastify')>()
  const build = (options: Parameters<typeof real.default>[0]) => {
    const app = real.default(options)
    app.addHook('onRoute', ({ method, url }) => {
      for (const one of [method].flat()) if (one !== 'HEAD' && one !== 'OPTIONS') routes.push({ method: one, url })
    })
    return app
  }
  return { ...real, default: build, fastify: build }
})

const PEOPLE = ['guest', 'locked', 'boardNoCode', 'alumni', 'member', 'manager', 'press', 'tech', 'board'] as const
type Person = (typeof PEOPLE)[number]

/** Ai qua được cửa của từng mức. `manager` là trưởng ban của ban KHÁC với mọi bản ghi mẫu bên dưới. */
const LEVELS = {
  public: PEOPLE,
  /** chỉ khách chưa đăng nhập */
  visitor: ['guest', 'locked'],
  /** có phiên là đủ, kể cả phiên chưa nhập mã */
  session: ['boardNoCode', 'alumni', 'member', 'manager', 'press', 'tech', 'board'],
  /** phần của chính mình, cựu thành viên vẫn dùng */
  own: ['alumni', 'member', 'manager', 'press', 'tech', 'board'],
  /** chỉ người đã ra trường */
  alumni: ['alumni'],
  member: ['member', 'manager', 'press', 'tech', 'board'],
  staff: ['manager', 'press', 'tech', 'board'],
  manager: ['manager', 'press', 'board'],
  web: ['press', 'board'],
  operators: ['tech', 'board'],
  board: ['board'],
  tech: ['tech'],
} as const satisfies Record<string, readonly Person[]>
type Level = keyof typeof LEVELS

const ACCESS: Record<Level, string> = {
  public: `
    GET /public/contests
    GET /public/contests/:slug
    POST /public/event-registrations/public-name
    POST /public/event-registrations/update
    POST /auth/login
    POST /auth/password-link
    POST /auth/password-link/check
    POST /auth/password-link/use
    GET /health
    GET /public/_test/500
    GET /public/about
    POST /public/applications/reply
    POST /public/applications/withdraw
    POST /public/certificates/verify
    POST /public/check-ins
    POST /public/check-ins/lookup
    POST /public/event-registrations/cancel
    POST /public/event-registrations/certificate
    GET /public/events
    GET /public/events/:slug
    POST /public/events/:slug/registrations
    GET /public/files/:id
    GET /public/files/:id/share.jpg
    GET /public/home
    POST /public/lookup
    GET /public/members
    GET /public/members/:code/avatar
    GET /public/members/:code/cover
    GET /public/members/alumni/:id/photo
    POST /public/members/by-code
    GET /public/members/featured
    GET /public/news
    GET /public/news/:slug
    GET /public/page-head
    GET /public/projects
    GET /public/projects/:slug
    GET /public/projects/:slug/members/:userId/avatar
    POST /public/recruitment-invites/lookup
    POST /public/recruitment-reminders
    POST /public/recruitment-reminders/cancel
    GET /public/recruitment-rounds
    GET /public/recruitment-rounds/:slug
    GET /public/robots.txt
    GET /public/search
    GET /public/site
    GET /public/sitemap.xml
    POST /public/surveys
    POST /public/surveys/comment
    POST /public/surveys/lookup
    GET /public/years`,
  visitor: `
    POST /public/recruitment-rounds/:slug/applications`,
  session: `
    POST /auth/activate
    POST /auth/logout
    GET /auth/me
    POST /auth/two-factor/confirm
    POST /auth/two-factor/setup
    POST /auth/two-factor/verify`,
  own: `
    POST /portal/me/achievements
    PATCH /portal/me/achievements/:id
    GET /portal/me/achievements/:id/proofs/:proofId
    DELETE /portal/me/achievements/:id
    GET /portal/me/showcase
    PUT /portal/me/showcase
    POST /auth/change-password
    GET /auth/sessions
    POST /auth/sessions/:id/revoke
    POST /auth/sessions/revoke-others
    POST /auth/two-factor/recovery-codes
    GET /auth/two-factor/status
    POST /portal/certificates
    GET /portal/certificates/:id
    GET /portal/data-requests
    POST /portal/data-requests
    GET /portal/data-requests/:id
    GET /portal/exports/:id/download
    POST /portal/files
    GET /portal/files/:id
    GET /portal/me/activity
    GET /portal/me/card
    POST /portal/me/data-export
    GET /portal/me/journey
    GET /portal/me/profile
    PATCH /portal/me/profile
    GET /portal/privacy/consents
    PUT /portal/privacy/consents`,
  alumni: `
    GET /portal/me/alumni
    POST /portal/me/alumni`,
  member: `
    POST /portal/handover/:itemId/accept
    POST /portal/me/card/rotate
    POST /portal/me/featured-invite
    GET /portal/me/roles
    GET /portal/notifications
    POST /portal/notifications/read
    GET /portal/announcements
    GET /portal/announcements/:id
    POST /portal/check-in
    POST /portal/check-in/lookup
    GET /portal/department
    POST /portal/department/tasks
    POST /portal/department/tasks/:id/archive
    POST /portal/department/tasks/:id/done
    GET /portal/documents
    GET /portal/documents/:id
    GET /portal/documents/:id/versions/:versionId/download
    GET /portal/events
    GET /portal/events/:id
    POST /portal/events/:id/appeal
    POST /portal/events/:id/appeal/cancel
    POST /portal/events/:id/busy
    POST /portal/events/:id/busy/cancel
    GET /portal/events/:id/my-attendance
    POST /portal/events/:id/registrations
    POST /portal/events/:id/registrations/cancel
    POST /portal/events/:id/survey
    GET /portal/feed
    PATCH /portal/feed/:id
    POST /portal/feed/:id/archive
    GET /portal/feed/:id/comments
    POST /portal/feed/:id/comments
    POST /portal/feed/:id/hide
    GET /portal/feed/:id/image
    POST /portal/feed/:id/like
    POST /portal/feed/:id/pin
    POST /portal/feed/:id/restore
    POST /portal/feed/:id/unpin
    POST /portal/feed/comments/:id/hide
    POST /portal/feed/comments/:id/like
    POST /portal/feed/comments/:id/restore
    GET /portal/me/home
    POST /portal/me/onboarding
    GET /portal/members
    GET /portal/members/:id
    GET /portal/members/skills
    GET /portal/projects/:id
    POST /portal/projects/:id/logs`,
  staff: `
    GET /admin/today`,
  manager: `
    POST /admin/events/:id/certificates
    GET /admin/events/:id/contestants
    PATCH /admin/events/:id/contestants/:registrationId
    PUT /admin/events/:id/judge-accounts
    POST /admin/events/:id/prizes
    PATCH /admin/events/:id/prizes/:prizeId
    PUT /admin/events/:id/prizes/:prizeId/winners
    GET /admin/events/:id/results
    POST /admin/events/:id/results/publish
    PUT /admin/events/:id/scores/:round
    POST /admin/events/:id/scores/inspect
    GET /admin/content/posts
    POST /admin/content/posts
    GET /admin/content/posts/:id
    PATCH /admin/content/posts/:id
    PATCH /admin/content/posts/:id/status
    GET /admin/content/posts/events
    GET /admin/content/projects
    POST /admin/content/projects
    GET /admin/content/projects/:id
    PATCH /admin/content/projects/:id
    GET /admin/content/projects/:id/internal
    PATCH /admin/content/projects/:id/internal
    POST /admin/content/projects/:id/members
    PATCH /admin/content/projects/:id/members/:userId
    POST /admin/content/projects/:id/milestones
    PATCH /admin/content/projects/:id/milestones/:milestoneId
    GET /admin/content/projects/member-options
    GET /admin/documents
    POST /admin/documents
    GET /admin/documents/:id
    PATCH /admin/documents/:id
    POST /admin/documents/:id/archive
    POST /admin/documents/:id/restore
    GET /admin/documents/:id/versions
    POST /admin/documents/:id/versions
    POST /admin/documents/:id/versions/:versionId/restore
    GET /admin/documents/targets
    GET /admin/email-deliveries
    GET /admin/email-deliveries/:id
    GET /admin/events
    POST /admin/events
    GET /admin/events/:id
    PATCH /admin/events/:id
    POST /admin/events/:id/archive
    GET /admin/events/:id/attendance
    PATCH /admin/events/:id/attendance
    POST /admin/events/:id/attendance/finalize
    POST /admin/events/:id/cancel
    POST /admin/events/:id/check-in/open
    POST /admin/events/:id/claims/:registrationId
    GET /admin/events/:id/notices
    POST /admin/events/:id/notices/:registrationId
    PUT /admin/events/:id/organizers/:userId
    DELETE /admin/events/:id/organizers/:userId
    PUT /admin/events/:id/papers/:kind
    GET /admin/events/:id/papers/:kind/file
    POST /admin/events/:id/people/search
    POST /admin/events/:id/postpone
    GET /admin/events/:id/prep
    GET /admin/events/:id/prep/people
    POST /admin/events/:id/publish
    POST /admin/events/:id/recap
    POST /admin/events/:id/registrations
    PATCH /admin/events/:id/registrations/:registrationId/attendance
    POST /admin/events/:id/registrations/emails
    POST /admin/events/:id/registrations/export
    POST /admin/events/:id/registrations/search
    POST /admin/events/:id/repeat
    POST /admin/events/:id/request-publish
    POST /admin/events/:id/restore
    GET /admin/events/:id/screen
    GET /admin/events/:id/summary
    POST /admin/events/:id/summary/export
    POST /admin/events/:id/survey/open
    GET /admin/events/:id/survey/screen
    POST /admin/events/:id/tasks
    PATCH /admin/events/:id/tasks/:taskId
    POST /admin/events/:id/tasks/from-template
    PATCH /admin/events/:id/wrap-up
    GET /admin/follow-ups
    GET /admin/members/:id
    GET /admin/members/:id/consents
    PUT /admin/members/:id/consents
    GET /admin/members/counts
    POST /admin/members/search
    GET /admin/recruitment
    GET /admin/recruitment/:id
    GET /admin/recruitment/:id/applications
    GET /admin/recruitment/:id/applications/:applicationId
    PATCH /admin/recruitment/:id/applications/:applicationId/review
    POST /admin/recruitment/:id/applications/:applicationId/status
    POST /admin/recruitment/:id/applications/export
    POST /admin/recruitment/:id/applications/search
    GET /admin/recruitment/:id/interviewers
    GET /admin/recruitment/:id/interviews
    POST /admin/recruitment/:id/interviews
    PATCH /admin/recruitment/:id/interviews/:interviewId
    PUT /admin/recruitment/:id/interviews/:interviewId/assessment
    POST /admin/recruitment/:id/interviews/:interviewId/invited
    POST /admin/recruitment/:id/interviews/:interviewId/no-show
    GET /admin/recruitment/:id/invites
    POST /admin/recruitment/:id/invites
    POST /admin/recruitment/:id/invites/:inviteId/cancel
    GET /admin/recruitment/:id/preview
    POST /admin/search
    GET /admin/years/:startYear/programs
    GET /admin/years/:startYear/reviews/:term
    PUT /admin/years/:startYear/reviews/:term/:userId
    POST /admin/years/:startYear/reviews/:term/fill
    POST /portal/feed
    GET /portal/feed/audiences`,
  web: `
    GET /admin/organization/featured-content
    PUT /admin/organization/featured-content
    POST /admin/organization/featured-content/preview
    GET /admin/website
    GET /admin/website/pages/:key
    PUT /admin/website/pages/:key
    GET /admin/website/preview
    POST /admin/website/publish
    GET /admin/website/versions/:id
    POST /admin/website/versions/:id/restore`,
  operators: `
    GET /admin/access-control
    GET /admin/access-control/permissions
    GET /admin/access-control/roles
    GET /admin/access-control/two-factor-resets
    GET /admin/accounts
    GET /admin/accounts/:id
    POST /admin/accounts/:id/lock
    POST /admin/accounts/:id/revoke-sessions
    GET /admin/accounts/:id/roles
    POST /admin/accounts/revoke-all-sessions
    GET /admin/audit-logs
    GET /admin/audit-logs/:id
    POST /admin/audit-logs/:id/metadata
    POST /admin/audit-logs/search
    POST /admin/email-deliveries/:id/retry
    GET /admin/email/status
    POST /admin/email/test
    GET /admin/system/status`,
  board: `
    GET /admin/achievements
    GET /admin/achievements/:id/proofs/:proofId
    POST /admin/achievements/:id/approve
    POST /admin/achievements/:id/return
    GET /admin/ledger
    GET /admin/ledger/options
    POST /admin/ledger
    PATCH /admin/ledger/:id
    GET /admin/ledger/:id/receipt
    POST /admin/ledger/events/:eventId/export
    POST /admin/ledger/export
    GET /admin/shared-assets
    POST /admin/shared-assets
    PATCH /admin/shared-assets/:id
    GET /admin/years/:startYear/handover
    PATCH /admin/years/:startYear/handover
    POST /admin/years/:startYear/handover/export
    POST /admin/years/:startYear/handover/schedule
    POST /admin/years/:startYear/rollover
    PUT /admin/years/:startYear/rollover/members
    POST /admin/years/import/commit
    GET /admin/years/import/template
    POST /admin/years/import/validate
    GET /admin/years/rollover
    POST /admin/access-control/:decisionId/cancel
    POST /admin/accounts
    POST /admin/accounts/:id/deactivate
    POST /admin/accounts/:id/reset-password
    POST /admin/accounts/:id/roles
    POST /admin/accounts/:id/roles/:roleId/change-department
    POST /admin/accounts/:id/roles/:roleId/expiry
    POST /admin/accounts/:id/roles/:roleId/revoke
    POST /admin/accounts/:id/two-factor-reset
    POST /admin/accounts/:id/two-factor-reset/cancel
    POST /admin/accounts/:id/unlock
    GET /admin/accounts/departments
    GET /admin/accounts/expiring-roles
    POST /admin/accounts/invitations
    POST /admin/contacts
    GET /admin/contacts/:id
    PATCH /admin/contacts/:id
    GET /admin/contacts/:id/compare/:otherId
    POST /admin/contacts/:id/consent
    POST /admin/contacts/:id/invite
    POST /admin/contacts/:id/split
    POST /admin/contacts/:id/stop-contact
    POST /admin/contacts/merge
    POST /admin/contacts/not-same
    POST /admin/contacts/search
    PATCH /admin/content/projects/:id/status
    PUT /admin/content/projects/order
    GET /admin/data-requests
    POST /admin/data-requests
    GET /admin/data-requests/:id
    PATCH /admin/data-requests/:id
    POST /admin/data-requests/:id/anonymize
    POST /admin/data-requests/:id/erase
    POST /admin/data-requests/:id/export
    GET /admin/data-requests/:id/found
    GET /admin/data-requests/counts
    GET /admin/data-requests/expiring
    PATCH /admin/follow-ups/:memberId
    PATCH /admin/members/:id
    POST /admin/members/:id/follow-ups
    GET /admin/members/:id/handover
    POST /admin/members/:id/notes
    POST /admin/members/:id/status
    POST /admin/members/:id/status/:changeId/cancel
    POST /admin/members/export
    POST /admin/members/import/commit
    GET /admin/members/import/template
    POST /admin/members/import/validate
    GET /admin/message-templates
    PUT /admin/message-templates/:key
    DELETE /admin/message-templates/:key
    POST /admin/message-templates/:key/test
    GET /admin/mailings
    POST /admin/mailings
    POST /admin/mailings/audience
    GET /admin/mailings/options
    GET /admin/mailings/:id
    PATCH /admin/mailings/:id
    DELETE /admin/mailings/:id
    POST /admin/mailings/:id/test
    POST /admin/mailings/:id/send
    GET /admin/organization/departments
    POST /admin/organization/departments
    GET /admin/organization/departments/:id
    PATCH /admin/organization/departments/:id
    PUT /admin/organization/departments/order
    GET /admin/organization/profile
    PUT /admin/organization/profile
    POST /admin/people/search
    POST /admin/recruitment
    PATCH /admin/recruitment/:id
    POST /admin/recruitment/:id/applications/:applicationId/convert
    POST /admin/recruitment/:id/applications/:applicationId/correct-result
    GET /admin/recruitment/:id/applications/:applicationId/message
    POST /admin/recruitment/:id/applications/:applicationId/reply
    POST /admin/recruitment/:id/applications/:applicationId/result-notified
    POST /admin/recruitment/:id/decisions
    GET /admin/recruitment/:id/import
    POST /admin/recruitment/:id/import/cleanup
    POST /admin/recruitment/:id/import/commit
    POST /admin/recruitment/:id/import/validate
    PATCH /admin/recruitment/:id/questions-draft
    POST /admin/recruitment/:id/questions/publish
    POST /admin/recruitment/:id/status
    GET /admin/recruitment/reminders
    POST /admin/recruitment/reminders/:reminderId/contacted
    GET /admin/website/faces
    POST /admin/website/faces/alumni
    PATCH /admin/website/faces/alumni/:id
    POST /admin/website/faces/alumni/:id/withdraw
    POST /admin/website/faces/invite
    PATCH /admin/website/faces/members/:id
    PUT /admin/website/faces/order
    PATCH /admin/year-programs/:id
    POST /admin/year-programs/:id/event
    GET /admin/years
    GET /admin/years/:startYear
    PATCH /admin/years/:startYear
    POST /admin/years/:startYear/export
    POST /admin/years/:startYear/lock
    GET /admin/years/:startYear/members
    POST /admin/years/:startYear/programs
    POST /admin/years/:startYear/programs/copy
    GET /admin/years/:startYear/programs/options
    POST /admin/years/:startYear/reopen
    GET /admin/years/:startYear/reports/:term
    PATCH /admin/years/:startYear/reports/:term
    POST /admin/years/:startYear/reports/:term/copy
    POST /admin/years/:startYear/reports/:term/export
    POST /admin/years/:startYear/reviews/:term/certificates
    POST /admin/years/:startYear/reviews/:term/finalize
    PATCH /admin/years/:startYear/targets`,
  tech: `
    POST /admin/access-control/:decisionId/execute
    POST /admin/accounts/:id/two-factor-reset/execute
    POST /admin/documents/:id/versions/:versionId/metadata
    POST /admin/email-deliveries/:id/metadata
    POST /admin/email-deliveries/search
    POST /admin/system/restore-drills`,
}
const linesOf = (text: string) => text.split('\n').flatMap((line) => line.trim() || [])
const LEVEL_OF = new Map(Object.entries(ACCESS).flatMap(([level, text]) => linesOf(text).map((key) => [key, level as Level] as const)))
/** Tài liệu giấu hẳn với người giữ quyền kỹ thuật: 404 thay vì 403. */
const HIDDEN_FROM_TECH = /^\w+ \/admin\/documents/
const passes = (person: Person, level: Level) => (LEVELS[level] as readonly Person[]).includes(person)

const tag = randomUUID().slice(0, 8)
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config, { storage: createMemoryStorage().storage })
const tokens = { guest: '' } as Record<Person, string>
const users = {} as Record<Exclude<Person, 'guest'> | 'owner', string>
const ids = {} as Record<
  | 'event' | 'registration' | 'eventTask' | 'task' | 'document' | 'version' | 'post' | 'project' | 'feedPost' | 'comment'
  | 'milestone' | 'invite' | 'delivery' | 'round' | 'application' | 'interview' | 'certificate' | 'dataRequest' | 'exportFile' | 'session' | 'handoverItem' | 'achievement' | 'proof',
  string
>
const newDepartmentIds: string[] = []
/** Năm xa để không đụng bàn giao thật. */
const HANDOVER_YEAR = 2091

/** Tham số không phải mã bản ghi thì phải đúng dạng mới đi tới bước kiểm quyền. */
const PLAIN: Record<string, string> = { startYear: '2031', term: '1', kind: 'PLAN', key: 'khong-co-khoa-nay' }
let count = 0
const BATCH = 12
/** Gọi vài route cùng lúc cho nhanh; `check` trả câu báo lỗi, hoặc null khi đúng. */
async function sweep(keys: string[], check: (key: string) => Promise<string | null>) {
  const wrong: string[] = []
  for (let i = 0; i < keys.length; i += BATCH) wrong.push(...(await Promise.all(keys.slice(i, i + BATCH).map(check))).filter((line) => line !== null))
  return wrong
}

/** Mỗi lượt gọi một địa chỉ riêng để không vướng giới hạn lượt theo IP. Tham số không truyền thì là mã không tồn tại. */
async function call(person: Person, key: string, params: Record<string, string> = {}, payload: object = {}) {
  const [method, path] = key.split(' ') as ['GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', string]
  count += 1
  return app.inject({
    method,
    url: path.replace(/:(\w+)/g, (_, name: string) => params[name] ?? PLAIN[name] ?? randomUUID()),
    remoteAddress: `10.20.${count >> 8}.${count & 255}`,
    ...(method === 'GET' ? {} : { headers: { origin: config.WEB_URL }, payload }),
    ...(tokens[person] ? { cookies: { [SESSION_COOKIE]: tokens[person] } } : {}),
  })
}

beforeAll(async () => {
  await app.ready()
  const department = async (code: string) => {
    const found = await db.department.findUnique({ where: { code } })
    if (found) return found.id
    const { id } = await db.department.create({ data: { name: `Ban ${code}`, code } })
    newDepartmentIds.push(id)
    return id
  }
  const home = await department(`cua-a-${tag}`)
  const other = await department(`cua-b-${tag}`)
  const press = await department('truyen-thong')

  const grant = (userId: string, role: 'BOARD' | 'TECH_ADMIN' | 'DEPARTMENT_MANAGER', departmentId: string | null) =>
    db.userRole.create({ data: { userId, role, departmentId, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
  const person = async (name: keyof typeof users, departmentId: string, role?: 'BOARD' | 'TECH_ADMIN' | 'DEPARTMENT_MANAGER', memberStatus: 'ACTIVE' | 'ALUMNI' = 'ACTIVE') => {
    const username = `${name}-${tag}`.toLowerCase()
    const user = await db.user.create({
      data: { username, email: `${username}@test.local`, passwordHash: 'x', fullName: `Bạn ${name}`, status: 'ACTIVE', mustChangePassword: false, departmentId, memberStatus },
    })
    users[name] = user.id
    if (role) await grant(user.id, role, role === 'DEPARTMENT_MANAGER' ? departmentId : null)
    if (name === 'owner') return
    const { token } = await createSession(user.id, { ipAddress: '10.0.0.1', userAgent: undefined })
    tokens[name] = name === 'board' || name === 'tech' ? await passTwoFactor(token) : token
  }
  await person('owner', home)
  await person('member', other)
  await person('alumni', other, undefined, 'ALUMNI')
  await person('manager', other, 'DEPARTMENT_MANAGER')
  await person('press', press, 'DEPARTMENT_MANAGER')
  await person('tech', other, 'TECH_ADMIN')
  await person('board', other, 'BOARD')
  // Trưởng ban kiêm Ban Chủ nhiệm: chưa nhập mã thì cả vai trưởng ban cũng chưa dùng được.
  await person('boardNoCode', home, 'BOARD')
  await grant(users.boardNoCode, 'DEPARTMENT_MANAGER', home)
  await person('locked', home, 'DEPARTMENT_MANAGER')
  await db.user.update({ where: { id: users.locked }, data: { status: 'LOCKED' } })
  await seedOwned(home)
})

/** Mỗi loại bản ghi một dòng, đều của ban A hoặc của riêng bạn `owner`. */
async function seedOwned(departmentId: string) {
  const owner = users.owner
  const day = 24 * 3600 * 1000
  const now = Date.now()
  const slug = (name: string) => `${name}-${tag}`
  const file = async (purpose: 'DOCUMENT' | 'FEED_IMAGE') =>
    (await db.storedFile.create({ data: { storageKey: slug(purpose), originalName: 'a', mimeType: 'image/png', size: 1, purpose, visibility: 'INTERNAL', scanStatus: 'CLEAN', uploadedById: owner } })).id

  const event = await db.event.create({
    data: {
      title: 'Buổi của ban A', slug: slug('buoi'), description: 'x', eventType: 'Workshop', audience: 'DEPARTMENT', status: 'PUBLISHED', departmentId, createdById: owner,
      startAt: new Date(now + day), endAt: new Date(now + day + 3_600_000), surveyToken: randomUUID(),
    },
  })
  const registration = await db.eventRegistration.create({ data: { eventId: event.id, userId: owner, registrationCode: slug('VE') } })
  const eventTask = await db.departmentTask.create({ data: { eventId: event.id, title: 'Việc của buổi', createdById: owner, assigneeId: owner } })
  await db.eventOrganizer.create({ data: { eventId: event.id, userId: owner, label: 'Dẫn' } })
  const documentFile = await file('DOCUMENT')
  await db.eventPaper.create({ data: { eventId: event.id, kind: 'PLAN', statusDate: new Date(), storedFileId: documentFile } })
  const task = await db.departmentTask.create({ data: { departmentId, title: 'Việc của ban', createdById: owner, assigneeId: owner } })
  const document = await db.document.create({
    data: { title: 'Tài liệu ban A', category: 'Khác', scope: 'DEPARTMENT', departmentId, createdById: owner, versions: { create: { versionNumber: 1, storedFileId: documentFile, uploadedById: owner } } },
    select: { id: true, versions: { select: { id: true } } },
  })
  const post = await db.post.create({
    data: {
      title: 'Thông báo ban A', slug: slug('tin'), summary: 'x', content: 'x', category: 'Thông báo', scope: 'INTERNAL', status: 'PUBLISHED', publishedAt: new Date(),
      audience: 'DEPARTMENT', audienceDepartmentId: departmentId, departmentId, authorId: owner,
    },
  })
  const project = await db.project.create({
    data: {
      title: 'Dự án ban A', slug: slug('du-an'), description: 'x', status: 'PUBLISHED', departmentId, createdById: owner,
      members: { create: { userId: owner } }, milestones: { create: { title: 'Mốc đầu', date: new Date(now) } },
    },
    select: { id: true, milestones: { select: { id: true } } },
  })
  const feedPost = await db.feedPost.create({
    data: { authorId: owner, audience: 'DEPARTMENT', departmentId, body: 'x', imageFileId: await file('FEED_IMAGE'), comments: { create: { authorId: owner, body: 'x' } } },
    select: { id: true, comments: { select: { id: true } } },
  })
  const delivery = await db.notificationDelivery.create({
    data: { type: 'EVENT_CANCELLED', recipient: `thu-${tag}@test.local`, refType: 'EVENT_REGISTRATION', refId: registration.id, departmentId, status: 'FAILED' },
  })
  const round = await db.recruitmentRound.create({
    data: { title: 'Đợt thử cửa', slug: slug('dot'), description: 'x', status: 'OPEN', createdById: owner, opensAt: new Date(now - day), closesAt: new Date(now + day) },
  })
  const application = await db.membershipApplication.create({
    data: { profileCode: slug('don'), recruitmentRoundId: round.id, applicantName: 'Ứng viên', applicantEmail: `don-${tag}@test.local`, studentId: `s-${tag}`, desiredDepartmentId: departmentId },
  })
  const invite = await db.recruitmentInvite.create({
    data: { recruitmentRoundId: round.id, fullName: 'Bạn được mời', phoneNumber: '0900000000', departmentId, tokenHash: slug('loi-moi'), expiresAt: new Date(now + day), createdById: owner },
  })
  const interview = await db.interview.create({
    data: {
      applicationId: application.id, startAt: new Date(now + day), endAt: new Date(now + day + 1_800_000), mode: 'IN_PERSON', createdById: owner,
      assessments: { create: { interviewerId: owner } },
    },
  })
  const certificate = await db.certificate.create({ data: { code: slug('GIAY'), kind: 'TENURE', userId: owner, recipientName: 'x', content: {} } })
  const dataRequest = await db.dataRequest.create({ data: { requesterId: owner, type: 'EXPORT', reason: 'x', scopes: ['PROFILE'] } })
  const exportFile = await db.exportFile.create({
    data: { createdById: owner, downloaderId: owner, kind: 'event', filename: 'a.csv', storageKey: slug('xuat'), status: 'READY', expiresAt: new Date(now + day) },
  })
  const session = await db.session.create({ data: { userId: owner, tokenHash: slug('phien'), ipAddress: '10.0.0.1' } })
  await db.clubYear.create({ data: { startYear: HANDOVER_YEAR } })
  const handover = await db.handover.create({
    data: { year: HANDOVER_YEAR, effectiveAt: new Date(now + 400 * day), status: 'SCHEDULED', items: { create: { kind: 'TASK', title: 'Tiền quỹ', toUserId: owner } } },
    select: { items: { select: { id: true } } },
  })
  const proofFile = await db.storedFile.create({ data: { storageKey: slug('minhchung'), originalName: 'a.png', mimeType: 'image/png', size: 1, purpose: 'ACHIEVEMENT_PROOF', scanStatus: 'CLEAN', uploadedById: owner } })
  const achievement = await db.achievement.create({ data: { userId: owner, title: 'Giải thử cửa', organizer: 'x', year: 2025, proofs: { create: { storedFileId: proofFile.id, order: 0 } } }, include: { proofs: true } })
  Object.assign(ids, {
    event: event.id, registration: registration.id, eventTask: eventTask.id, task: task.id, document: document.id, version: document.versions[0]!.id, post: post.id,
    project: project.id, milestone: project.milestones[0]!.id, invite: invite.id, feedPost: feedPost.id, comment: feedPost.comments[0]!.id, delivery: delivery.id, round: round.id, application: application.id,
    interview: interview.id, certificate: certificate.id, dataRequest: dataRequest.id, exportFile: exportFile.id, session: session.id, handoverItem: handover.items[0]!.id, achievement: achievement.id, proof: achievement.proofs[0]!.id,
  } satisfies typeof ids)
}

afterAll(async () => {
  const mine = { in: Object.values(users) }
  await db.handover.deleteMany({ where: { year: HANDOVER_YEAR } })
  await db.clubYear.deleteMany({ where: { startYear: HANDOVER_YEAR } })
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: mine }, { targetId: mine }] } })
  await db.memberNotice.deleteMany({ where: { userId: mine } })
  await db.certificate.deleteMany({ where: { userId: mine } })
  await db.dataRequest.deleteMany({ where: { requesterId: mine } })
  await db.exportFile.deleteMany({ where: { createdById: mine } })
  await db.notificationDelivery.deleteMany({ where: { recipient: `thu-${tag}@test.local` } })
  await db.interview.deleteMany({ where: { createdById: mine } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRound: { createdById: mine } } })
  await db.recruitmentInvite.deleteMany({ where: { createdById: mine } })
  await db.recruitmentRound.deleteMany({ where: { createdById: mine } })
  await db.feedComment.deleteMany({ where: { authorId: mine } })
  await db.feedPost.deleteMany({ where: { authorId: mine } })
  await db.departmentTask.deleteMany({ where: { createdById: mine } })
  await db.eventRegistration.deleteMany({ where: { event: { createdById: mine } } })
  await db.event.deleteMany({ where: { createdById: mine } })
  await db.post.deleteMany({ where: { authorId: mine } })
  await db.projectMilestone.deleteMany({ where: { project: { createdById: mine } } })
  await db.projectMember.deleteMany({ where: { project: { createdById: mine } } })
  await db.project.deleteMany({ where: { createdById: mine } })
  await db.documentVersion.deleteMany({ where: { uploadedById: mine } })
  await db.document.deleteMany({ where: { createdById: mine } })
  await db.storedFile.deleteMany({ where: { uploadedById: mine } })
  await db.consentRecord.deleteMany({ where: { subjectId: mine } })
  await db.session.deleteMany({ where: { userId: mine } })
  await db.userRole.deleteMany({ where: { userId: mine } })
  await db.user.deleteMany({ where: { id: mine } })
  await db.department.deleteMany({ where: { id: { in: newDepartmentIds } } })
  await app.close()
  await db.$disconnect()
})

describe('cửa của từng route', () => {
  it('route nào cũng có trong bảng quyền, bảng không thừa dòng nào', () => {
    const registered = new Set(routes.map((route) => `${route.method} ${route.url}`))
    expect({
      chuaKhai: [...registered].filter((key) => !LEVEL_OF.has(key)),
      khongConNua: [...LEVEL_OF.keys()].filter((key) => !registered.has(key)),
    }).toEqual({ chuaKhai: [], khongConNua: [] })
  })

  it.each(PEOPLE)('%s bị chặn ở mọi route ngoài phần của mình', { timeout: 120_000 }, async (person) => {
    const outside = [...LEVEL_OF].flatMap(([key, level]) => (passes(person, level) ? [] : key))
    const open = await sweep(outside, async (key) => {
      const { statusCode } = await call(person, key)
      const expected = person === 'guest' || person === 'locked' ? 401 : person === 'tech' && HIDDEN_FROM_TECH.test(key) ? 404 : 403
      return statusCode === expected ? null : `${key} trả ${statusCode}`
    })
    expect(open).toEqual([])
  })

  // Gọi bằng mã không tồn tại, thân rỗng: người có quyền dừng ở bước kiểm dữ liệu hoặc 404, không đổi gì thật.
  it.each(PEOPLE)('%s vào được mọi route của mình', { timeout: 120_000 }, async (person) => {
    const mine = [...LEVEL_OF].flatMap(([key, level]) => (passes(person, level) && key !== 'GET /public/_test/500' && (key.startsWith('GET ') || key.includes(':')) ? key : []))
    const shut = await sweep(mine, async (key) => {
      const { statusCode } = await call(person, key)
      return statusCode === 401 || statusCode === 403 || statusCode >= 500 ? `${key} trả ${statusCode}` : null
    })
    expect(shut).toEqual([])
  })
})

/** Tham số trỏ tới bản ghi thật của ban A, hoặc của riêng bạn khác. */
const SCOPED: [route: RegExp, params: () => Record<string, string>][] = [
  [/ \/admin\/events\/:id/, () => ({ id: ids.event, registrationId: ids.registration, taskId: ids.eventTask, userId: users.owner })],
  [/ \/admin\/members\/:id/, () => ({ id: users.owner })],
  [/ \/admin\/documents\/:id/, () => ({ id: ids.document, versionId: ids.version })],
  [/ \/admin\/content\/posts\/:id/, () => ({ id: ids.post })],
  [/ \/admin\/content\/projects\/:id/, () => ({ id: ids.project, milestoneId: ids.milestone, userId: users.owner })],
  [/ \/admin\/email-deliveries\/:id/, () => ({ id: ids.delivery })],
  [/ \/admin\/recruitment\/:id\/(applications|interviews|invites)\/:/, () => ({ id: ids.round, applicationId: ids.application, interviewId: ids.interview, inviteId: ids.invite })],
  [/ \/admin\/years\/:startYear\/reviews\/:term\/:userId/, () => ({ userId: users.owner })],
  [/ \/auth\/sessions\/:id/, () => ({ id: ids.session })],
  [/ \/portal\/me\/achievements\/:id/, () => ({ id: ids.achievement, proofId: ids.proof })],
  [/ \/portal\/projects\/:id/, () => ({ id: ids.project })],
  [/ \/portal\/events\/:id/, () => ({ id: ids.event })],
  [/ \/portal\/handover\/:itemId/, () => ({ itemId: ids.handoverItem })],
  [/ \/portal\/announcements\/:id/, () => ({ id: ids.post })],
  [/ \/portal\/documents\/:id/, () => ({ id: ids.document, versionId: ids.version })],
  [/ \/portal\/department\/tasks\/:id/, () => ({ id: ids.task })],
  [/ \/portal\/feed\/:id/, () => ({ id: ids.feedPost })],
  [/ \/portal\/feed\/comments\/:id/, () => ({ id: ids.comment })],
  [/ \/portal\/certificates\/:id/, () => ({ id: ids.certificate })],
  [/ \/portal\/data-requests\/:id/, () => ({ id: ids.dataRequest })],
  [/ \/portal\/exports\/:id/, () => ({ id: ids.exportFile })],
]
const stamp = new Date().toISOString()
const soon = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString()
/** Thân gửi kèm để lệnh đi tới bước kiểm phạm vi; route không kê ở đây nhận thân rỗng. */
const BODY: Record<string, object> = {
  'PATCH /portal/me/achievements/:id': { title: 'Sửa giải người khác', organizer: 'x', year: 2025 },
  'POST /portal/department/tasks/:id/done': { done: true },
  'POST /portal/events/:id/appeal': { note: 'Mình có tới' },
  'POST /portal/events/:id/busy': { reason: 'EXAM' },
  'POST /portal/events/:id/survey': { rating: 5 },
  'PATCH /portal/feed/:id': { body: 'Sửa bài người khác' },
  'POST /portal/feed/:id/comments': { body: 'Chào ban A' },
  'POST /portal/feed/:id/like': { liked: true },
  'POST /portal/feed/comments/:id/like': { liked: true },
  'POST /portal/projects/:id/logs': { body: 'Ghi vào dự án người khác' },
  'PATCH /admin/content/posts/:id': { title: 'Sửa bài người khác', updatedAt: stamp },
  'PATCH /admin/content/posts/:id/status': { action: 'ARCHIVE', updatedAt: stamp },
  'PATCH /admin/documents/:id': { title: 'Sửa tài liệu', category: 'Khác', scope: 'CLUB', allowedRoles: [], updatedAt: stamp },
  'POST /admin/documents/:id/archive': { updatedAt: stamp },
  'POST /admin/documents/:id/restore': { updatedAt: stamp },
  'POST /admin/documents/:id/versions': { storedFileId: 'x', updatedAt: stamp },
  'POST /admin/documents/:id/versions/:versionId/restore': { updatedAt: stamp },
  'PATCH /admin/recruitment/:id/applications/:applicationId/review': { internalNote: 'x', updatedAt: stamp },
  'POST /admin/recruitment/:id/applications/:applicationId/status': { status: 'REVIEWING', updatedAt: stamp },
  'PATCH /admin/recruitment/:id/interviews/:interviewId': { startAt: soon, updatedAt: stamp },
  'PUT /admin/recruitment/:id/interviews/:interviewId/assessment': { recommendation: 'YES' },
  'POST /admin/recruitment/:id/interviews/:interviewId/invited': { startAt: soon },
  'POST /admin/recruitment/:id/interviews/:interviewId/no-show': { updatedAt: stamp },
  'PUT /admin/years/:startYear/reviews/:term/:userId': { level: 'HIGH', updatedAt: null },
}
/** Có id nhưng ai qua cửa cũng xem như nhau, hoặc danh sách bên trong tự lọc theo ban. */
const SHARED = new Set(
  linesOf(`
    GET /portal/files/:id
    GET /portal/members/:id
    GET /admin/recruitment/:id
    GET /admin/recruitment/:id/preview
    GET /admin/recruitment/:id/applications
    POST /admin/recruitment/:id/applications/search
    POST /admin/recruitment/:id/applications/export
    GET /admin/recruitment/:id/interviewers
    GET /admin/recruitment/:id/interviews
    POST /admin/recruitment/:id/interviews
    GET /admin/recruitment/:id/invites
    POST /admin/recruitment/:id/invites
    GET /admin/years/:startYear/programs
    GET /admin/years/:startYear/reviews/:term
    POST /admin/years/:startYear/reviews/:term/fill`),
)

describe('bản ghi của ban khác, của người khác', () => {
  const scoped = [...LEVEL_OF].filter(([key, level]) => key.includes(':') && level !== 'public' && level !== 'visitor' && passes('manager', level) && !SHARED.has(key))
  const paramsOf = (key: string) => SCOPED.find(([route]) => route.test(key))?.[1]

  it('route có id nào cũng có bản ghi mẫu', () => {
    expect(scoped.map(([key]) => key).filter((key) => !paramsOf(key))).toEqual([])
  })

  it.each(['member', 'manager', 'press'] as const)('%s nhận 404 y như bản ghi không tồn tại', { timeout: 120_000 }, async (person) => {
    const keys = scoped.flatMap(([key, level]) => (passes(person, level) ? key : []))
    const leaks = await sweep(keys, async (key) => {
      const real = await call(person, key, paramsOf(key)!(), BODY[key])
      const missing = await call(person, key, {}, BODY[key])
      return real.statusCode === 404 && real.body === missing.body ? null : `${key} trả ${real.statusCode} ${real.body} | không tồn tại: ${missing.body}`
    })
    expect(leaks).toEqual([])
  })
})
