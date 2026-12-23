import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '../components/Button'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import type { useSiteSource } from '../hooks/useSiteSource'
import { api } from '../lib/api'
import { formatDate } from '../lib/format'
import { SITE_PATHS } from '../lib/siteText'

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const HOME = '/admin/website'

/** Dải trên cùng khi xem bản nháp hoặc một bản cũ của website. */
export function SitePreviewBar({ preview: { mode, version, error } }: { preview: NonNullable<ReturnType<typeof useSiteSource>['preview']> }) {
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const day = version && formatDate(version.publishedAt).slice(0, 5)
  const text = error
    ? error.message
    : mode === 'draft'
      ? 'Bạn đang xem bản nháp, khách chưa thấy những chỗ mới sửa.'
      : version
        ? `Bạn đang xem bản ngày ${day}, ${version.pageTitle}: ${capital(version.note)}`
        : 'Tụi mình đang mở bản này…'
  return (
    <div role="status" className="admin-area site-preview-bar relative z-[60] flex flex-wrap items-center gap-x-4 gap-y-2.5 bg-ink px-4 py-3 text-paper md:px-8">
      <b className="min-w-0 flex-1 basis-64">{text}</b>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void navigate(HOME)}>
          Thoát
        </Button>
        {version && !version.running && (
          <Button type="button" onClick={() => setAsking(true)}>
            <Icon name="history" className="text-[20px]" />
            Dùng lại bản này
          </Button>
        )}
      </div>
      {version && (
        <ConfirmDialog
          open={asking}
          title="Dùng lại bản này?"
          description={
            <>
              <p>
                {version.pageTitle} sẽ quay về bản "{capital(version.note)}" ({[day, version.publishedBy?.fullName].filter(Boolean).join(', ')}). <b>Web sẽ đổi ngay</b>, mọi khách truy cập sẽ thấy bản đó.
              </p>
              <p className="mt-3 text-[15px] text-muted">Bản đang chạy vẫn được giữ trong mục Các bản trước nên bạn có thể dùng lại lúc nào cũng được.</p>
            </>
          }
          confirmLabel="Dùng lại bản này"
          confirmIcon="history"
          danger
          reason="none"
          onConfirm={async () => {
            await api(`${HOME}/versions/${version.id}/restore`, { body: { updatedAt: version.updatedAt } })
            await navigate(HOME, { state: { restored: { title: version.pageTitle, path: SITE_PATHS[version.page] } } })
          }}
          onClose={() => setAsking(false)}
          onReload={() => window.location.reload()}
        />
      )}
    </div>
  )
}
