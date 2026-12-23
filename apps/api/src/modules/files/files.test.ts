import { randomUUID } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { createServer, type Server } from 'node:net'

import type { FastifyBaseLogger } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { type AppConfig, loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { IMAGE_LIMIT } from '../../lib/rateLimit.js'
import type { AuthUser } from '../auth/rbac.js'
import { clamdScan, createScanner } from './scan.js'
import { addMissingSizes, contentDisposition, rescanPendingFiles, shrinkOriginals } from './service.js'
import { createMemoryStorage } from './storage.js'

// Test tích hợp với Postgres thật, kho tệp trong bộ nhớ (CI không có S3). clamd giả dựng bằng node:net.
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)
const silentLog = { warn: () => {}, error: () => {}, info: () => {} } as unknown as FastifyBaseLogger

type UserKey = 'board' | 'manager' | 'member'
const users = {} as Record<UserKey, AuthUser>
const userIds: string[] = []

// Nội dung tệp tối thiểu đủ để file-type nhận diện theo magic bytes.
const jpeg = (size = 2048) => {
  const buffer = Buffer.alloc(size, 0x41)
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]).copy(buffer)
  return buffer
}
const exe = () => {
  const buffer = Buffer.alloc(2048, 0x41)
  Buffer.from('MZ').copy(buffer)
  return buffer
}

function multipart(fields: Record<string, string>, file?: { name: string; type: string; content: Buffer }) {
  const boundary = `----apc${randomUUID()}`
  const parts: Buffer[] = []
  for (const [name, value] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
  }
  if (file) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
      ),
      file.content,
      Buffer.from('\r\n'),
    )
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`))
  return {
    payload: Buffer.concat(parts),
    headers: { origin: ORIGIN, 'content-type': `multipart/form-data; boundary=${boundary}` },
  }
}

/** App test: `x-test-user` chọn người đăng nhập (như email.test.ts). */
async function createTestApp(overrides: Partial<AppConfig> = {}) {
  const config = { ...loadConfig({ NODE_ENV: 'test' }), ...overrides }
  const { storage, objects } = createMemoryStorage()
  const app = buildApp(config, { storage })
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as UserKey | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()
  return { app, objects, storage, config }
}

type TestApp = Awaited<ReturnType<typeof createTestApp>>

function upload(
  testApp: TestApp,
  user: UserKey | null,
  purpose: string,
  file: { name: string; type: string; content: Buffer },
) {
  const body = multipart({ purpose }, file)
  return testApp.app.inject({
    method: 'POST',
    url: '/portal/files',
    payload: body.payload,
    headers: user ? { ...body.headers, 'x-test-user': user } : body.headers,
  })
}

/** clamd giả: đọc đúng giao thức INSTREAM rồi trả `reply`. */
function fakeClamd(reply: string): Promise<{ server: Server; port: number; received: Buffer[] }> {
  const received: Buffer[] = []
  const server = createServer((socket) => {
    let buffer = Buffer.alloc(0)
    let commandRead = false
    const chunks: Buffer[] = []
    socket.on('data', (data) => {
      buffer = Buffer.concat([buffer, data])
      if (!commandRead) {
        const end = buffer.indexOf(0)
        if (end === -1) return
        buffer = buffer.subarray(end + 1)
        commandRead = true
      }
      while (buffer.length >= 4) {
        const size = buffer.readUInt32BE(0)
        if (size === 0) {
          received.push(Buffer.concat(chunks))
          socket.end(`stream: ${reply}\0`)
          return
        }
        if (buffer.length < 4 + size) return
        chunks.push(buffer.subarray(4, 4 + size))
        buffer = buffer.subarray(4 + size)
      }
    })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve({ server, port: typeof address === 'object' && address ? address.port : 0, received })
    })
  })
}

/** Cổng không có gì lắng nghe, để giả lập clamd không phản hồi. */
async function closedPort() {
  const { server, port } = await fakeClamd('OK')
  await new Promise((resolve) => server.close(resolve))
  return port
}

/** Dịch vụ ảnh giả: ghi lại ảnh nhận được rồi trả `answer`. */
async function fakeMedia(status: number, answer: unknown) {
  const received: Buffer[] = []
  const server = createHttpServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      received.push(Buffer.concat(chunks))
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  return { url: `http://127.0.0.1:${port}`, received, close: () => new Promise((resolve) => server.close(resolve)) }
}

