import { type ReactNode, useEffect, useRef, useState } from 'react'
import { matchPath, Outlet, UNSAFE_LocationContext as LocationContext, useLocation, useNavigate, useNavigationType } from 'react-router-dom'

import { AdminModal } from '../components/AdminModal'
import { writeCount } from '../lib/api'
import type { MenuItem } from '../lib/menu'

/**
 * Trang cha (danh sách, hồ sơ) kèm các trang con của nó (chi tiết, tạo, sửa): mở trang con thì trang cha giữ nguyên phía sau, trang con
 * hiện trong modal. URL vẫn là của trang con, nên gửi link, tải lại trang hay bấm Lùi đều đúng.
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

  // Trong modal có ghi dữ liệu thì tải lại danh sách khi đóng.
  const seen = useRef(writeCount())
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!isList) return
    if (seen.current !== writeCount()) setVersion((value) => value + 1)
    return () => {
      seen.current = writeCount()
    }
  }, [isList])

  return (
    <>
      <LocationContext.Provider value={{ location: isList ? location : listLocation, navigationType }}>
        <div key={version}>{children}</div>
      </LocationContext.Provider>
      {!isList && (
        <AdminModal key="modal" narrow={child?.narrow ?? false} title={child?.label ?? item.label} onClose={() => navigate({ pathname: listPath, search: listLocation.search })}>
          <Outlet />
        </AdminModal>
      )}
    </>
  )
}
