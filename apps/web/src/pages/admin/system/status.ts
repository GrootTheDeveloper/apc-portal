import { formatDayMonth, formatTime, vnParts } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'

// Đổi số đo từ /admin/system/status thành từng ô: đang ra sao và hỏng thì làm gì.

export type SystemStatus = {
  measuredAt: string
  server: { uptimeSeconds: number; version?: string }
  database: { ok: boolean; sizeBytes: number | null }
  storage: { ok: boolean }
  disk: { totalBytes: number; usedBytes: number } | null
  email: { configured: boolean; reachable: boolean; from: string; sent: number; failed: number; stuck: number }
  scanner: { enabled: boolean; ok: boolean; pending: number }
  media: { configured: boolean; ok: boolean }
  backup: { configured: boolean; lastAt: string | null }
  restoreDrill: { date: string; result: 'success' | 'failure' } | null
  jobs: { name: string; everyMs: number; startedAt: string; lastRunAt: string | null; ok: boolean | null }[]
  onlineUsers: number
}

export type Level = 'ok' | 'warn' | 'bad' | 'off'

export type Card = {
  key: 'server' | 'disk' | 'drill' | 'backup' | 'database' | 'storage' | 'email' | 'scanner' | 'media'
  icon: string
  title: string
  level: Level
  badge: string
  value: string
  note?: string
  /** việc cần làm khi ô không ổn */
  todo?: string
  percent?: number
}

const BADGE: Record<Level, string> = { ok: 'Ổn', warn: 'Cần xem', bad: 'Cần sửa', off: 'Chưa bật' }
/** quá mốc này kể từ bản gần nhất là đêm qua đã lỡ (sao lưu chạy mỗi ngày) */
const BACKUP_LATE_MS = 26 * 3600_000
const DISK_FULL = 0.8

const decimal = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)
const size = (bytes: number) => (bytes >= 1024 ** 3 ? `${decimal(bytes / 1024 ** 3)} GB` : `${decimal(bytes / 1024 ** 2)} MB`)

export function uptime(seconds: number) {
  if (seconds >= 86_400) return `Chạy liên tục ${Math.floor(seconds / 86_400)} ngày`
  if (seconds >= 3600) return `Chạy liên tục ${Math.floor(seconds / 3600)} giờ`
  return `Mới khởi động lại ${Math.max(1, Math.floor(seconds / 60))} phút trước`
}

/** "Hôm nay 02:00", "Hôm qua 02:00", "20/12 02:00" */
export function when(value: string, now: Date) {
  const days = daysUntil(value, now)
  return `${days === 0 ? 'Hôm nay' : days === -1 ? 'Hôm qua' : formatDayMonth(value)} ${formatTime(value)}`
}

const dayText = (date: string) => formatDayMonth(`${date}T00:00:00+07:00`)

/** Cùng ngày của tháng sau; tháng ngắn hơn thì lấy ngày cuối tháng. */
export function nextMonth(date: string) {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, last))).toISOString().slice(0, 10)
}