const threeSizes = {
  width: 1600,
  height: 1200,
  variants: [480, 960, 1600].map((width) => ({ width, height: (width * 3) / 4, data: Buffer.from(`ban-${width}`).toString('base64') })),
  share: Buffer.from('ban-link').toString('base64'),
}

let main: TestApp

beforeAll(async () => {
  const department = await db.department.create({ data: { name: `Ban test ${tag}`, code: `files-${tag}` } })
  for (const key of ['board', 'manager', 'member'] as const) {
    const user = await db.user.create({
      data: {
        username: `files-${key}-${tag}`,
        email: `files-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName: `Files ${key}`,
        departmentId: department.id,
        mustChangePassword: false,
      },
    })
    userIds.push(user.id)
    const base = { role: 'MEMBER' as const, departmentId: department.id }
    users[key] = {
      id: user.id,
      departmentId: department.id,
      roles:
        key === 'board'
          ? [base, { role: 'BOARD', departmentId: null }]
          : key === 'manager'
            ? [base, { role: 'DEPARTMENT_MANAGER', departmentId: department.id }]
            : [base],
    }
  }
  main = await createTestApp()
})

afterAll(async () => {
  await main.app.close()
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetType: 'FILE', serviceName: 'file-scan' }] } })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { code: `files-${tag}` } })
})

describe('POST /portal/files', () => {
  it('manager tải ảnh JPG lên: 201, PUBLIC + CLEAN, xem được qua /public/files/:id', async () => {
    const response = await upload(main, 'manager', 'CONTENT_IMAGE', {
      name: 'anh-bia.jpg',
      type: 'image/jpeg',
      content: jpeg(),
    })
    expect(response.statusCode).toBe(201)
    const body = response.json()
    expect(body).toEqual({ id: expect.any(String), scanStatus: 'CLEAN' })

    const stored = await db.storedFile.findUniqueOrThrow({ where: { id: body.id } })
    expect(stored).toMatchObject({ visibility: 'PUBLIC', scanStatus: 'CLEAN', mimeType: 'image/jpeg', purpose: 'CONTENT_IMAGE' })
    // Khóa kho ngẫu nhiên, không chứa tên gốc.
    expect(stored.storageKey).not.toContain('anh-bia')
    expect(main.objects.has(stored.storageKey)).toBe(true)

    const download = await main.app.inject({ method: 'GET', url: `/public/files/${body.id}` })
    expect(download.statusCode).toBe(200)
    expect(download.headers['content-type']).toBe('image/jpeg')
    expect(download.headers['x-content-type-options']).toBe('nosniff')
    expect(download.rawPayload.equals(jpeg())).toBe(true)
  })

  it('phản hồi không chứa URL hay khóa của kho tệp', async () => {
    const response = await upload(main, 'board', 'CONTENT_IMAGE', { name: 'a.jpg', type: 'image/jpeg', content: jpeg() })
    expect(response.statusCode).toBe(201)
    const stored = await db.storedFile.findUniqueOrThrow({ where: { id: response.json().id } })
    expect(response.body).not.toContain(main.config.S3_ENDPOINT)
    expect(response.body).not.toContain(main.config.S3_BUCKET)
    expect(response.body).not.toContain(stored.storageKey)
  })

  it('chưa đăng nhập: 401', async () => {
    const response = await upload(main, null, 'CONTENT_IMAGE', { name: 'a.jpg', type: 'image/jpeg', content: jpeg() })
    expect(response.statusCode).toBe(401)
  })

  it('tệp .exe đổi đuôi thành .png: 422, không lưu vào kho', async () => {
    const before = main.objects.size
    const response = await upload(main, 'manager', 'CONTENT_IMAGE', { name: 'anh.png', type: 'image/png', content: exe() })
    expect(response.statusCode).toBe(422)
    expect(response.json().error).toBe('validation')
    expect(main.objects.size).toBe(before)
  })

  it('PDF được nhận cho DOCUMENT nhưng bị từ chối cho ảnh nội dung', async () => {
    const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1024, 0x41)])
    const asImage = await upload(main, 'manager', 'CONTENT_IMAGE', { name: 'a.pdf', type: 'application/pdf', content: pdf })
    expect(asImage.statusCode).toBe(422)
    const asDocument = await upload(main, 'manager', 'DOCUMENT', { name: 'a.pdf', type: 'application/pdf', content: pdf })
    expect(asDocument.statusCode).toBe(201)
    const stored = await db.storedFile.findUniqueOrThrow({ where: { id: asDocument.json().id } })
    expect(stored).toMatchObject({ visibility: 'INTERNAL', mimeType: 'application/pdf' })
  })

  it('tệp 21 MB bị từ chối (422)', async () => {
    const response = await upload(main, 'manager', 'CONTENT_IMAGE', {
      name: 'to.jpg',
      type: 'image/jpeg',
      content: jpeg(21 * 1024 * 1024),
    })
    expect(response.statusCode).toBe(422)
    expect(response.json().message).toContain('20 MB')
  })

  it('purpose sai: 422', async () => {
    const response = await upload(main, 'manager', 'SOMETHING', { name: 'a.jpg', type: 'image/jpeg', content: jpeg() })
    expect(response.statusCode).toBe(422)
  })

  it('member.a tải CONTENT_IMAGE: tệp INTERNAL, /public/files/:id trả 404', async () => {
    const response = await upload(main, 'member', 'CONTENT_IMAGE', { name: 'a.jpg', type: 'image/jpeg', content: jpeg() })
    expect(response.statusCode).toBe(201)
    const { id } = response.json()
    expect((await db.storedFile.findUniqueOrThrow({ where: { id } })).visibility).toBe('INTERNAL')
    const download = await main.app.inject({ method: 'GET', url: `/public/files/${id}` })
    expect(download.statusCode).toBe(404)
  })
})

describe('GET /public/files/:id và /portal/files/:id', () => {
  it('ảnh công khai và ảnh thành viên trên trang dự án có trần lượt theo địa chỉ', async () => {
    for (const url of ['/public/files/khong-co', '/public/projects/khong-co/members/khong-co/avatar']) {
      const response = await main.app.inject({ method: 'GET', url, remoteAddress: '203.0.113.78' })
      expect(response.statusCode).toBe(404)
      expect(response.headers['x-ratelimit-limit']).toBe(String(IMAGE_LIMIT.config.rateLimit.max))
    }
  })

  it('ảnh đại diện (kể cả BOARD tải lên) luôn INTERNAL: public 404, portal 200 khi đã đăng nhập', async () => {
    const response = await upload(main, 'board', 'AVATAR', { name: 'me.jpg', type: 'image/jpeg', content: jpeg() })
    const { id } = response.json()
    expect((await db.storedFile.findUniqueOrThrow({ where: { id } })).visibility).toBe('INTERNAL')

    expect((await main.app.inject({ method: 'GET', url: `/public/files/${id}` })).statusCode).toBe(404)
    const portal = await main.app.inject({ method: 'GET', url: `/portal/files/${id}`, headers: { 'x-test-user': 'member' } })
    expect(portal.statusCode).toBe(200)
    expect(portal.headers['x-content-type-options']).toBe('nosniff')
  })

  it('/portal/files/:id chưa đăng nhập: 401', async () => {
    const response = await upload(main, 'member', 'AVATAR', { name: 'me.jpg', type: 'image/jpeg', content: jpeg() })
    const portal = await main.app.inject({ method: 'GET', url: `/portal/files/${response.json().id}` })
    expect(portal.statusCode).toBe(401)
  })

  it('tài liệu (DOCUMENT) không tải được qua /portal/files/:id (404), tải qua D4', async () => {
    const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1024, 0x41)])
    const response = await upload(main, 'manager', 'DOCUMENT', { name: 'a.pdf', type: 'application/pdf', content: pdf })
    const portal = await main.app.inject({
      method: 'GET',
      url: `/portal/files/${response.json().id}`,
      headers: { 'x-test-user': 'member' },
    })
    expect(portal.statusCode).toBe(404)
  })

  it('ảnh bìa (COVER) tải được qua /portal/files/:id khi đã đăng nhập, ảnh bảng tin thì không (404)', async () => {
    const cover = await upload(main, 'member', 'COVER', { name: 'bia.jpg', type: 'image/jpeg', content: jpeg() })
    const ok = await main.app.inject({ method: 'GET', url: `/portal/files/${cover.json().id}`, headers: { 'x-test-user': 'member' } })
    expect(ok.statusCode).toBe(200)
    expect((await main.app.inject({ method: 'GET', url: `/portal/files/${cover.json().id}` })).statusCode).toBe(401)

    const feed = await upload(main, 'member', 'FEED_IMAGE', { name: 'bai.jpg', type: 'image/jpeg', content: jpeg() })
    const denied = await main.app.inject({ method: 'GET', url: `/portal/files/${feed.json().id}`, headers: { 'x-test-user': 'member' } })
    expect(denied.statusCode).toBe(404)
  })

  it('tệp PENDING không mở được qua mọi đường tải (404)', async () => {
    const pendingPublic = await db.storedFile.create({
      data: {
        storageKey: `files/${randomUUID()}`,
        originalName: 'cho-quet.jpg',
        mimeType: 'image/jpeg',
        size: 10,
        purpose: 'CONTENT_IMAGE',
        visibility: 'PUBLIC',
        scanStatus: 'PENDING',
        uploadedById: users.board.id,
      },
    })
    const pendingAvatar = await db.storedFile.create({
      data: {
        storageKey: `files/${randomUUID()}`,
        originalName: 'cho-quet.jpg',
        mimeType: 'image/jpeg',
        size: 10,
        purpose: 'AVATAR',
        visibility: 'INTERNAL',
        scanStatus: 'PENDING',
        uploadedById: users.board.id,
      },
    })
    main.objects.set(pendingPublic.storageKey, jpeg())
    main.objects.set(pendingAvatar.storageKey, jpeg())

    expect((await main.app.inject({ method: 'GET', url: `/public/files/${pendingPublic.id}` })).statusCode).toBe(404)
    const portal = await main.app.inject({
      method: 'GET',
      url: `/portal/files/${pendingAvatar.id}`,
      headers: { 'x-test-user': 'board' },
    })
    expect(portal.statusCode).toBe(404)
  })

  it('tệp không phải ảnh tải về dạng attachment, tên tiếng Việt được mã hóa', () => {
    expect(contentDisposition('attachment', 'Biên bản họp.pdf')).toBe(
      `attachment; filename="Bien ban hop.pdf"; filename*=UTF-8''Bi%C3%AAn%20b%E1%BA%A3n%20h%E1%BB%8Dp.pdf`,
    )
  })
})

describe('Thu nhỏ ảnh', () => {
  it('lưu các bản nhỏ, không lưu bản gốc; ?w= trả bản nhỏ nhất đủ rộng', async () => {
    const media = await fakeMedia(200, threeSizes)
    const testApp = await createTestApp({ MEDIA_URL: media.url })
    try {
      const response = await upload(testApp, 'manager', 'CONTENT_IMAGE', { name: 'ảnh bìa.jpg', type: 'image/jpeg', content: jpeg() })
      expect(response.statusCode).toBe(201)
      expect(media.received[0]?.equals(jpeg())).toBe(true)
      const { id } = response.json()
      const stored = await db.storedFile.findUniqueOrThrow({ where: { id } })
      expect(stored).toMatchObject({ width: 1600, height: 1200, smallWidths: [480, 960], mimeType: 'image/webp', size: 8, originalName: 'ảnh bìa.webp' })
      expect([...testApp.objects.values()].map(String).sort()).toEqual(['ban-1600', 'ban-480', 'ban-960', 'ban-link'])

      const get = (query: string, headers = {}) => testApp.app.inject({ method: 'GET', url: `/public/files/${id}${query}`, headers })
      for (const [query, body] of [['', 'ban-1600'], ['?w=1', 'ban-480'], ['?w=480', 'ban-480'], ['?w=481', 'ban-960'], ['?w=2000', 'ban-1600']] as const) {
        expect((await get(query)).body).toBe(body)
      }
      expect((await get('?w=abc')).statusCode).toBe(422)

      const first = await get('?w=480')
      expect(first.headers).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'public, max-age=86400' })
      const again = await get('?w=480', { 'if-none-match': first.headers.etag })
      expect(again.statusCode).toBe(304)
      expect(again.body).toBe('')
      expect((await get('?w=960', { 'if-none-match': first.headers.etag })).statusCode).toBe(200)

      const share = await get('/share.jpg')
      expect(share).toMatchObject({ statusCode: 200, body: 'ban-link' })
      expect(share.headers).toMatchObject({ 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' })
    } finally {
      await testApp.app.close()
      await media.close()
    }
  })

  it('ảnh để dán link: ảnh chưa có bản JPEG thì trả bản chính; ảnh nội bộ, ảnh lạ thì 404', async () => {
    const media = await fakeMedia(200, threeSizes)
    const testApp = await createTestApp({ MEDIA_URL: media.url })
    const plain = await createTestApp()
    try {
      const share = async (from: TestApp, user: 'manager' | 'member', purpose: string) => {
        const { id } = (await upload(from, user, purpose, { name: 'a.jpg', type: 'image/jpeg', content: jpeg() })).json()
        return from.app.inject({ method: 'GET', url: `/public/files/${id}/share.jpg` })
      }
      const original = await share(plain, 'manager', 'CONTENT_IMAGE')
      expect(original.statusCode).toBe(200)
      expect(original.headers['content-type']).toBe('image/jpeg')
      expect(original.rawPayload.equals(jpeg())).toBe(true)
      expect((await share(testApp, 'member', 'CONTENT_IMAGE')).statusCode).toBe(404)
      const kept = testApp.objects.size
      expect((await share(testApp, 'manager', 'AVATAR')).statusCode).toBe(404)
      // Ảnh không dán link được thì không lưu thêm bản JPEG.
      expect(testApp.objects.size).toBe(kept + 3)
      expect((await testApp.app.inject({ method: 'GET', url: '/public/files/khong-co/share.jpg' })).statusCode).toBe(404)
    } finally {
      await testApp.app.close()
      await plain.app.close()
      await media.close()
    }
  })

  it('ảnh riêng: ?w= và If-None-Match không vượt được kiểm quyền, bộ nhớ đệm chỉ ở máy người xem', async () => {
    const media = await fakeMedia(200, threeSizes)
    const testApp = await createTestApp({ MEDIA_URL: media.url })
    try {
      const { id } = (await upload(testApp, 'member', 'AVATAR', { name: 'me.jpg', type: 'image/jpeg', content: jpeg() })).json()
      const mine = await testApp.app.inject({ method: 'GET', url: `/portal/files/${id}?w=100`, headers: { 'x-test-user': 'member' } })
      expect(mine.body).toBe('ban-480')
      expect(mine.headers['cache-control']).toBe('private, max-age=300')
      const cached = { 'if-none-match': mine.headers.etag as string }
      expect((await testApp.app.inject({ method: 'GET', url: `/portal/files/${id}?w=100`, headers: cached })).statusCode).toBe(401)
      expect((await testApp.app.inject({ method: 'GET', url: `/public/files/${id}?w=100`, headers: cached })).statusCode).toBe(404)
    } finally {
      await testApp.app.close()
      await media.close()
    }
  })

  it('mã tệp lạ: 404 hoặc 422, không bao giờ 500; bấm hai lần ra hai tệp riêng', async () => {
    const get = async (id: string) => (await main.app.inject({ method: 'GET', url: `/public/files/${id}` })).statusCode
    expect([await get('khong-co'), await get('%00'), await get('a%20b')]).toEqual([404, 422, 422])
    const send = () => upload(main, 'member', 'AVATAR', { name: 'me.jpg', type: 'image/jpeg', content: jpeg() })
    const [first, second] = await Promise.all([send(), send()])
    expect(first.json().id).not.toBe(second.json().id)
  })

  it('ảnh hỏng: 422 có câu dễ hiểu, không lưu gì', async () => {
    const media = await fakeMedia(422, { error: 'invalid_image' })
    const testApp = await createTestApp({ MEDIA_URL: media.url })
    try {
      const response = await upload(testApp, 'manager', 'CONTENT_IMAGE', { name: 'hong.jpg', type: 'image/jpeg', content: jpeg() })
      expect(response.statusCode).toBe(422)
      expect(response.json()).toMatchObject({ error: 'validation', message: expect.stringContaining('chưa đọc được ảnh này') })
      expect(testApp.objects.size).toBe(0)
      expect(await db.storedFile.count({ where: { uploadedById: users.manager.id, originalName: { startsWith: 'hong' } } })).toBe(0)
    } finally {
      await testApp.app.close()
      await media.close()
    }
  })

  it('dịch vụ tắt, báo bận hoặc trả lời lạ: vẫn tải lên được, lưu nguyên bản', async () => {
    const busy = await fakeMedia(503, { error: 'busy' })
    const strange = await fakeMedia(200, { hello: 'world' })
    try {
      for (const url of [`http://127.0.0.1:${await closedPort()}`, busy.url, strange.url]) {
        const testApp = await createTestApp({ MEDIA_URL: url })
        const response = await upload(testApp, 'manager', 'CONTENT_IMAGE', { name: 'a.jpg', type: 'image/jpeg', content: jpeg() })
        expect(response.statusCode).toBe(201)
        const stored = await db.storedFile.findUniqueOrThrow({ where: { id: response.json().id } })
        expect(stored).toMatchObject({ mimeType: 'image/jpeg', width: null, smallWidths: [] })
        const download = await testApp.app.inject({ method: 'GET', url: `/public/files/${stored.id}?w=480` })
        expect(download.rawPayload.equals(jpeg())).toBe(true)
        await testApp.app.close()
      }
    } finally {
      await busy.close()
      await strange.close()
    }
  })

  it('tài liệu không đi qua dịch vụ ảnh, kể cả khi là ảnh', async () => {
    const media = await fakeMedia(200, threeSizes)
    const testApp = await createTestApp({ MEDIA_URL: media.url })
    try {
      const response = await upload(testApp, 'manager', 'DOCUMENT', { name: 'scan.jpg', type: 'image/jpeg', content: jpeg() })
      expect(response.statusCode).toBe(201)
      expect(media.received).toHaveLength(0)
    } finally {
      await testApp.app.close()
      await media.close()
    }
  })

  it('thể lệ PDF và ảnh GIF không đi qua dịch vụ ảnh, lưu đúng từng byte', async () => {
    const media = await fakeMedia(422, { error: 'invalid_image' })
    const testApp = await createTestApp({ MEDIA_URL: media.url })
    const files = [
      { purpose: 'EVENT_RULES', name: 'the-le.pdf', type: 'application/pdf', content: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 0x20)]) },
      { purpose: 'FEED_IMAGE', name: 'dong.gif', type: 'image/gif', content: Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(64)]) },
    ]
    try {
      for (const { purpose, ...file } of files) {
        const response = await upload(testApp, 'manager', purpose, file)
        expect(response.statusCode).toBe(201)
        const stored = await db.storedFile.findUniqueOrThrow({ where: { id: response.json().id } })
        expect(stored).toMatchObject({ mimeType: file.type, originalName: file.name, width: null })
        expect(testApp.objects.get(stored.storageKey)?.equals(file.content)).toBe(true)
      }
      expect(media.received).toHaveLength(0)
      expect((await upload(testApp, 'manager', 'EVENT_RULES', { name: 'a.jpg', type: 'image/jpeg', content: jpeg() })).statusCode).toBe(422)
    } finally {
      await testApp.app.close()
      await media.close()
    }
  })

  it('ảnh lưu nguyên bản lúc dịch vụ nghỉ được thu nhỏ lại, xóa bản gốc; ảnh không đọc được thì để yên', async () => {
    const testApp = await createTestApp()
    const media = await fakeMedia(200, threeSizes)
    const broken = await fakeMedia(422, { error: 'invalid_image' })
    const scanner = createScanner(testApp.config)
    const context = { storage: testApp.storage, scanner }
    const send = async (name: string) =>
      (await upload(testApp, 'manager', 'CONTENT_IMAGE', { name, type: 'image/jpeg', content: jpeg() })).json().id as string
    const stored = (id: string) => db.storedFile.findUniqueOrThrow({ where: { id } })
    try {
      const id = await send('goc.jpg')
      const before = await stored(id)
      await shrinkOriginals({ ...context, mediaUrl: `http://127.0.0.1:${await closedPort()}` }, silentLog, { batchSize: 1 })
      expect(await stored(id)).toMatchObject({ storageKey: before.storageKey, mimeType: 'image/jpeg' })

      await shrinkOriginals({ ...context, mediaUrl: media.url }, silentLog, { batchSize: 1 })
      expect(await stored(id)).toMatchObject({ mimeType: 'image/webp', originalName: 'goc.webp', smallWidths: [480, 960] })
      expect(testApp.objects.has(before.storageKey)).toBe(false)
      expect((await testApp.app.inject({ method: 'GET', url: `/public/files/${id}?w=480` })).body).toBe('ban-480')
      expect((await testApp.app.inject({ method: 'GET', url: `/public/files/${id}/share.jpg` })).body).toBe('ban-link')

      const bad = await send('hong.jpg')
      await shrinkOriginals({ ...context, mediaUrl: broken.url }, silentLog, { batchSize: 1 })
      expect(await stored(bad)).toMatchObject({ mimeType: 'image/jpeg', width: null })
      // Lượt sau không gửi lại ảnh này.
      await shrinkOriginals({ ...context, mediaUrl: broken.url }, silentLog, { batchSize: 1 })
      expect(broken.received).toHaveLength(1)
    } finally {
      await testApp.app.close()
      await media.close()
      await broken.close()
    }
  })

  it('ảnh cũ được thêm bản 160 và 1200 còn thiếu, các bản khác giữ nguyên; làm một lần là xong', async () => {
    const testApp = await createTestApp()
    const media = await fakeMedia(200, { ...threeSizes, variants: [160, 480, 960, 1200, 1600].map((width) => ({ width, height: width, data: Buffer.from(`moi-${width}`).toString('base64') })) })
    const oldMedia = await fakeMedia(200, threeSizes)
    const scanner = createScanner(testApp.config)
    const context = { storage: testApp.storage, scanner, mediaUrl: media.url }
    const storageKey = `files/cu-${randomUUID()}`
    const uploader = await db.user.findFirstOrThrow({ select: { id: true } })
    const { id } = await db.storedFile.create({
      data: { storageKey, originalName: 'cu.webp', mimeType: 'image/webp', size: 6, width: 1600, height: 1600, smallWidths: [480, 960], purpose: 'AVATAR', visibility: 'INTERNAL', scanStatus: 'CLEAN', uploadedById: uploader.id },
    })
    await testApp.storage.put(storageKey, Buffer.from('chinh'), 'image/webp')
    try {
      // Dịch vụ ảnh bản cũ chưa có hai cỡ này: chưa làm gì, lượt sau vẫn thử lại ảnh này.
      expect(await addMissingSizes({ ...context, mediaUrl: oldMedia.url }, silentLog, { batchSize: 1 })).toEqual({ added: 0 })
      await addMissingSizes(context, silentLog, { batchSize: 1 })
      expect(await db.storedFile.findUniqueOrThrow({ where: { id } })).toMatchObject({ storageKey, smallWidths: [160, 480, 960, 1200] })
      expect(['-160', '-480', '-960', '-1200', ''].map((part) => testApp.objects.get(storageKey + part)?.toString())).toEqual(['moi-160', undefined, undefined, 'moi-1200', 'chinh'])
      await addMissingSizes(context, silentLog, { batchSize: 1 })
      expect(media.received.filter((body) => String(body) === 'chinh')).toHaveLength(1)
    } finally {
      await db.storedFile.delete({ where: { id } })
      await testApp.app.close()
      await media.close()
      await oldMedia.close()
    }
  })

  it('nhiều lượt tải cùng lúc đều xong; tệp quá lớn không giữ mất chỗ', async () => {
    const testApp = await createTestApp()
    try {
      const big = await Promise.all(
        Array.from({ length: 5 }, () => upload(testApp, 'member', 'AVATAR', { name: 'to.jpg', type: 'image/jpeg', content: jpeg(20 * 1024 * 1024 + 1) })),
      )
      expect(big.map((response) => response.statusCode)).toEqual(Array(5).fill(422))
      const small = await Promise.all(
        Array.from({ length: 9 }, () => upload(testApp, 'member', 'AVATAR', { name: 'nho.jpg', type: 'image/jpeg', content: jpeg() })),
      )
      expect(small.map((response) => response.statusCode)).toEqual(Array(9).fill(201))
    } finally {
      await testApp.app.close()
    }
  })

  it('phát hiện mã độc thì xóa hết các bản', async () => {
    const media = await fakeMedia(200, threeSizes)
    const clamd = await fakeClamd('Eicar-Test-Signature FOUND')
    const testApp = await createTestApp({ MEDIA_URL: media.url, FILE_SCAN_MODE: 'clamav', CLAMAV_PORT: clamd.port })
    try {
      const response = await upload(testApp, 'manager', 'CONTENT_IMAGE', { name: 'virus.jpg', type: 'image/jpeg', content: jpeg() })
      expect(response.statusCode).toBe(422)
      expect(clamd.received[0]?.equals(jpeg())).toBe(true)
      expect(testApp.objects.size).toBe(0)
    } finally {
      await testApp.app.close()
      await media.close()
      await new Promise((resolve) => clamd.server.close(resolve))
    }
  })
})

