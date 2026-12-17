import type { ReactNode } from 'react'

/**
 * Khối nội dung của trang quản trị: một hàng công cụ (tìm, lọc bên trái; nút tạo, xuất bên phải) rồi tới bảng hoặc form.
 * Bảng bên trong dùng class `admin-table`; nội dung không phải bảng bọc trong `admin-body`.
 */
export function AdminPanel({ filters, actions, children }: { filters?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="admin-panel">
      {(filters || actions) && (
        <div className="admin-toolbar">
          <div className="flex min-w-0 flex-1 flex-wrap items-end gap-2">{filters}</div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
