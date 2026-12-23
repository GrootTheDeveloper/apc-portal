import { useState } from 'react'

import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import type { ExportCreated } from './types'

/** Tải tệp vừa xuất mà không rời trang, nên form đang gõ dở vẫn còn. */
export function saveExport({ id, filename }: ExportCreated) {
  const link = document.createElement('a')
  link.href = `/api/portal/exports/${encodeURIComponent(id)}/download`
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/** Tải danh sách của buổi thành tệp CSV, theo đúng bộ lọc truyền vào. Tệp chỉ người bấm tải được. */
export function useRegistrationExport(eventId: string) {
  const toast = useToast()
  const [exporting, setExporting] = useState(false)

  async function download(filters: Record<string, string | undefined>) {
    setExporting(true)
    try {
      const file = await api<ExportCreated>(`/admin/events/${eventId}/registrations/export`, { method: 'POST', body: filters })
      saveExport(file)
      toast('Danh sách đang được tải về máy', { label: 'Tải lại', onClick: () => saveExport(file) })
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa tải được danh sách, bạn thử lại nhé.')
    } finally {
      setExporting(false)
    }
  }
  return { exporting, download }
}
