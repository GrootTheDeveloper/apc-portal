import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, currentUser } from '../auth/rbac.js'
import { checkImages } from './images.js'
import { type Change, changesOf, clean, contentSchema, EMPTY, noteOf, PAGE_KEYS, type PageContent, type PageKey, pageKeySchema, rebase, SITE_PAGES } from './pages.js'
import { draftAbout, getSettings, loadSettings, pendingChanges, publicSettings, publishSettings, saveSettings, SETTINGS, valuesSchema } from './settings.js'

// Sửa website: mỗi trang có bản nháp và bản đang chạy, đưa lên lần nào giữ lại lần đó để quay về được.

const stamp = z.object({ updatedAt: z.coerce.date().nullable() })
const pageKey = pageKeySchema.or(z.literal(SETTINGS))
const publishSchema = z.object({
  pages: z
    .array(stamp.extend({ key: pageKey }))
    .min(1)
    .refine((pages) => new Set(pages.map((page) => page.key)).size === pages.length, 'Danh sách có trang bị lặp lại. Bạn tải lại trang rồi thử lại nhé.'),
})
const STALE = 'Có người vừa sửa trang này. Bạn tải lại để xem bản mới nhất nhé.'

type PageRow = { draft: unknown; live: unknown; updatedAt: Date; publishedAt: Date | null }
const readPage = (key: PageKey, row: PageRow | null | undefined) => ({ draft: clean(key, row?.draft), live: clean(key, row?.live), updatedAt: row?.updatedAt ?? null })

/** Khóa trang trên URL; lạ thì như trang không có. */
function pageParam(raw: unknown) {
  const parsed = pageKey.safeParse(raw)
  if (!parsed.success) throw notFound('Tụi mình không tìm thấy trang này.')
  return parsed.data
}

const images = (key: PageKey, { text }: PageContent) =>
  Object.fromEntries(SITE_PAGES[key].sections.flatMap((section) => section.fields.flatMap((field) => (field.kind === 'image' ? [[`${section.key}.${field.key}`, text[`${section.key}.${field.key}`] ?? '']] : []))))

const versionSelect = {
  id: true,
  pageKey: true,
  note: true,
  publishedAt: true,
  publishedBy: { select: { fullName: true, avatarUrl: true } },
} satisfies Prisma.SitePageVersionSelect

const newestFirst = [{ publishedAt: 'desc' }, { id: 'desc' }] satisfies Prisma.SitePageVersionOrderByWithRelationInput[]

export async function getOverview(user: AuthUser) {
  const [rows, versions, settings] = await Promise.all([
    db.sitePage.findMany(),
    db.sitePageVersion.findMany({ where: { pageKey: { in: PAGE_KEYS } }, select: versionSelect, orderBy: newestFirst, take: 100 }),
    loadSettings(),
  ])
  return {
    pages: [
      ...PAGE_KEYS.map((key) => {
        const { draft, live, updatedAt } = readPage(key, rows.find((row) => row.key === key))
        return { key, title: SITE_PAGES[key].title, changes: changesOf(key, live, draft), updatedAt }
      }),
      { key: SETTINGS, title: 'Thiết lập', changes: pendingChanges(user, settings.changed), updatedAt: settings.updatedAt },
    ],
    versions: versions.map(({ pageKey: key, ...version }) => ({
      ...version,
      page: key,
      pageTitle: SITE_PAGES[key as PageKey].title,
      running: versions.find((other) => other.pageKey === key)?.id === version.id,
    })),
  }
}

export async function getPage(user: AuthUser, raw: unknown) {
  const key = pageParam(raw)
  if (key === SETTINGS) return getSettings(user)
  const { draft, live, updatedAt } = readPage(key, await db.sitePage.findUnique({ where: { key } }))
  const { title, sections } = SITE_PAGES[key]
  return { key, title, sections: sections.map((section) => ({ ...section, fields: section.fields.map(({ change: _change, ...field }) => field) })), ...draft, changes: changesOf(key, live, draft), updatedAt }
}

export async function savePage(user: AuthUser, raw: unknown, body: unknown) {
  const key = pageParam(raw)
  if (key === SETTINGS) return saveSettings(user, stamp.extend({ values: valuesSchema(user, body) }).parse(body))
  const { updatedAt } = stamp.parse(body)
  const draft = contentSchema(key).parse(body)
  await checkImages(db, images(key, draft), { path: 'text' })
  const [saved] = updatedAt
    ? await db.sitePage.updateManyAndReturn({ where: { key, updatedAt }, data: { draft } })
    : await db.sitePage.createManyAndReturn({ data: { key, draft }, skipDuplicates: true })
  if (!saved) throw conflict(STALE)
  const row = readPage(key, saved)
  return { changes: changesOf(key, row.live, row.draft), updatedAt: row.updatedAt }
}

/** Giữ khóa dòng của trang tới hết transaction, chặn khi trang đã đổi so với lúc người bấm xem. */
async function lockPage(tx: Prisma.TransactionClient, key: PageKey, updatedAt: Date | null) {
  await tx.$queryRaw`SELECT key FROM site_pages WHERE key = ${key} FOR UPDATE`
  const row = await tx.sitePage.findUnique({ where: { key } })
  if (!row || row.updatedAt.getTime() !== updatedAt?.getTime()) throw conflict(STALE)
  return { row, ...readPage(key, row) }
}