describe('Quét mã độc (ClamAV)', () => {
  it('clamd trả FOUND: 422, tệp không còn trong kho, REJECTED, có nhật ký SECURITY', async () => {
    const clamd = await fakeClamd('Eicar-Test-Signature FOUND')
    const testApp = await createTestApp({ FILE_SCAN_MODE: 'clamav', CLAMAV_PORT: clamd.port })
    try {
      const response = await upload(testApp, 'manager', 'CONTENT_IMAGE', {
        name: 'virus.jpg',
        type: 'image/jpeg',
        content: jpeg(),
      })
      expect(response.statusCode).toBe(422)
      expect(clamd.received[0]?.equals(jpeg())).toBe(true)

      const stored = await db.storedFile.findFirstOrThrow({
        where: { uploadedById: users.manager.id, originalName: 'virus.jpg' },
        orderBy: { createdAt: 'desc' },
      })
      expect(stored.scanStatus).toBe('REJECTED')
      expect(testApp.objects.has(stored.storageKey)).toBe(false)

      const log = await db.auditLog.findFirst({ where: { targetType: 'FILE', targetId: stored.id } })
      expect(log).toMatchObject({ action: 'file.malware_detected', category: 'SECURITY', result: 'FAILURE' })
      expect(log?.metadata).toMatchObject({ signature: 'Eicar-Test-Signature' })
    } finally {
      await testApp.app.close()
      await new Promise((resolve) => clamd.server.close(resolve))
    }
  })

  it('clamd không phản hồi: giữ PENDING (không tải được); tác vụ file-scan quét lại thành CLEAN', async () => {
    const testApp = await createTestApp({ FILE_SCAN_MODE: 'clamav', CLAMAV_PORT: await closedPort() })
    const clamd = await fakeClamd('OK')
    try {
      const response = await upload(testApp, 'manager', 'CONTENT_IMAGE', { name: 'cho.jpg', type: 'image/jpeg', content: jpeg() })
      expect(response.statusCode).toBe(201)
      const { id, scanStatus } = response.json()
      expect(scanStatus).toBe('PENDING')
      expect((await testApp.app.inject({ method: 'GET', url: `/public/files/${id}` })).statusCode).toBe(404)

      const scanner = createScanner({ ...testApp.config, CLAMAV_PORT: clamd.port })
      await rescanPendingFiles({ storage: testApp.storage, scanner }, silentLog, { olderThanMs: 0, batchSize: 1000 })
      expect((await db.storedFile.findUniqueOrThrow({ where: { id } })).scanStatus).toBe('CLEAN')
      expect((await testApp.app.inject({ method: 'GET', url: `/public/files/${id}` })).statusCode).toBe(200)
    } finally {
      await testApp.app.close()
      await new Promise((resolve) => clamd.server.close(resolve))
    }
  })

  it('production không có FILE_SCAN_MODE=clamav: API không khởi động', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow()
    expect(() => loadConfig({ NODE_ENV: 'production', FILE_SCAN_MODE: 'skip' })).toThrow('FILE_SCAN_MODE')
  })

  // Chạy với ClamAV thật: `node scripts/compose.mjs --profile scan up -d clamav` rồi `CLAMAV_E2E=1 pnpm --filter @apc/api test`.
  // Chuỗi EICAR ghép lúc chạy, không lưu nguyên văn trong repo để phần mềm diệt virus không cách ly file này.
  it.skipIf(!process.env.CLAMAV_E2E)('ClamAV thật phát hiện tệp thử EICAR', async () => {
    const eicar = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('')
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' })
    const result = await clamdScan(config.CLAMAV_HOST, config.CLAMAV_PORT, Buffer.from(eicar))
    expect(result.status).toBe('infected')
  })
})
