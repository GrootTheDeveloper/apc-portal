import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { publicContacts } from '../about/service.js'
import { consentedSubjects } from '../consent/service.js'
import type { Client } from '../years/clubYears.js'
import { checkImages } from './images.js'
import { type Change, IMAGE_PATH, lowerFirst } from './pages.js'

// Thiết lập website. Bản đang chạy nằm ở `site_settings`; dòng `settings` của `site_pages` chỉ giữ những ô đang sửa dở.

export const SETTINGS = 'settings'
const SINGLETON = { id: 'singleton' }

const link = z
  .string()
  .trim()
  .max(2048)
  .transform((value) => (value === '' || /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`))
const isLink = (value: string) => {
  const url = URL.canParse(value) ? new URL(value) : null
  return !!url && /^https?:$/.test(url.protocol) && url.hostname.includes('.')
}
const LINK_MESSAGE = 'Đường dẫn này chưa đúng, bạn xem lại giúp tụi mình nhé.'
const image = z.string().regex(IMAGE_PATH, 'Bạn chọn ảnh từ máy giúp tụi mình nhé.').or(z.literal(''))
const person = z.string().max(100)
const words = (max: number) => z.string().trim().max(max)

export const settingsSchema = z.strictObject({
  name: words(200).min(1, 'Bạn điền giúp tên CLB nhé.'),
  description: words(5000).min(1, 'Bạn điền giúp một câu giới thiệu nhé.'),
  fanpage: link.refine(isLink, LINK_MESSAGE),
  contactEmail: z.string().trim().max(200).email(),
  place: words(120),
  office: words(300),
  foundedYear: z.number().int().min(2000, 'Năm bắt đầu chưa đúng, bạn nhập năm từ 2000 tới 2100 nhé..').max(2100, 'Năm bắt đầu chưa đúng, bạn nhập năm từ 2000 tới 2100 nhé..').nullable(),
  umtojUrl: link.refine((value) => value === '' || isLink(value), LINK_MESSAGE),
  logo: image,
  zaloUrl: link.refine((value) => value === '' || (isLink(value) && /(^|\.)zalo\.me$/.test(new URL(value).hostname)), 'Link nhóm có dạng zalo.me/g/…, bạn xem lại giúp tụi mình nhé.'),
  fanpageOwnerId: person,
  fanpageBackupId: person,
  dataOwnerId: person,
  dataBackupId: person,
  shareTitle: words(100),
  shareText: words(200),
  shareImage: image,
  indexable: z.boolean(),
})
export type Settings = z.infer<typeof settingsSchema>
type Key = keyof Settings
const KEYS = Object.keys(settingsSchema.shape) as Key[]
const PEOPLE = ['fanpageOwnerId', 'fanpageBackupId', 'dataOwnerId', 'dataBackupId'] as const

/** Các ô chỉ có ở Thiết lập, nằm trong `info.site`. */
const SITE_DEFAULTS = {
  place: 'Tòa nhà Sáng tạo, UMT',
  umtojUrl: 'https://sot.umtoj.edu.vn',
  logo: '',
  shareTitle: 'APC, CLB Lập trình Ứng dụng UMT',
  shareText: 'Học trực tiếp qua các dự án, sinh viên năm nào cũng có thể tham gia.',
  shareImage: '',
  indexable: true,
} satisfies Partial<Settings>
const SITE_KEYS = Object.keys(SITE_DEFAULTS) as (keyof typeof SITE_DEFAULTS)[]

const GROUPS: { title: string; labels: Partial<Record<Key, string>> }[] = [
  {
    title: 'Tên và liên hệ',
    labels: { logo: 'Đổi logo', name: 'Sửa tên CLB', description: 'Sửa câu giới thiệu', fanpage: 'Đổi fanpage', contactEmail: 'Đổi email', place: 'Đổi chỗ sinh hoạt', office: 'Đổi văn phòng Khoa', foundedYear: 'Sửa năm bắt đầu', umtojUrl: 'Đổi địa chỉ UMTOJ' },
  },
  { title: 'Fanpage và nhóm Zalo', labels: { zaloUrl: 'Đổi link nhóm Zalo', fanpageOwnerId: 'Đổi người trả lời fanpage', fanpageBackupId: 'Đổi người thay thế' } },
  { title: 'Người phụ trách dữ liệu cá nhân', labels: { dataOwnerId: 'Đổi người phụ trách', dataBackupId: 'Đổi người thay thế' } },
  { title: 'Khi chia sẻ link và tìm trên Google', labels: { shareTitle: 'Sửa tiêu đề', shareText: 'Sửa mô tả', shareImage: 'Đổi ảnh', indexable: 'Đổi việc cho Google tìm thấy' } },
]

type Row = { info: unknown; internal: unknown; updatedAt: Date } | null
type Contact = { userId: string; label: string }
type Json = Record<string, unknown>
const object = (value: unknown) => (typeof value === 'object' && value !== null ? value : {}) as Json
const string = (value: unknown) => (typeof value === 'string' ? value : '')
const list = <T>(value: unknown) => (Array.isArray(value) ? value : []) as T[]

function liveSettings(row: Row): Settings {
  const info = object(row?.info)
  const internal = object(row?.internal)
  const data = list<Contact>(info.privacyContacts)
  const fanpage = list<Contact>(internal.fanpageContacts)
  return {
    name: string(info.name),
    description: string(info.description),
    fanpage: string(info.fanpage),
    contactEmail: string(info.contactEmail),
    office: string(object(info.office).address),
    foundedYear: typeof info.foundedYear === 'number' ? info.foundedYear : null,
    zaloUrl: string(list<{ url: string }>(internal.zaloGroups)[0]?.url),
    fanpageOwnerId: fanpage[0]?.userId ?? '',
    fanpageBackupId: fanpage[1]?.userId ?? '',
    dataOwnerId: data[0]?.userId ?? '',
    dataBackupId: data[1]?.userId ?? '',
    ...SITE_DEFAULTS,
    ...object(info.site),
  }
}

/** Phần "Khi chia sẻ link" của bản đang chạy. */
export const shareSettings = async () => liveSettings(await db.siteSetting.findUnique({ where: SINGLETON }))

const settingPage = (client: Client) => client.sitePage.findUnique({ where: { key: SETTINGS } })
const pick = (values: Json, keys: readonly string[]) => Object.fromEntries(keys.flatMap((key) => (key in values ? [[key, values[key]]] : [])))

/** Bản đang chạy và bản đang sửa dở. `updatedAt` là lần đổi muộn hơn của hai nơi lưu, để không ai đè lên ai. */
export async function loadSettings(client: Client = db) {
  const [row, page] = await Promise.all([client.siteSetting.findUnique({ where: SINGLETON }), settingPage(client)])
  const live = liveSettings(row)
  const draft: Settings = { ...live, ...pick(object(page?.draft), KEYS) }
  const updatedAt = row && new Date(Math.max(row.updatedAt.getTime(), page?.updatedAt.getTime() ?? 0))
  const changed = KEYS.filter((key) => live[key] !== draft[key])
  const changes: Change[] = GROUPS.flatMap(({ title, labels }) => {
    const notes = changed.flatMap((key) => labels[key] ?? [])
    return notes.length > 0 ? [{ title, note: notes.map((note, index) => (index === 0 ? note : lowerFirst(note))).join(', ') }] : []
  })
  return { row, live, draft, changed, changes, updatedAt, publishedAt: page?.publishedAt ?? null }
}

/** Giữ khóa dòng thiết lập tới hết transaction. */
async function lockSettings(tx: Prisma.TransactionClient, updatedAt: Date | null) {
  await tx.$queryRaw`SELECT id FROM site_settings WHERE id = 'singleton' FOR UPDATE`
  const current = await loadSettings(tx)
  if (!current.row) throw notFound('Chưa có thông tin CLB để sửa. Bạn nhờ bạn giữ quyền kỹ thuật tạo giúp nhé.')
  if (current.updatedAt?.getTime() !== updatedAt?.getTime()) throw conflict('Có người vừa sửa Thiết lập. Bạn tải lại để xem bản mới nhất nhé.')
  return { ...current, row: current.row }
}

export async function getSettings() {
  const { row, draft, changes, updatedAt } = await loadSettings()
  if (!row) throw notFound('Chưa có thông tin CLB để sửa. Bạn nhờ bạn giữ quyền kỹ thuật tạo giúp nhé.')
  const people = await db.user.findMany({ where: { OR: [{ memberStatus: 'ACTIVE', status: 'ACTIVE' }, { id: { in: PEOPLE.map((key) => draft[key]) } }] }, select: { id: true, fullName: true }, orderBy: [{ fullName: 'asc' }, { id: 'asc' }] })
  const named = await consentedSubjects('PUBLIC_NAME', people.map((user) => user.id))
  return { values: draft, changes, updatedAt, people: people.map((user) => ({ ...user, named: named.has(user.id) })) }
}

async function checkPeople(client: Client, values: Json) {
  const chosen = PEOPLE.flatMap((key) => (values[key] ? [{ key, id: values[key] as string }] : []))
  const found = new Set((await client.user.findMany({ where: { id: { in: chosen.map(({ id }) => id) }, memberStatus: 'ACTIVE' }, select: { id: true } })).map((user) => user.id))
  const gone = chosen.filter(({ id }) => !found.has(id))
  if (gone.length > 0) throw new z.ZodError(gone.map(({ key }) => ({ code: 'custom', path: ['values', key], message: 'Bạn này không còn trong CLB, bạn chọn lại giúp tụi mình nhé.', input: undefined })))
}

export async function saveSettings(body: { updatedAt: Date | null; values: Settings }) {
  return db.$transaction(async (tx) => {
    const { live } = await lockSettings(tx, body.updatedAt)
    const draft = Object.fromEntries(KEYS.filter((key) => body.values[key] !== live[key]).map((key) => [key, body.values[key]]))
    await checkPeople(tx, draft)
    await checkImages(tx, pick(draft, ['logo', 'shareImage']) as Record<string, string>, { path: 'values' })
    await tx.sitePage.upsert({ where: { key: SETTINGS }, update: { draft }, create: { key: SETTINGS, draft } })
    const { changes, updatedAt } = await loadSettings(tx)
    return { changes, updatedAt }
  })
}

const contacts = (labels: [string, string], ids: [string, string]) => ids.flatMap((userId, index) => (userId ? [{ userId, label: labels[index]! }] : []))

/** Gộp những ô đã sửa vào `site_settings`; các phần khác của `info` và `internal` giữ nguyên. */
export async function publishSettings(tx: Prisma.TransactionClient, updatedAt: Date | null): Promise<Change[]> {
  const { row, draft, changed, changes } = await lockSettings(tx, updatedAt)
  if (changed.length === 0) return []
  const edited = pick(draft, changed)
  await checkPeople(tx, edited)
  await checkImages(tx, pick(edited, ['logo', 'shareImage']) as Record<string, string>, { path: 'values', clean: true })

  const info = object(row.info)
  const internal = object(row.internal)
  const has = (...keys: Key[]) => keys.some((key) => changed.includes(key))
  const [group, ...otherGroups] = list<{ label: string; url: string }>(internal.zaloGroups)
  const site = pick(edited, SITE_KEYS)
  await tx.siteSetting.update({
    where: SINGLETON,
    data: {
      info: {
        ...info,
        ...pick(edited, ['name', 'description', 'fanpage', 'contactEmail', 'foundedYear']),
        ...(has('office') ? { office: draft.office ? { name: string(object(info.office).name) || 'Văn phòng Khoa', address: draft.office } : null } : {}),
        ...(has('dataOwnerId', 'dataBackupId') ? { privacyContacts: contacts(['Người phụ trách', 'Người thay thế'], [draft.dataOwnerId, draft.dataBackupId]) } : {}),
        ...(Object.keys(site).length > 0 ? { site: { ...object(info.site), ...site } } : {}),
      } as Prisma.InputJsonObject,
      internal: {
        ...internal,
        ...(has('zaloUrl') ? { zaloGroups: [...(draft.zaloUrl ? [{ label: group?.label ?? 'Nhóm Zalo cả CLB', url: draft.zaloUrl }] : []), ...otherGroups] } : {}),
        ...(has('fanpageOwnerId', 'fanpageBackupId') ? { fanpageContacts: contacts(['Người trả lời', 'Người thay thế'], [draft.fanpageOwnerId, draft.fanpageBackupId]) } : {}),
      } as Prisma.InputJsonObject,
    },
  })
  await tx.sitePage.update({ where: { key: SETTINGS }, data: { draft: {}, publishedAt: new Date() } })
  return changes
}

/** Phần khách thấy được. Không có nhóm Zalo và người trả lời fanpage. */
export function publicSettings(values: Settings) {
  return Object.fromEntries(SITE_KEYS.map((key) => [key, values[key]])) as Pick<Settings, (typeof SITE_KEYS)[number]>
}

/** Phần chung với trang Giới thiệu khi xem bản nháp, cùng dạng với `GET /public/about`. */
export async function draftAbout({ live, draft, row }: Awaited<ReturnType<typeof loadSettings>>) {
  const info = object(row?.info)
  const sameContacts = live.dataOwnerId === draft.dataOwnerId && live.dataBackupId === draft.dataBackupId
  return {
    name: draft.name,
    description: draft.description,
    fanpage: draft.fanpage,
    contactEmail: draft.contactEmail,
    foundedYear: draft.foundedYear,
    office: draft.office ? { name: string(object(info.office).name) || 'Văn phòng Khoa', address: draft.office } : null,
    privacyContacts: await publicContacts(sameContacts ? list<Contact>(info.privacyContacts) : contacts(['Người phụ trách', 'Người thay thế'], [draft.dataOwnerId, draft.dataBackupId])),
  }
}

/** Link nhóm Zalo cả CLB, chỉ trả cho thành viên đã đăng nhập. */
export async function clubGroupUrl() {
  const row = await db.siteSetting.findUnique({ where: SINGLETON })
  return liveSettings(row).zaloUrl || null
}
