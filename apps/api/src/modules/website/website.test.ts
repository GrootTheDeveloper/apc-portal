import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { db } from '../../db/client.js'
import { changesOf, clean, noteOf, rebase } from './pages.js'
import { websiteApp } from '../../../test/website.js'

let web: Awaited<ReturnType<typeof websiteApp>>
beforeAll(async () => {
  web = await websiteApp()
})
afterAll(() => web.close())
beforeEach(async () => {
  await db.sitePageVersion.deleteMany()
  await db.sitePage.deleteMany()
})

type Text = Record<string, string>
const save = (updatedAt: string | null, text: Text, hidden: string[] = [], key = 'home') => web.call('press', 'PUT', `/admin/website/pages/${key}`, { updatedAt, hidden, text })
const publish = (updatedAt: string | null, key = 'home') => web.call('press', 'POST', '/admin/website/publish', { pages: [{ key, updatedAt }] })
const page = async (key = 'home') => (await web.call('press', 'GET', `/admin/website/pages/${key}`)).body as { text: Text; hidden: string[]; updatedAt: string | null; changes: { title: string; note: string }[] }
const live = async () => (await web.call(null, 'GET', '/public/site')).body.pages.home as { text: Text; hidden: string[] }
const versions = async () => (await web.call('press', 'GET', '/admin/website')).body.versions as { id: string; note: string; running: boolean; publishedBy: { fullName: string } | null }[]

describe('quyền', () => {
  it('khách 401; thành viên và trưởng ban khác 403; Ban Chủ nhiệm và trưởng ban Truyền thông vào được', async () => {
    for (const [method, url] of [
      ['GET', '/admin/website'],
      ['GET', '/admin/website/preview'],
      ['GET', '/admin/website/pages/home'],
      ['PUT', '/admin/website/pages/home'],
      ['POST', '/admin/website/publish'],
      ['GET', '/admin/website/versions/khong-co'],
      ['POST', '/admin/website/versions/khong-co/restore'],
    ] as const) {
      const body = method === 'GET' ? undefined : {}
      expect((await web.call(null, method, url, body)).status, url).toBe(401)
      for (const user of ['member', 'manager'] as const) expect((await web.call(user, method, url, body)).status, `${user} ${url}`).toBe(403)
      for (const user of ['board', 'press'] as const) expect([200, 404, 422], `${user} ${url}`).toContain((await web.call(user, method, url, body)).status)
    }
  })

  it('trưởng ban Truyền thông chọn được nội dung nổi bật, trưởng ban khác thì không', async () => {
    expect((await web.call('press', 'GET', '/admin/organization/featured-content')).status).toBe(200)
    expect((await web.call('manager', 'GET', '/admin/organization/featured-content')).status).toBe(403)
  })
})

describe('bản nháp', () => {
  it('lưu nháp không đổi web đang chạy; ô để trống quay về lời mặc định', async () => {
    const saved = await save(null, { 'hero.title': ' Chào bạn ', 'hero.mark': '' }, ['news'])
    expect(saved.status).toBe(200)
    expect(saved.body.changes).toEqual([
      { title: 'Ảnh bìa', note: 'Sửa tiêu đề' },
      { title: 'Tin mới', note: 'Ẩn khỏi trang' },
    ])
    expect(await page()).toMatchObject({ text: { 'hero.title': 'Chào bạn' }, hidden: ['news'], updatedAt: saved.body.updatedAt })
    expect(await live()).toEqual({ text: {}, hidden: [] })
    expect((await web.call('press', 'GET', '/admin/website/preview')).body.pages.home.text).toEqual({ 'hero.title': 'Chào bạn' })
  })

  it('hai người cùng sửa: người lưu sau nhận 409 và không đè bản của người trước', async () => {
    const first = await save(null, { 'hero.title': 'Bản một' })
    expect((await save(null, { 'hero.title': 'Bản hai' })).status).toBe(409)
    expect((await save(first.body.updatedAt, { 'hero.title': 'Bản ba' })).status).toBe(200)
    expect((await save(first.body.updatedAt, { 'hero.title': 'Bản bốn' })).status).toBe(409)
    expect((await page()).text['hero.title']).toBe('Bản ba')
  })

  it('ô lạ, mục lạ, chữ quá dài, ảnh ngoài hoặc ảnh không công khai: 422; trang lạ: 404', async () => {
    const internal = await web.image({ visibility: 'INTERNAL' })
    for (const [text, hidden] of [
      [{ 'hero.la': 'x' }, []],
      [{}, ['la']],
      [{ 'hero.title': 'x'.repeat(200) }, []],
      [{ 'hero.image': 'https://example.com/a.png' }, []],
      [{ 'hero.image': internal }, []],
    ] as [Text, string[]][]) {
      expect((await save(null, text, hidden)).status, JSON.stringify(text)).toBe(422)
    }
    expect((await save(null, {}, [], 'khong-co')).status).toBe(404)
  })
})

