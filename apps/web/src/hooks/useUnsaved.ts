import { createContext, useContext, useEffect, useRef } from 'react'

/** Lưu nháp phần đang dở; không lưu được thì ném lỗi. */
export type SaveDraft = () => Promise<void>
/** Lời hỏi riêng khi rời đi, thay cho câu "chưa lưu phần này". */
export type LeaveText = { title: string; text: string; leave: string; stay: string }
type Check = { dirty: () => boolean; draft: () => SaveDraft | undefined; ask: () => LeaveText | undefined }
export type UnsavedScope = Set<Check>

/** Mọi chỗ đang có thể còn dữ liệu chưa lưu trên trang; UnsavedGuard hỏi trước khi rời trang. */
const page: UnsavedScope = new Set()
/** Trong modal thì khai báo với modal đó, để đóng modal nào chỉ hỏi về dữ liệu của modal ấy (AdminModal). */
export const UnsavedContext = createContext<UnsavedScope>(page)

export const anyUnsaved = (scope: UnsavedScope = page) => [...scope].some((check) => check.dirty())

export const leaveText = (scope: UnsavedScope = page) => [...scope].find((check) => check.dirty() && check.ask())?.ask()

/** Người dùng đã chọn bỏ phần đang dở: không hỏi lại nữa. */
export const discardUnsaved = () => page.clear()

/** Hàm lưu nháp cho mọi phần đang dở; có phần nào không lưu nháp được thì undefined. */
export function draftSaver(scope: UnsavedScope = page): SaveDraft | undefined {
  const savers = [...scope].filter((check) => check.dirty()).map((check) => check.draft())
  if (savers.length === 0 || savers.includes(undefined)) return undefined
  return async () => {
    for (const save of savers) await save?.()
  }
}

/**
 * Báo form còn thay đổi chưa lưu (STATE-08): đóng modal, sang trang khác, bấm Lùi hay đóng tab đều được hỏi lại.
 * AdminModal đã tự biết khi người dùng gõ vào ô bất kỳ, chỉ cần gọi khi phải chính xác hơn (form ngoài modal, thay đổi
 * bằng nút bấm, modal có nhiều phần lưu riêng). Đang gửi thì truyền false: `useUnsaved(dirty && !pending)`.
 * Trang soạn có lưu nháp thì truyền thêm `saveDraft`: hộp hỏi có nút Lưu nháp. Thứ sắp mất không phải chữ đang gõ thì truyền `ask`.
 */
export function useUnsaved(dirty: boolean, saveDraft?: SaveDraft, ask?: LeaveText) {
  const scope = useContext(UnsavedContext)
  const latest = useRef(dirty)
  useEffect(() => {
    latest.current = dirty
  }, [dirty])
  useUnsavedCheck(scope, () => latest.current, () => saveDraft, () => ask)
}

/** Đăng ký một phép kiểm vào `scope` trong lúc component còn trên màn. */
export function useUnsavedCheck(scope: UnsavedScope, dirty: Check['dirty'], draft: Check['draft'], ask: Check['ask'] = () => undefined) {
  const latest = useRef({ dirty, draft, ask })
  useEffect(() => {
    latest.current = { dirty, draft, ask }
  })
  useEffect(() => {
    const entry: Check = { dirty: () => latest.current.dirty(), draft: () => latest.current.draft(), ask: () => latest.current.ask() }
    scope.add(entry)
    return () => {
      scope.delete(entry)
    }
  }, [scope])
}
