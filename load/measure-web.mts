// Đo LCP, CLS, thời gian máy bận và cỡ tải của bản build web, máy chậm 4 lần, mạng 4G (9 Mbps, trễ 165 ms) và 4G yếu (1,6 Mbps, trễ 150 ms). Chạy từ gốc repo, sau `pnpm build`:
//   DATABASE_URL=postgresql://.../apc_l pnpm --filter @apc/api exec tsx ../../load/measure-web.mts
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

import { openSession } from './login.mjs'

const ROOT = path.resolve(import.meta.dirname, '../apps/web')
const PORT = Number(process.env.WEB_PORT ?? 5899)
const RUNS = Number(process.env.RUNS ?? 3)
process.env.WEB_URL = `http://localhost:${PORT}`

const { buildApp } = await import('../apps/api/src/app.js')
const { loadConfig } = await import('../apps/api/src/config.js')
const { db } = await import('../apps/api/src/db/client.js')
const app = buildApp(loadConfig(), { logStream: { write() {} } })
await app.listen({ host: '127.0.0.1', port: 0 })
const apiPort = (app.server.address() as { port: number }).port

// Phục vụ như Nginx: nén chữ, tệp có mã băm lưu lâu, đường lạ trả index.html, /api chuyển cho API.
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const dist = path.join(ROOT, 'dist')
const packed = new Map<string, Buffer>()
const web = http.createServer(async (request, response) => {
  const url = request.url!
  if (url.startsWith('/api/')) {
    const upstream = http.request({ port: apiPort, host: '127.0.0.1', path: url.slice(4), method: request.method, headers: request.headers }, async (reply) => {
      const chunks: Buffer[] = []
      for await (const chunk of reply) chunks.push(chunk as Buffer)
      const body = Buffer.concat(chunks)
      const json = reply.headers['content-type']?.includes('json') && body.length > 1024
      const headers = { ...reply.headers }
      delete headers['content-length']
      response.writeHead(reply.statusCode!, { ...headers, ...(json ? { 'content-encoding': 'gzip' } : {}) }).end(json ? gzipSync(body) : body)
    })
    return void request.pipe(upstream)
  }
  const wanted = path.join(dist, decodeURIComponent(url.split('?')[0]!))
  const file = path.extname(wanted) && wanted.startsWith(dist) ? wanted : path.join(dist, 'index.html')
  const body = await readFile(file).catch(() => null)
  if (!body) return void response.writeHead(404).end()
  const text = /\.(html|js|css|svg)$/.test(file)
  if (text && !packed.has(file)) packed.set(file, gzipSync(body))
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=3600', ...(text ? { 'content-encoding': 'gzip' } : {}) }).end(text ? packed.get(file) : body)
})
await new Promise<void>((resolve) => web.listen(PORT, resolve))

const { chromium } = createRequire(path.join(ROOT, 'package.json'))('@playwright/test') as typeof import('../apps/web/node_modules/@playwright/test')
const browser = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {})
const board = await openSession('board')
const member = await openSession('gia.minh')
const pages: [string, string?][] = [['/'], ['/events'], ['/recruitment'], ['/portal', member], ['/admin', board]]

