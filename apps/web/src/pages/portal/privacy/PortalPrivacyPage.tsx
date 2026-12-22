import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { api } from '../../../lib/api'
import { type ConsentPurpose, PURPOSE_LABEL } from '../../../lib/dataRequests'
import { formatDateTime } from '../../../lib/format'

type Consent = {
  purpose: ConsentPurpose
  active: boolean
  effective: boolean
  grantedAt: string | null
  policyVersion: string | null
}
type Project = { id: string; title: string }
type Consents = { policyVersion: string; targets: { project: Project | null; consents: Consent[] }[] }

/** PAGE-MEM-12 — tự bật/tắt đồng ý công khai, chung hoặc riêng từng dự án (B5, MEM-12). */
export function PortalPrivacyPage() {
  const consents = useApi<Consents>('/portal/privacy/consents')
  // Kết quả của lần bật/tắt gần nhất; tải lại trang thì lấy từ API.
  const [saved, setSaved] = useState<Consents | null>(null)
  const [target, setTarget] = useState<{ project: Project | null; consent: Consent } | null>(null)
  const data = saved ?? consents.data

  const label = target ? PURPOSE_LABEL[target.consent.purpose].title.toLowerCase() : ''
  const place = target?.project ? `dự án "${target.project.title}"` : 'mọi nội dung công khai'

  return (
    <main>
      <Seo title="Quyền riêng tư — APC Portal" robots="noindex, nofollow" path="/portal/privacy" />
      <h1 className="portal-title">Quyền riêng tư</h1>
      <AdminPanel
        filters={
          <p className="self-center text-muted">
            Chọn thông tin nào của bạn được hiện trên trang công khai. Chỉ bạn đổi được; tắt là ẩn từ lần tải trang tiếp theo.
          </p>
        }
        actions={
          <>
            {data && <span className="text-muted">Phiên bản chính sách hiện hành: {data.policyVersion}</span>}
            <Link className={buttonClass('outline')} to="/portal/data-requests">
              Yêu cầu về dữ liệu của tôi
            </Link>
            <Link className={buttonClass('outline')} to="/privacy">
              Đọc chính sách
            </Link>
          </>
        }
      >
        <AsyncState loading={consents.loading} error={consents.error} empty={!data} onRetry={consents.reload}>
          {data?.targets.map(({ project, consents: items }) => (
            <section key={project?.id ?? 'general'}>
              <h2 className="admin-h2 bg-soft [overflow-wrap:anywhere]">
                {project ? `Dự án: ${project.title}` : 'Đồng ý chung'}
                <span className="block text-[14px] font-normal text-muted">
                  {project
                    ? 'Chỉ áp dụng cho trang của dự án này.'
                    : 'Áp dụng cho mọi nội dung công khai của APC. Tắt ở đây không tắt đồng ý riêng của từng dự án bên dưới.'}
                </span>
              </h2>
              <ul>
                {items.map((consent) => {
                  const text = PURPOSE_LABEL[consent.purpose]
                  return (
                    <li key={consent.purpose} className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-3 py-2">
                      <div className="min-w-0">
                        <h3 className="font-bold">
                          {text.title}: {consent.effective ? 'đang công khai' : 'không công khai'}
                        </h3>
                        <p className="text-muted">{text.text}</p>
                        {consent.grantedAt && (
                          <p className="text-[14px] text-muted">
                            Đồng ý lúc {formatDateTime(consent.grantedAt)}, theo chính sách {consent.policyVersion}.
                          </p>
                        )}
                        {!consent.active && consent.effective && (
                          <p className="text-[14px] font-bold text-apc-blue">Đang áp dụng theo đồng ý chung.</p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="shrink-0"
                        aria-label={`${consent.active ? 'Tắt' : 'Bật'} công khai ${text.title.toLowerCase()} ${project ? `cho dự án ${project.title}` : 'chung'}`}
                        onClick={() => setTarget({ project, consent })}
                      >
                        {consent.active ? 'Tắt' : 'Bật'}
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </AsyncState>
      </AdminPanel>

      <ConfirmDialog
        open={target !== null}
        title={target?.consent.active ? `Tắt công khai ${label}?` : `Bật công khai ${label}?`}
        description={
          target?.consent.active
            ? `Đồng ý của bạn cho ${place} bị thu hồi ngay. Lịch sử đồng ý vẫn được lưu.`
            : `Bạn đồng ý cho APC công khai ${label} của bạn trên ${place}, theo chính sách ${data?.policyVersion ?? ''}. Bạn tắt lại được bất cứ lúc nào.`
        }
        confirmLabel={target?.consent.active ? 'Tắt công khai' : 'Đồng ý công khai'}
        reason="none"
        onConfirm={async () => {
          if (!target) return
          setSaved(
            await api<Consents>('/portal/privacy/consents', {
              method: 'PUT',
              body: {
                purpose: target.consent.purpose,
                granted: !target.consent.active,
                ...(target.project ? { projectId: target.project.id } : {}),
              },
            }),
          )
          setTarget(null)
        }}
        onClose={() => setTarget(null)}
      />
    </main>
  )
}
