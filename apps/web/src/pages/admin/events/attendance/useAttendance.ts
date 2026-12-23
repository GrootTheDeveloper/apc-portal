import { useEffect, useMemo, useRef, useState } from 'react'

import { useApi } from '../../../../hooks/useApi'
import { showToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { shortName } from '../../recruitment/board'
import { ATTENDANCE_LABELS, type Mark, type Queue, rowKey, type Saved, serverRows, withQueue } from '../attendanceState'
import type { AttendanceData, AttendanceRow, AttendanceStatus } from '../types'

const POLL_MS = 10_000
const RETRY_MS = 8_000
const TIMEOUT_MS = 12_000
const BATCH = 100
const KEEP_MS = 12 * 60 * 60 * 1000

type MarkResult = { asOf: string; items: AttendanceRow[]; rejected: { key: string; reason: 'changed' | 'gone' }[] }

/** Lượt chưa gửi nằm ở máy này, nên tải lại trang hay lỡ tắt trình duyệt vẫn còn. Chỉ có mã và kết quả, không có tên. */
function loadQueue(name: string): Queue {
  try {
    const stored = JSON.parse(localStorage.getItem(name) ?? '{}') as Queue
    return Object.fromEntries(Object.entries(stored).filter(([, mark]) => Date.now() - Date.parse(mark.at) < KEEP_MS))
  } catch {
    return {}
  }
}
function storeQueue(name: string, queue: Queue) {
  try {
    if (Object.keys(queue).length > 0) localStorage.setItem(name, JSON.stringify(queue))
    else localStorage.removeItem(name)
  } catch {
    // Máy không cho lưu thì các lượt chờ vẫn còn trong trang đang mở.
  }
}

/** Mạng yếu có thể treo rất lâu; quá hạn thì coi như rớt mạng. Gửi lại cùng một lượt không gây hại. */
function send(eventId: string, marks: object[]) {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError(0, 'network', 'Mạng đang yếu.')), TIMEOUT_MS)
  })
  return Promise.race([api<MarkResult>(`/admin/events/${eventId}/attendance`, { method: 'PATCH', body: { marks } }), late]).finally(() => clearTimeout(timer))
}

/** Lỗi rồi sẽ hết: giữ lại và gửi sau. 401 thì chờ đăng nhập lại. */
const isTemporary = ({ status }: ApiError) => status === 0 || status === 401 || status === 429 || status >= 500

/**
 * Danh sách điểm danh và các lượt bấm. Chạm là hiện ngay rồi gửi nền theo lô; rớt mạng thì giữ lại, tự gửi khi có mạng.
 * Danh sách tự đọc lại 10 giây một lần để thấy lượt của người điểm danh cùng.
 */
