// Đo RAM của API: lúc nghỉ, lúc 50 người cùng dùng 60 giây, và sau khi mọi người rời đi. Chạy sau `pnpm build`, từ gốc repo:
//   DATABASE_URL=postgresql://.../apc_l node load/memory.mjs <cookie apc_session của một thành viên>
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'

const PORT = process.env.API_PORT ?? '3899'
const token = process.argv[2]
const seconds = Number(process.env.SECONDS ?? 60)
const report = `setInterval(() => process.send?.({ ...process.memoryUsage() }), 500).unref()`
const api = spawn(process.execPath, ['--expose-gc', '--import', `data:text/javascript,${encodeURIComponent(`${report}; process.on('message', () => gc())`)}`, 'apps/api/dist/server.js'], {
  env: { ...process.env, API_PORT: PORT, TRUST_PROXY: '127.0.0.1', NODE_ENV: 'development' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
})
let now = { rss: 0, heapUsed: 0, external: 0 }, peak = 0
api.on('message', (usage) => { now = usage; peak = Math.max(peak, usage.rss) })
const mb = (bytes) => `${(bytes / 1048576).toFixed(0)} MB`
const print = (label) => console.log(`| ${label} | ${mb(now.rss)} | ${mb(now.heapUsed)} | ${mb(now.external)} |`)

for (let i = 0; i < 60 && !(await fetch(`http://127.0.0.1:${PORT}/health`).catch(() => null))?.ok; i++) await wait(500)
await wait(10_000)
console.log('| Lúc | RSS | Heap đang dùng | Ngoài heap |\n| --- | --- | --- | --- |')
print('Nghỉ')

const paths = ['/public/home', '/public/events', '/public/news', '/public/projects', '/public/about', '/auth/me', '/portal/me/home', '/portal/feed', '/portal/members', '/portal/events', '/portal/notifications']
const times = []
let failed = 0
async function round(turn) {
  const until = Date.now() + seconds * 1000
  await Promise.all(Array.from({ length: 50 }, async (_, person) => {
    for (let i = person; Date.now() < until; i++) {
      const start = performance.now()
      const reply = await fetch(`http://127.0.0.1:${PORT}${paths[i % paths.length]}`, { headers: { cookie: `apc_session=${token}`, 'x-forwarded-for': `10.0.0.${person + 1}` } }).catch(() => null)
      await reply?.arrayBuffer()
      if (!reply?.ok) failed++
      times.push(performance.now() - start)
      await wait(200 + Math.random() * 600)
    }
  }))
  print(`50 người, lượt ${turn}`)
  await wait(15_000)
  api.send('gc')
  await wait(1500)
  print(`Sau lượt ${turn}, đã dọn`)
}
// Chạy ba lượt: heap sau khi dọn mà cao dần qua từng lượt là đang giữ bộ nhớ.
for (const n of [1, 2, 3]) await round(n)
times.sort((a, b) => a - b)
console.log(`\nĐỉnh RSS ${mb(peak)}; ${times.length} request, hỏng ${failed}, p50 ${times[Math.floor(times.length / 2)].toFixed(0)} ms, p95 ${times[Math.floor(times.length * 0.95)].toFixed(0)} ms`)
api.kill()