type Vitals = { lcp: number; cls: number; busy: number; element: string; shifts: string[] }
async function measure(url: string, token: string | undefined, phone: boolean, weak: boolean) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } })
  if (token) await context.addCookies([{ name: 'apc_session', value: token, url: `http://localhost:${PORT}` }])
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: weak ? 150 : 165, downloadThroughput: ((weak ? 1.6 : 9) * 1024 * 1024) / 8, uploadThroughput: ((weak ? 0.75 : 1.5) * 1024 * 1024) / 8 })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const kind = new Map<string, string>()
  const names = new Map<string, string>()
  const size: Record<string, number> = {}
  const files: string[] = []
  cdp.on('Network.responseReceived', (event) => { kind.set(event.requestId, event.type); names.set(event.requestId, event.response.url.split('/').pop()!.slice(0, 60)) })
  cdp.on('Network.loadingFinished', (event) => { const type = kind.get(event.requestId) ?? 'Other'; size[type] = (size[type] ?? 0) + event.encodedDataLength / 1024; if (event.encodedDataLength > 40_000) files.push(`${names.get(event.requestId)} ${(event.encodedDataLength / 1024).toFixed(0)}`) })
  // tsx bọc hàm bằng __name, trong trang không có.
  await page.addInitScript('window.__name = (run) => run')
  await page.addInitScript(() => {
    const v = ((window as unknown as { __v: Vitals }).__v = { lcp: 0, cls: 0, busy: 0, element: '', shifts: [] })
    const name = (node: Element | null | undefined) => (node ? `${node.tagName.toLowerCase()}.${String(node.className).split(' ').slice(0, 3).join('.')}` : '?')
    new PerformanceObserver((list) => { for (const entry of list.getEntries() as (PerformanceEntry & { element?: Element })[]) { v.lcp = entry.startTime; v.element = name(entry.element) } }).observe({ type: 'largest-contentful-paint', buffered: true })
    let session = 0, from = 0, last = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node?: Element }[] })[]) {
        if (entry.hadRecentInput) continue
        if (entry.startTime - last > 1000 || entry.startTime - from > 5000) { session = 0; from = entry.startTime }
        last = entry.startTime
        session += entry.value
        v.cls = Math.max(v.cls, session)
        if (entry.value > 0.01) v.shifts.push(`${entry.value.toFixed(3)} ${entry.sources.slice(0, 2).map((source) => name(source.node)).join(' + ')}`)
      }
    }).observe({ type: 'layout-shift', buffered: true })
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) v.busy += Math.max(0, entry.duration - 50) }).observe({ type: 'longtask', buffered: true })
  })
  // Máy chậm nên mạng nghỉ lâu giữa hai đợt gọi: đợi 2 giây không còn gì đang tải.
  let open = 0, quiet = Date.now()
  cdp.on('Network.requestWillBeSent', () => { open++ })
  for (const event of ['Network.loadingFinished', 'Network.loadingFailed'] as const) cdp.on(event, () => { open--; quiet = Date.now() })
  await page.goto(`http://localhost:${PORT}${url}`, { timeout: 60_000 }).catch(() => {})
  for (const end = Date.now() + 30_000; Date.now() < end && (open > 0 || Date.now() - quiet < 2000); ) await page.waitForTimeout(200)
  const vitals = await page.evaluate(() => (window as unknown as { __v: Vitals }).__v)
  await context.close()
  return { ...vitals, size, files }
}

const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!
console.log('| Trang | Màn | Mạng | LCP (ms) | CLS | Máy bận (ms) | JS (KB) | CSS | Phông | Ảnh | API |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
const notes: string[] = []
const SETS = { '390': [true, false], '390-yeu': [true, true], '1280': [false, false] } as const
for (const set of (process.env.SETS ?? '390,390-yeu,1280').split(',') as (keyof typeof SETS)[]) {
  const [phone, weak] = SETS[set]
  for (const [url, token] of pages) {
    const runs = []
    for (let i = 0; i < RUNS; i++) runs.push(await measure(url, token, phone, weak))
    const { size, element, shifts, files } = runs.at(-1)!
    const kb = (...types: string[]) => types.reduce((sum, type) => sum + (size[type] ?? 0), 0).toFixed(0)
    console.log(`| ${url} | ${phone ? 390 : 1280} | ${weak ? '4G yếu' : '4G'} | ${middle(runs.map((run) => run.lcp)).toFixed(0)} | ${middle(runs.map((run) => run.cls)).toFixed(3)} | ${middle(runs.map((run) => run.busy)).toFixed(0)} | ${kb('Script')} | ${kb('Stylesheet')} | ${kb('Font')} | ${kb('Image')} | ${kb('Fetch', 'XHR')} |`)
    notes.push(`${url} ${set}: LCP ở ${element}${shifts.length ? `; nhảy: ${shifts.slice(0, 5).join(' | ')}` : ''}; tệp nặng: ${files.join(', ')}`)
  }
}
console.log(`\n${notes.join('\n')}`)
await browser.close()
web.close()
await app.close()
await db.$disconnect()