export function useAttendance(eventId: string, userId: string) {
  const { data, error, loading, reload } = useApi<AttendanceData>(eventId ? `/admin/events/${eventId}/attendance` : null)
  const storeName = `apc-attendance:${userId}:${eventId}`
  const [queue, setQueueState] = useState<Queue>(() => loadQueue(storeName))
  const [saved, setSaved] = useState<Saved>({})
  /** lần gửi gần nhất không tới: các lượt đang chờ hiện nút Thử lại */
  const [stuck, setStuck] = useState<'network' | 'server' | null>(null)
  /** lời nhắn trên từng dòng khi người khác vừa ghi khác */
  const [clashes, setClashes] = useState<Record<string, string>>({})
  /** các lượt không ghi được nữa: buổi đã chốt, đổi tình trạng, hoặc bạn ấy vừa hủy giữ chỗ */
  const [lost, setLost] = useState<{ message: string; names: string[] } | null>(null)

  const queueRef = useRef(queue)
  const sending = useRef(false)
  const signedOut = useRef(false)
  /** đã rời trang: lượt đang gửi mà hỏng thì không còn ai gửi lại, phải báo */
  const left = useRef(false)
  useEffect(() => {
    left.current = false
    return () => {
      left.current = true
    }
  }, [])
  const rows = useMemo(() => (data ? serverRows(data, saved) : []), [data, saved])
  const latest = useRef({ rows, reload })
  useEffect(() => {
    latest.current = { rows, reload }
  })

  function setQueue(next: Queue) {
    queueRef.current = next
    setQueueState(next)
    storeQueue(storeName, next)
  }

  const namesOf = (keys: string[]) => latest.current.rows.filter((row) => keys.includes(rowKey(row))).map((row) => shortName(row.fullName))

  async function flush() {
    if (sending.current) return
    sending.current = true
    try {
      for (;;) {
        const batch = Object.entries(queueRef.current).slice(0, BATCH)
        if (batch.length === 0) break
        const userIds = new Set(latest.current.rows.flatMap((row) => row.userId ?? []))
        const result = await send(eventId, batch.map(([key, mark]) => ({ ...(userIds.has(key) ? { userId: key } : { registrationId: key }), ...mark })))
        const fresh = new Map(result.items.map((row) => [rowKey(row), row]))
        const next = { ...queueRef.current }
        for (const [key, mark] of batch) {
          const now = next[key]
          if (now === mark) delete next[key]
          // Bấm tiếp trong lúc đang gửi: lượt mới nối theo kết quả vừa lưu.
          else if (now) next[key] = { ...now, from: fresh.get(key)?.attendanceStatus ?? now.from }
        }
        setSaved((current) => ({ ...current, ...Object.fromEntries([...fresh].map(([key, row]) => [key, { row, asOf: result.asOf }])) }))
        setQueue(next)
        setStuck(null)
        if (result.rejected.length > 0) {
          const changed = result.rejected.flatMap(({ key, reason }) => (reason === 'changed' ? [key] : []))
          const gone = result.rejected.flatMap(({ key, reason }) => (reason === 'gone' ? [key] : []))
          setClashes((current) => ({
            ...current,
            ...Object.fromEntries(changed.map((key) => [key, `Vừa có người khác ghi ${ATTENDANCE_LABELS[fresh.get(key)?.attendanceStatus ?? 'NOT_MARKED']}. Bạn xem lại giúp nhé.`])),
          }))
          if (gone.length > 0) setLost({ message: 'Có bạn vừa hủy giữ chỗ nên tụi mình chưa ghi được. Nếu bạn ấy đang ở đây, bạn gõ tên để thêm lại nhé.', names: namesOf(gone) })
          latest.current.reload()
        }
      }
    } catch (caught) {
      const failure = caught instanceof ApiError ? caught : new ApiError(500, 'unknown', '')
      if (left.current) {
        showToast(isTemporary(failure) ? `Còn ${Object.keys(queueRef.current).length} lượt điểm danh chưa gửi được. Bạn mở lại buổi này để tụi mình gửi tiếp nhé.` : `Lượt điểm danh vừa rồi chưa ghi được. ${failure.message}`)
      }
      signedOut.current = failure.status === 401
      if (isTemporary(failure)) setStuck(failure.code === 'network' ? 'network' : 'server')
      else {
        setLost({ message: failure.message, names: namesOf(Object.keys(queueRef.current)) })
        setQueue({})
        setStuck(null)
        latest.current.reload()
      }
    } finally {
      sending.current = false
    }
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })

  function mark(targets: AttendanceRow[], change: { to?: AttendanceStatus; noPhoto?: boolean }) {
    const known = new Map(rows.map((row) => [rowKey(row), row]))
    const next = { ...queueRef.current }
    for (const target of targets) {
      const key = rowKey(target)
      const waiting: Partial<Mark> | undefined = next[key]
      next[key] = {
        ...waiting,
        ...change,
        ...(change.to === undefined ? {} : { from: waiting?.from ?? known.get(key)?.attendanceStatus ?? target.attendanceStatus }),
        at: change.to === undefined ? (waiting?.at ?? new Date().toISOString()) : new Date().toISOString(),
      }
    }
    setClashes((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !targets.some((target) => rowKey(target) === key))))
    setQueue(next)
    void flush()
  }

  const loaded = data !== undefined
  const finalized = !!data?.event.finalizedAt
  // Lượt còn lại từ lần mở trước thì gửi ngay khi đã có danh sách.
  useEffect(() => {
    if (loaded && Object.keys(queueRef.current).length > 0) void flushRef.current()
  }, [loaded])

  useEffect(() => {
    if (!loaded || finalized) return
    const timer = setInterval(() => document.visibilityState === 'visible' && latest.current.reload(), POLL_MS)
    return () => clearInterval(timer)
  }, [loaded, finalized])

  useEffect(() => {
    if (!stuck) return
    // Hết phiên mà thẻ đang ẩn thì chờ: người khác có thể vừa đăng nhập ở thẻ kia, gửi lúc này là ghi nhầm tên người làm.
    const retry = () => {
      if (!signedOut.current || document.visibilityState === 'visible') void flushRef.current()
    }
    const timer = setInterval(retry, RETRY_MS)
    window.addEventListener('online', retry)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', retry)
    }
  }, [stuck])

  const pending = Object.keys(queue).length
  useUnsaved(stuck !== null && pending > 0, undefined, {
    title: `Còn ${pending} lượt chưa gửi được`,
    text: 'Tụi mình vẫn giữ các lượt này ở máy của bạn. Khi có mạng, bạn mở lại trang này để tụi mình gửi tiếp nhé.',
    leave: 'Rời trang',
    stay: 'Ở lại',
  })

  return {
    data,
    error,
    loading,
    reload,
    rows: useMemo(() => withQueue(rows, queue), [rows, queue]),
    mark,
    /** nhận dòng vừa thêm nhanh mà không chờ tải lại */
    accept: (row: AttendanceRow, asOf: string) => setSaved((current) => ({ ...current, [rowKey(row)]: { row, asOf } })),
    retry: () => void flush(),
    pending,
    stuck,
    isWaiting: (row: AttendanceRow) => stuck !== null && rowKey(row) in queue,
    clashOf: (row: AttendanceRow) => clashes[rowKey(row)],
    lost,
    dismissLost: () => setLost(null),
  }
}

export type Attendance = ReturnType<typeof useAttendance>
