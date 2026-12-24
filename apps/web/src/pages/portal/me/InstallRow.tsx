import { useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Icon } from '../../../components/Icon'
import { installSteps, isInstalled, openInstall, useInstallOffer } from '../../../lib/install'

/** Cài web thành ứng dụng trên điện thoại. Đã mở từ ứng dụng thì ẩn. */
export function InstallRow({ className }: { className: string }) {
  const offer = useInstallOffer()
  const [guide, setGuide] = useState(false)
  if (isInstalled()) return null
  return (
    <li className="lg:hidden">
      <button type="button" className={className} onClick={() => (offer ? void openInstall(offer) : setGuide(true))}>
        <Icon name="install_mobile" className="text-[23px] text-apc-blue" />
        Cài APC lên điện thoại
      </button>
      {guide && (
        <AdminModal small title="Cài APC lên điện thoại" onClose={() => setGuide(false)}>
          <div className="grid gap-3.5 p-1 pb-4">
            <p>Cài xong, bạn mở APC từ màn hình chính như một ứng dụng. Khi có bản mới, ứng dụng tự cập nhật nên bạn không phải cài lại.</p>
            <ol className="grid gap-2.5">
              {installSteps(navigator.userAgent).map((step, index) => (
                <li key={step} className="flex items-start gap-3 rounded-xl bg-soft px-3.5 py-3">
                  <b aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-apc-blue text-[15px] font-extrabold text-paper">
                    {index + 1}
                  </b>
                  <span className="min-w-0">{step}</span>
                </li>
              ))}
            </ol>
            <p className="text-[15px] text-muted">Lần đầu mở ứng dụng, có thể bạn cần đăng nhập lại một lần.</p>
          </div>
          <div className="admin-actions">
            <ModalCloseButton>Đóng</ModalCloseButton>
          </div>
        </AdminModal>
      )}
    </li>
  )
}