async function putLive(tx: Prisma.TransactionClient, key: PageKey, userId: string, note: string, live: PageContent, draft: PageContent) {
  const publishedAt = new Date()
  await tx.sitePage.update({ where: { key }, data: { live, draft, publishedAt } })
  return tx.sitePageVersion.create({ data: { pageKey: key, data: live, note, publishedById: userId, publishedAt }, select: { id: true } })
}

export async function publish(request: FastifyRequest, body: unknown) {
  const { pages } = publishSchema.parse(body)
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const done: { key: string; changes: Change[] }[] = []
    // Thứ tự cố định để hai người bấm cùng lúc không chờ khóa của nhau mãi.
    for (const { key, updatedAt } of [...pages].sort((a, b) => a.key.localeCompare(b.key))) {
      if (key === SETTINGS) {
        done.push({ key, changes: await publishSettings(tx, user, updatedAt) })
        continue
      }
      const { row, live, draft } = await lockPage(tx, key, updatedAt)
      const changes = changesOf(key, live, draft)
      done.push({ key, changes })
      if (changes.length === 0) continue
      await checkImages(tx, images(key, draft), { path: 'text', clean: true })
      // Lần đầu đưa lên: giữ cả bản toàn lời mặc định để quay về được.
      if (!row.live) await tx.sitePageVersion.create({ data: { pageKey: key, data: EMPTY, note: 'bản đầu tiên', publishedAt: new Date(Date.now() - 1000) } })
      await putLive(tx, key, user.id, noteOf(changes), draft, draft)
    }
    const changed = done.filter((page) => page.changes.length > 0)
    if (changed.length === 0) throw conflict('Web đang chạy đúng bản này rồi, chưa có gì mới để đưa lên.')
    for (const { key, changes } of changed) {
      await audit(request, { action: AUDIT_ACTIONS.WEBSITE_PUBLISH, targetType: 'SITE_PAGE', targetId: key, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { changes: changes.map(({ title, note }) => `${title}: ${note}`) } }, tx)
    }
    return { pages: changed.length, changes: changed.reduce((total, page) => total + page.changes.length, 0) }
  })
}

async function findVersion(client: Prisma.TransactionClient | typeof db, id: string) {
  const version = await client.sitePageVersion.findUnique({ where: { id }, select: { ...versionSelect, data: true, page: { select: { updatedAt: true } } } })
  const key = pageKeySchema.safeParse(version?.pageKey)
  if (!version || !key.success) throw notFound('Tụi mình không tìm thấy bản này.')
  return { ...version, key: key.data, content: clean(key.data, version.data) }
}

export async function restoreVersion(request: FastifyRequest, id: string, body: unknown) {
  const { updatedAt } = stamp.parse(body)
  const { id: userId } = currentUser(request)
  return db.$transaction(async (tx) => {
    const { key, content, publishedAt, note } = await findVersion(tx, id)
    const { live, draft } = await lockPage(tx, key, updatedAt)
    if (changesOf(key, live, content).length === 0) throw conflict('Web đang chạy đúng bản này rồi.')
    await checkImages(tx, images(key, content), { path: 'text', clean: true })
    const [, month, day] = vnDay(publishedAt).split('-')
    // Chỗ đang sửa dở vẫn còn trong nháp.
    const version = await putLive(tx, key, userId, `dùng lại bản ngày ${day}/${month}`, content, rebase(key, live, draft, content))
    await audit(request, { action: AUDIT_ACTIONS.WEBSITE_RESTORE, targetType: 'SITE_PAGE', targetId: key, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { versionId: id, note } }, tx)
    return version
  })
}

/** Nội dung các trang và thiết lập cho web. `draft`: bản nháp, `replace`: thay một trang bằng bản cũ. */
async function buildSite({ draft = false, replace }: { draft?: boolean; replace?: { key: PageKey; content: PageContent } } = {}) {
  const [rows, settings] = await Promise.all([db.sitePage.findMany(), loadSettings()])
  const pages = Object.fromEntries(
    PAGE_KEYS.map((key) => [key, replace?.key === key ? replace.content : readPage(key, rows.find((row) => row.key === key))[draft ? 'draft' : 'live']]),
  ) as Record<PageKey, PageContent>
  return { pages, settings: publicSettings(draft ? settings.draft : settings.live), ...(draft ? { about: await draftAbout(settings) } : {}) }
}

export const getPublicSite = () => buildSite()
export const getDraftSite = () => buildSite({ draft: true })

export async function getVersion(id: string) {
  const { key, content, page, note, publishedAt, publishedBy } = await findVersion(db, id)
  const newest = await db.sitePageVersion.findFirst({ where: { pageKey: key }, orderBy: newestFirst, select: { id: true } })
  return {
    version: { id, page: key, pageTitle: SITE_PAGES[key].title, note, publishedAt, publishedBy, running: newest?.id === id, updatedAt: page.updatedAt },
    site: await buildSite({ replace: { key, content } }),
  }
}