describe('đưa lên và quay về', () => {
  it('đưa lên thì khách thấy, kèm bản đầu tiên để quay về; đưa lên lần nữa mà không đổi gì thì 409', async () => {
    const saved = await save(null, { 'hero.image': await web.image() })
    const done = await publish(saved.body.updatedAt)
    expect(done).toMatchObject({ status: 200, body: { pages: 1, changes: 1 } })
    expect(Object.keys((await live()).text)).toEqual(['hero.image'])
    expect(await versions()).toMatchObject([
      { note: 'đổi ảnh nền ở mục Ảnh bìa', running: true, publishedBy: { fullName: expect.stringContaining('press') } },
      { note: 'bản đầu tiên', running: false, publishedBy: null },
    ])
    expect((await publish((await page()).updatedAt)).status).toBe(409)
    expect(await db.auditLog.count({ where: { action: 'website.publish', actorId: web.users.press.id } })).toBeGreaterThan(0)
  })

  it('nháp đã đổi sau lúc bấm xem thì không đưa lên; ảnh chưa quét xong cũng không', async () => {
    const old = await save(null, { 'hero.title': 'Bản một' })
    const next = await save(old.body.updatedAt, { 'hero.title': 'Bản hai' })
    expect((await publish(old.body.updatedAt)).status).toBe(409)
    const pending = await save(next.body.updatedAt, { 'hero.image': await web.image({ scanStatus: 'PENDING' }) })
    expect((await publish(pending.body.updatedAt)).status).toBe(409)
    expect(await live()).toEqual({ text: {}, hidden: [] })
  })

  it('hai người bấm đưa lên cùng lúc thì chỉ một lần thành công', async () => {
    const saved = await save(null, { 'hero.title': 'Bản một' })
    const results = await Promise.all([publish(saved.body.updatedAt), publish(saved.body.updatedAt)])
    expect(results.map((result) => result.status).sort()).toEqual([200, 409])
    expect(await versions()).toHaveLength(2)
  })

  it('dùng lại bản trước: web đổi ngay, chỗ đang sửa dở vẫn còn trong nháp; bản đang chạy thì 409', async () => {
    const one = await save(null, { 'hero.title': 'Bản một' })
    await publish(one.body.updatedAt)
    const two = await save((await page()).updatedAt, { 'hero.title': 'Bản hai' })
    await publish(two.body.updatedAt)
    const dirty = await save((await page()).updatedAt, { 'hero.title': 'Bản hai', 'news.title': 'Đang sửa dở' })
    const [running, first] = await versions()

    const seen = await web.call('press', 'GET', `/admin/website/versions/${first!.id}`)
    expect(seen.body).toMatchObject({ version: { page: 'home', running: false }, site: { pages: { home: { text: { 'hero.title': 'Bản một' } } } } })

    const restore = (id: string, updatedAt: string) => web.call('press', 'POST', `/admin/website/versions/${id}/restore`, { updatedAt })
    expect((await restore(running!.id, dirty.body.updatedAt)).status).toBe(409)
    expect((await restore(first!.id, one.body.updatedAt)).status).toBe(409)
    expect((await restore(first!.id, seen.body.version.updatedAt)).status).toBe(200)
    expect((await live()).text).toEqual({ 'hero.title': 'Bản một' })
    expect(await page()).toMatchObject({ text: { 'hero.title': 'Bản một', 'news.title': 'Đang sửa dở' }, changes: [{ title: 'Tin mới' }] })
    expect((await versions())[0]).toMatchObject({ running: true, note: expect.stringMatching(/^dùng lại bản ngày \d\d\/\d\d$/) })
    expect((await restore('khong-co', dirty.body.updatedAt)).status).toBe(404)
  })
})

describe('so hai bản', () => {
  it('kể gộp theo mục, câu hỏi để trống vẫn tính là đổi', () => {
    const from = clean('join', {})
    const to = clean('join', { hidden: ['steps', 'la'], text: { 'faq.ask1': '', 'reasons.title1': 'Ý mới', 'reasons.text1': 'Lời mới', 'hero.title': '', la: 'x' } })
    expect(to).toEqual({ hidden: ['steps'], text: { 'faq.ask1': '', 'reasons.title1': 'Ý mới', 'reasons.text1': 'Lời mới' } })
    const changes = changesOf('join', from, to)
    expect(changes).toEqual([
      { title: 'Bốn mốc', note: 'Ẩn khỏi trang' },
      { title: 'Vào APC thì làm gì', note: 'Đổi một ý' },
      { title: 'Câu hỏi hay gặp', note: 'Sửa câu 1' },
    ])
    expect(noteOf(changes)).toBe('ẩn khỏi trang ở mục Bốn mốc và 2 mục khác')
  })

  it('áp chỗ đang sửa dở lên bản khác, kể cả chỗ vừa trả về lời mặc định', () => {
    const live = clean('home', { hidden: ['news'], text: { 'hero.title': 'A', 'news.title': 'B' } })
    const draft = clean('home', { hidden: [], text: { 'news.title': 'C' } })
    expect(rebase('home', live, draft, clean('home', { hidden: ['news', 'judge'], text: { 'hero.title': 'Z', 'join.title': 'D' } }))).toEqual({ hidden: ['judge'], text: { 'news.title': 'C', 'join.title': 'D' } })
  })
})
