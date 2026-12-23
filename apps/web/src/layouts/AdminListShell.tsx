import { type ReactNode, useEffect, useRef, useState } from 'react'
import { matchPath, Outlet, UNSAFE_LocationContext as LocationContext, useLocation, useNavigate, useNavigationType } from 'react-router-dom'

import { AdminModal } from '../components/AdminModal'
import { RefreshContext } from '../hooks/useApi'
import { writeCount } from '../lib/api'
import type { MenuItem } from '../lib/menu'

/** Vị trí của trang đang mở trong lịch sử của tab, do router ghi sẵn. */
const historyIndex = () => Number((window.history.state as { idx?: number } | null)?.idx ?? 0)

/**
 * Danh sách vừa tải lại có thể xếp dòng đang đứng sang chỗ khác, vd mở đơn mới thì đơn sang cột Đang xem: dòng cũ bị dựng lại
 * nên con trỏ rơi về đầu trang. Trong vài giây sau khi đóng modal, đưa con trỏ về đúng dòng đó ở chỗ mới.
 */
function keepFocus() {
  const href = document.activeElement?.getAttribute('href')
  if (!href) return
  const observer = new MutationObserver(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>(`main a[href="${CSS.escape(href)}"]`)?.focus()
  })
  const stop = () => {
    observer.disconnect()
    clearTimeout(timer)
    document.removeEventListener('pointerdown', stop)
  }
  const timer = setTimeout(stop, 5000)
  document.addEventListener('pointerdown', stop)
  observer.observe(document.body, { childList: true, subtree: true })
  return stop
}

/**
 * Trang cha (danh sách, hồ sơ) kèm các trang con của nó (chi tiết, tạo, sửa): mở trang con thì trang cha giữ nguyên phía sau, trang con
 * hiện trong modal, đóng thì về trang đã mở nó. URL vẫn là của trang con, nên gửi link, tải lại trang hay bấm Lùi đều đúng.
 */
export function AdminListShell({ item, children }: { item: MenuItem; children: ReactNode }) {
  const location = useLocation()
  const navigationType = useNavigationType()
  const navigate = useNavigate()
  // Đường dẫn thật của trang cha (item.to có thể chứa tham số, vd /admin/recruitment/:id/applications).
  const listPath = matchPath({ path: item.to, end: false }, location.pathname)?.pathname ?? item.to
  const isList = matchPath({ path: item.to, end: true }, location.pathname) !== null
  const child = isList ? undefined : item.children?.find((page) => matchPath({ path: page.to, end: true }, location.pathname))

  // Danh sách đọc bộ lọc từ URL: khi modal mở, cho nó thấy URL lúc chưa mở để không mất bộ lọc, không tải lại.
  const [listLocation, setListLocation] = useState(isList ? location : { ...location, pathname: listPath, search: '', hash: '', key: 'list' })
  if (isList && listLocation !== location) setListLocation(location)

  // Bấm link mở modal: nhớ vị trí trong lịch sử để đóng thì lùi về đúng trang đã mở nó, và nút Lùi sau đó không mở lại modal.
  // Mở thẳng bằng link, tải lại trang hay bấm Lùi, Tiến vào thì không chắc trang trước là gì, nên về danh sách.
  const openedFrom = () => (!isList && navigationType === 'PUSH' ? historyIndex() : null)
  const [openedAt, setOpenedAt] = useState(openedFrom)
  const [wasList, setWasList] = useState(isList)
  if (wasList !== isList) {
    setWasList(isList)
    setOpenedAt(openedFrom())
  }
  const close = () => {
    if (openedAt === null) navigate({ pathname: listPath, search: listLocation.search }, { state: listLocation.state })
    else navigate(openedAt - 1 - historyIndex())
  }

  // Trong modal có ghi dữ liệu thì danh sách tải lại khi đóng, không dựng lại: giữ chỗ cuộn, chữ đang gõ ở ô tìm.
  const seen = useRef(writeCount())
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!isList) return
    if (seen.current !== writeCount()) setVersion((value) => value + 1)
    return () => {
      seen.current = writeCount()
    }
  }, [isList])
  useEffect(() => (version > 0 ? keepFocus() : undefined), [version])

  return (
    <>
      <LocationContext.Provider value={{ location: isList ? location : listLocation, navigationType }}>
        <RefreshContext.Provider value={version}>{children}</RefreshContext.Provider>
      </LocationContext.Provider>
      {!isList && (
        <AdminModal key="modal" page narrow={child?.narrow ?? false} title={child?.label ?? item.label} onClose={close}>
          <Outlet />
        </AdminModal>
      )}
    </>
  )
}