const today = (now: Date) => {
  const { year, month, day } = vnParts(now)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

type Body = Omit<Card, 'key' | 'icon' | 'title' | 'badge'> & { badge?: string }

function disk({ disk }: SystemStatus): Body {
  if (!disk) return { level: 'off', badge: 'Chưa đo', value: 'Chưa đo được' }
  const used = disk.usedBytes / disk.totalBytes
  const gb = (bytes: number) => Math.round(bytes / 1024 ** 3)
  const body = { value: `${gb(disk.usedBytes)} trên ${gb(disk.totalBytes)} GB`, note: `Còn trống ${gb(disk.totalBytes - disk.usedBytes)} GB`, percent: Math.round(used * 100) }
  return used < DISK_FULL
    ? { level: 'ok', ...body }
    : { level: 'bad', badge: 'Sắp đầy', ...body, todo: 'Dọn log và bản dựng cũ trên máy chủ, hoặc xin thêm dung lượng.' }
}

function drill({ restoreDrill }: SystemStatus, now: Date): Body {
  if (!restoreDrill) {
    return { level: 'warn', value: 'Chưa ghi lần nào', note: 'Nên thử mỗi tháng một lần', todo: 'Thử khôi phục một bản sao lưu vào chỗ trống rồi ghi lại ở đây.' }
  }
  const due = nextMonth(restoreDrill.date)
  const note = `Mỗi tháng một lần, lần tới ${dayText(due)}`
  if (restoreDrill.result === 'failure') {
    return { level: 'bad', value: `${dayText(restoreDrill.date)}, chưa được`, note, todo: 'Bạn tìm nguyên nhân rồi thử lại nhé, vì khi chưa khôi phục được thì chưa chắc bản sao dùng được.' }
  }
  const body = { value: `${dayText(restoreDrill.date)}, thành công`, note }
  return today(now) <= due ? { level: 'ok', ...body } : { level: 'warn', ...body, todo: 'Đã quá hạn thử của tháng này, bạn hẹn người giữ quyền kỹ thuật làm nhé.' }
}

function backup({ backup }: SystemStatus, now: Date): Body {
  if (!backup.configured) {
    return { level: 'warn', badge: 'Chưa nối', value: 'Chưa biết', note: 'Trang này chưa đọc được trạng thái sao lưu.', todo: 'Người giữ quyền kỹ thuật nối tệp trạng thái sao lưu với máy chủ.' }
  }
  const fix = 'Xem log của tác vụ sao lưu, sửa lỗi rồi chạy lại một lần.'
  if (!backup.lastAt) return { level: 'bad', value: 'Chưa có bản nào', todo: fix }
  const body = { value: when(backup.lastAt, now), note: 'Đã mã hóa, đẩy ra kho ngoài máy chủ và đọc lại khớp.' }
  return now.getTime() - new Date(backup.lastAt).getTime() <= BACKUP_LATE_MS ? { level: 'ok', ...body } : { level: 'bad', badge: 'Đã trễ', ...body, todo: fix }
}

function email({ email }: SystemStatus): Body {
  if (!email.configured) {
    return { level: 'bad', badge: 'Chưa nối', value: 'Chưa có hộp thư', todo: 'Người giữ quyền kỹ thuật cần nối hộp thư gửi thì thư mới đi được.' }
  }
  const body = { value: email.from }
  if (!email.reachable) return { level: 'bad', badge: 'Mất kết nối', ...body, todo: 'Kiểm tra mật khẩu và hạn mức của hộp thư gửi.' }
  if (email.stuck > 0) return { level: 'bad', ...body, note: `${email.stuck} thư chờ quá 15 phút`, todo: 'Bạn khởi động lại máy chủ, nếu thư vẫn kẹt thì xem lỗi ở Email đã gửi.' }
  if (email.failed > 0) return { level: 'warn', ...body, note: `${email.failed} thư chưa tới trong 24 giờ`, todo: 'Mở Email đã gửi để xem lý do và gửi lại.' }
  return { level: 'ok', badge: 'Đã kết nối', ...body, note: 'Người giữ quyền kỹ thuật đổi hộp thư theo hướng dẫn vận hành.' }
}

function scanner({ scanner }: SystemStatus): Body {
  const note = scanner.pending > 0 ? `${scanner.pending} tệp đang chờ quét` : 'Không có tệp nào chờ quét'
  if (!scanner.enabled) return { level: 'warn', badge: 'Đang tắt', value: 'Chưa quét', note: 'Tụi mình đang nhận tệp tải lên mà chưa quét virus.', todo: 'Bật quét virus trước khi nhận tệp thật.' }
  if (scanner.ok) return { level: 'ok', value: 'Đang chạy', note }
  return { level: 'bad', value: 'Không trả lời', note, todo: 'Khởi động lại dịch vụ quét virus. Tệp mới tải lên sẽ mở được sau khi quét xong.' }
}

function media({ media }: SystemStatus): Body {
  if (!media.configured) return { level: 'off', value: 'Chưa bật', note: 'Ảnh tải lên đang được lưu nguyên bản.' }
  if (media.ok) return { level: 'ok', value: 'Đang chạy', note: 'Thu nhỏ ảnh và bỏ vị trí chụp.' }
  return { level: 'bad', value: 'Không trả lời', todo: 'Khởi động lại dịch vụ ảnh. Trong lúc đó ảnh được lưu nguyên bản, còn cả vị trí chụp.' }
}

export function systemCards(status: SystemStatus, now = new Date()): Card[] {
  const card = (key: Card['key'], icon: string, title: string, { badge, ...body }: Body): Card => ({ key, icon, title, badge: badge ?? BADGE[body.level], ...body })
  const { server, database, storage } = status
  return [
    card('server', 'dns', 'Máy chủ', { level: 'ok', value: 'Đang chạy', note: `${uptime(server.uptimeSeconds)}${server.version ? `, bản ${server.version}` : ''}` }),
    card('disk', 'hard_drive', 'Ổ đĩa', disk(status)),
    card('drill', 'history', 'Thử khôi phục', drill(status, now)),
    card('backup', 'cloud_upload', 'Bản sao lưu gần nhất', backup(status, now)),
    card('storage', 'inventory_2', 'Kho tệp', storage.ok
      ? { level: 'ok', value: 'Ghi được', note: 'Vừa ghi thử và xóa một tệp nhỏ.' }
      : { level: 'bad', value: 'Không ghi được', todo: 'Kiểm tra kho tệp còn chạy, còn chỗ và khóa truy cập còn đúng. Trong lúc này, mọi người chưa tải tệp lên được.' }),
    card('email', 'outgoing_mail', 'Hộp thư gửi', email(status)),
    card('database', 'database', 'Cơ sở dữ liệu', database.ok
      ? { level: 'ok', value: 'Đang chạy', ...(database.sizeBytes ? { note: `Đang giữ ${size(database.sizeBytes)}` } : {}) }
      : { level: 'bad', value: 'Không trả lời', todo: 'Xem log của cơ sở dữ liệu trên máy chủ rồi khởi động lại dịch vụ.' }),
    card('scanner', 'shield', 'Quét virus', scanner(status)),
    card('media', 'image', 'Dịch vụ ảnh', media(status)),
  ]
}

const JOBS: Record<string, { label: string; icon: string }> = {
  email: { label: 'Gửi thư đang chờ', icon: 'send' },
  'round-close': { label: 'Đóng đợt tuyển hết hạn', icon: 'event_busy' },
  'event-end': { label: 'Khép buổi đã qua', icon: 'event_available' },
  'contest-reminder': { label: 'Nhắc thí sinh trước ngày thi', icon: 'alarm' },
  'role-expiry': { label: 'Rà vai hết hạn', icon: 'manage_accounts' },
  'member-status': { label: 'Chuyển tạm nghỉ, ra trường đã hẹn', icon: 'event_repeat' },
  'export-cleanup': { label: 'Xóa tệp tải về quá hạn', icon: 'auto_delete' },
  retention: { label: 'Xóa đơn quá hạn', icon: 'auto_delete' },
  'retention-dry-run': { label: 'Đếm dữ liệu quá hạn', icon: 'manage_search' },
  'file-scan': { label: 'Quét lại tệp đang chờ', icon: 'shield' },
}

const every = (ms: number) => (ms >= 3600_000 ? 'Chạy mỗi giờ' : ms >= 60_000 ? 'Chạy mỗi phút' : `Chạy mỗi ${Math.round(ms / 1000)} giây`)

export type JobRow = { name: string; label: string; icon: string; note: string; time: string | null; state: 'ok' | 'bad' | 'waiting' }

export function jobRows({ jobs, email }: SystemStatus, now = new Date()): JobRow[] {
  return jobs.map((job) => {
    // Lỡ hai lượt liền (cộng 5 phút cho lượt chạy lâu) thì coi như đã đứng.
    const late = now.getTime() - new Date(job.lastRunAt ?? job.startedAt).getTime() > job.everyMs * 2 + 5 * 60_000
    const state = job.ok === false || late ? 'bad' : job.ok === null ? 'waiting' : 'ok'
    const sent = `Đã gửi ${email.sent} thư trong 24 giờ, ${email.failed > 0 ? `${email.failed} thư lỗi` : 'không lỗi'}`
    return {
      name: job.name,
      label: JOBS[job.name]?.label ?? job.name,
      icon: JOBS[job.name]?.icon ?? 'schedule',
      note:
        state === 'bad'
          ? `${job.ok === false ? 'Lượt gần nhất bị lỗi' : 'Đã lâu chưa chạy'}. Bạn nhờ người giữ quyền kỹ thuật xem log rồi khởi động lại máy chủ.`
          : job.name === 'email'
            ? sent
            : state === 'waiting'
              ? `${every(job.everyMs)}, chưa tới lượt đầu`
              : every(job.everyMs),
      time: job.lastRunAt ? formatTime(job.lastRunAt) : null,
      state,
    }
  })
}

export const problemCount = (cards: Card[], jobs: JobRow[]) =>
  cards.filter((card) => card.level === 'bad' || card.level === 'warn').length + jobs.filter((job) => job.state === 'bad').length
