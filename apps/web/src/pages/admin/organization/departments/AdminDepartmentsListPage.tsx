import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { AdminPanel } from '../../../../components/AdminPanel'
import { useApi } from '../../../../hooks/useApi'
import { api, ApiError } from '../../../../lib/api'
import type { AdminDepartment } from '../types'

export function AdminDepartmentsListPage() {
  const { data, loading, error, reload } = useApi<AdminDepartment[]>('/admin/organization/departments')

  return (
    <main>
      <h1 className="sr-only">Ban chuyên môn</h1>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {data && <DepartmentsTable initialDepartments={data} reload={reload} />}
      </AsyncState>
    </main>
  )
}

function DepartmentsTable({
  initialDepartments,
  reload,
}: {
  initialDepartments: AdminDepartment[]
  reload: () => void
}) {
  // Chỉ giữ thứ tự đang xếp; nội dung từng ban luôn lấy từ dữ liệu mới nhất.
  const [order, setOrder] = useState<string[]>([])
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)
  const departments = [...initialDepartments].sort((a, b) => rank(a.id) - rank(b.id))
  const [savingOrder, setSavingOrder] = useState(false)
  const [orderMessage, setOrderMessage] = useState<string | null>(null)
  const [hasOrderChanges, setHasOrderChanges] = useState(false)

  function move(index: number, direction: 'up' | 'down') {
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= departments.length) return

    const updated = [...departments]
    const temp = updated[index]
    const target = updated[targetIndex]
    if (!temp || !target) return

    updated[index] = target
    updated[targetIndex] = temp

    setOrder(updated.map((department) => department.id))
    setHasOrderChanges(true)
    setOrderMessage(null)
  }

  async function handleSaveOrder() {
    setSavingOrder(true)
    setOrderMessage(null)
    try {
      await api('/admin/organization/departments/order', {
        method: 'PUT',
        body: { departmentIds: departments.map((d) => d.id) },
      })
      setHasOrderChanges(false)
      setOrderMessage('Đã lưu thứ tự hiển thị các ban.')
      reload()
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Không thể lưu thứ tự ban.'
      setOrderMessage(message)
    } finally {
      setSavingOrder(false)
    }
  }

  return (
    <AdminPanel actions={<>
      {hasOrderChanges && <Button disabled={savingOrder} variant="outline" onClick={handleSaveOrder}>{savingOrder ? 'Đang lưu...' : 'Lưu thứ tự mới'}</Button>}
      <Link className={buttonClass('primary')} to="/admin/organization/departments/new">+ Thêm ban chuyên môn</Link>
    </>}>
      {orderMessage && <div className="admin-note">{orderMessage}</div>}
      {hasOrderChanges && <p className="admin-note admin-note-gold">Thứ tự hiển thị các ban đã thay đổi.</p>}
      {departments.length === 0 && <p className="admin-body text-muted">Chưa có ban chuyên môn.</p>}
      <div className="admin-scroll">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Thứ tự</th>
              <th>Tên ban</th>
              <th>Mã ban</th>
              <th>Đầu mối liên hệ</th>
              <th className="text-right">Thành viên hoạt động</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {departments.map((dept, index) => {
              const isActive = dept.status === 'ACTIVE'
              return (
                <tr key={dept.id}>
                  <td>
                    <div className="flex items-center gap-1">
                      <button
                        aria-label="Đẩy lên"
                        className="rounded border border-ink/40 px-2 py-0.5 text-xs font-bold hover:bg-ink hover:text-paper disabled:opacity-30"
                        disabled={index === 0}
                        type="button"
                        onClick={() => move(index, 'up')}
                      >
                        ▲
                      </button>
                      <button
                        aria-label="Đẩy xuống"
                        className="rounded border border-ink/40 px-2 py-0.5 text-xs font-bold hover:bg-ink hover:text-paper disabled:opacity-30"
                        disabled={index === departments.length - 1}
                        type="button"
                        onClick={() => move(index, 'down')}
                      >
                        ▼
                      </button>
                      <span className="ml-2 font-code font-bold text-sm">{dept.order}</span>
                    </div>
                  </td>
                  <td>
                    <Link className="hover:text-apc-red hover:underline" to={`/admin/organization/departments/${dept.id}`}>
                      {dept.name}
                    </Link>
                  </td>
                  <td>{dept.code}</td>
                  <td>{dept.contactPoint || '—'}</td>
                  <td className="text-right">{dept.activeMemberCount ?? 0}</td>
                  <td>
                    <span
                      className={`admin-badge ${
                        isActive ? 'admin-badge-blue' : ''
                      }`}
                    >
                      {isActive ? 'Đang hoạt động' : 'Lưu trữ'}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </AdminPanel>
  )
}
