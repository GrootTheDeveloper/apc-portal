import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { PersonCard } from '../../../components/PersonCard'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../lib/api'
import type { DataRequest } from '../../../lib/dataRequests'
import { LevelChoice } from '../card/LevelChoice'
import { LEVEL_WEB, type MyCard, type WebLevel, webLevel } from '../card/types'
import { CorrectionDialog } from '../profile/CorrectionDialog'
import { ExportDialog, PhotoRemovalDialog } from './dialogs'
import { RequestCard } from './RequestCard'

type Consents = { targets: { project: { id: string; title: string } | null; consents: { purpose: string; active: boolean }[] }[]; eventMedia: boolean }
type Dialog = 'photo' | 'export' | 'correction' | 'deletion'

const REQUESTS_SHOWN = 3

/** Quyền riêng tư của tôi (PAGE-MEM-12 tới 15): hiện gì trên web, và dữ liệu CLB giữ về mình. Gạt là đổi ngay. */
export function PortalPrivacyPage() {
  const { user } = useAuth()
  const card = useApi<MyCard>('/portal/me/card')
  const consents = useApi<Consents>('/portal/privacy/consents')
  const requests = useApi<Page<DataRequest>>('/portal/data-requests?pageSize=50')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const toast = useToast()

  return (
    <main>
      <Seo title="Quyền riêng tư" robots="noindex, nofollow" path="/portal/privacy" />
      <div className={card.data && consents.data ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(320px,34%,440px)] lg:gap-x-12' : ''}>
        <div>
          <h1 className="font-display text-[29px] font-extrabold leading-[1.05] lg:text-[44px]">
            Quyền riêng tư<span className="max-lg:hidden"> của tôi</span>
          </h1>
          <p className="mb-1.5 mt-0.5 text-muted lg:mb-6">
            Khi bạn gạt công tắc, thay đổi sẽ có hiệu lực ngay<span className="max-lg:hidden"> mà không cần bấm lưu</span>.
          </p>
        </div>
        <AsyncState
          loading={card.loading || consents.loading}
          error={card.error ?? consents.error}
          empty={!card.data || !consents.data}
          onRetry={() => {
            card.reload()
            consents.reload()
          }}
        >
          {card.data && consents.data && <WebSettings card={card.data} consents={consents.data} onReportPhoto={() => setDialog('photo')} />}
        </AsyncState>
        <div className="lg:col-start-1">
          <h2 className="mb-1 mt-8 font-display text-[25px] font-bold leading-[1.12] lg:text-[30px]">Dữ liệu của bạn</h2>
          <p className="text-muted lg:max-w-[75ch]">
            <span className="max-lg:hidden">Thông tin CLB đang lưu về bạn là của bạn. </span>Nếu bạn muốn xem, sửa hay xóa, cứ báo tụi mình nhé.
          </p>
        </div>
      </div>
      <ul className="mb-6 mt-3.5 grid gap-2 lg:grid-cols-3 lg:gap-6">
        <DataTile icon="download" title="Tải về" action="Tải dữ liệu của tôi" text="Khi bấm nút, bạn sẽ tải ngay một tệp gồm hồ sơ, các buổi đã tham gia, dự án, đơn tuyển và những lần bạn đồng ý." onClick={() => setDialog('export')} />
        <DataTile icon="edit" title="Yêu cầu sửa" action="Gửi yêu cầu sửa" text="Nếu tên hoặc MSSV chưa đúng, bạn báo để tụi mình sửa giúp. Các thông tin khác bạn có thể tự chỉnh trong mục Hồ sơ." onClick={() => setDialog('correction')} />
        <DataTile danger icon="delete" title="Yêu cầu xóa" action="Gửi yêu cầu xóa" text="Tụi mình sẽ xóa thông tin liên lạc, ảnh và phần bạn tự giới thiệu, nhưng vẫn giữ lại tên, ban, vai và các giấy đã cấp. Sau khi xóa, bạn sẽ không thể khôi phục lại." onClick={() => setDialog('deletion')} />
      </ul>

      <Requests requests={requests} />

      {dialog === 'photo' && <PhotoRemovalDialog onClose={() => setDialog(null)} onSent={requests.reload} />}
      {dialog === 'export' && <ExportDialog onClose={() => setDialog(null)} />}
      {dialog === 'correction' && (
        <CorrectionDialog
          onClose={() => {
            setDialog(null)
            requests.reload()
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === 'deletion'}
        danger
        title="Yêu cầu xóa thông tin liên lạc và ảnh"
        description={
          <div className="grid gap-3">
            <p className="flex gap-2.5">
              <Icon name="delete" className="text-[24px] text-apc-red-deep" />
              <span>
                <b>Sẽ xóa:</b> số Zalo, email liên hệ, ảnh, lớp, link cá nhân, kỹ năng và phần bạn tự giới thiệu. Trang của bạn trên web cũng được gỡ, mọi đồng ý của bạn được thu hồi.
              </span>
            </p>
            <p className="flex gap-2.5">
              <Icon name="check_circle" className="text-[24px] text-apc-blue" />
              <span>
                <b>Vẫn giữ:</b> tên, MSSV, ban, vai, các buổi đã tham gia và giấy đã cấp. Bạn vẫn đăng nhập được như cũ.
              </span>
            </p>
            <p className="rounded-[10px] bg-apc-red-pale px-3 py-2.5 font-bold">Ban Chủ nhiệm xác minh rồi mới xóa. Sau khi xóa, bạn sẽ không thể khôi phục lại. Việc này chỉ ảnh hưởng đến 1 tài khoản là của bạn.</p>
          </div>
        }
        reason="none"
        confirmLabel="Gửi yêu cầu xóa"
        onConfirm={async () => {
          await api('/portal/data-requests', { body: { type: 'DELETION', reason: 'Gửi từ trang Quyền riêng tư' } })
          requests.reload()
          toast(user?.alumni ? 'Đã gửi yêu cầu, bạn theo dõi ở trang này nhé' : 'Đã gửi yêu cầu. Khi xử lý xong, tụi mình sẽ báo ở chuông thông báo')
        }}
        onClose={() => setDialog(null)}
      />
    </main>
  )
}

/** Hai công tắc, mức hiện và thẻ xem trước. Đổi trên màn trước rồi mới gọi API; lỗi thì trả về như cũ. */
function WebSettings({ card, consents: initial, onReportPhoto }: { card: MyCard; consents: Consents; onReportPhoto: () => void }) {
  const [web, setWeb] = useState(card.web)
  const [consents, setConsents] = useState(initial)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const level = webLevel(web)
  const projects = consents.targets.filter((target) => target.project !== null)

  // Lần bấm trong lúc đang lưu thì bỏ qua; không khóa hẳn công tắc và ô chọn, vì khóa là mất tiêu điểm bàn phím.
  async function save(body: object, optimistic: () => void) {
    if (pending) return
    const before = { web, consents }
    setPending(true)
    setError('')
    optimistic()
    try {
      setConsents(await api<Consents>('/portal/privacy/consents', { method: 'PUT', body }))
    } catch (caught) {
      setWeb(before.web)
      setConsents(before.consents)
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được, bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }
  const setLevel = (next: WebLevel) => void save({ level: next }, () => setWeb(LEVEL_WEB[next]))

  const seen = !web.name
    ? 'Khi bạn bật công tắc đầu tiên, khách xem web sẽ thấy ảnh đại diện, ảnh bìa, tên, ban, khóa, câu giới thiệu, kỹ năng và dự án của bạn.'
    : web.profile
      ? 'Khách xem web đang thấy ảnh đại diện, ảnh bìa, tên, ban, khóa, câu giới thiệu, kỹ năng và dự án của bạn.'
      : web.photo
        ? 'Khách xem web đang thấy ảnh đại diện, ảnh bìa, tên và vai trò của bạn.'
        : 'Khách xem web đang thấy tên và vai trò của bạn, chưa thấy ảnh.'

  return (
    <>
      <div className="min-w-0">
        <SwitchRow title="Hiện tên và ảnh của tôi trên web" checked={web.name} disabled={pending} onChange={(on) => setLevel(on ? 'FULL' : 'OFF')}>
          Tùy chọn này áp dụng cho các mục Gương mặt, APC qua các năm và Dự án.
          <span className="mt-1 block max-lg:hidden">
            {web.name ? 'Nếu bạn tắt công tắc này, thẻ của bạn sẽ không còn hiện trên web.' : 'Khi bạn bật công tắc này, thẻ của bạn sẽ hiện trên web.'}
          </span>
        </SwitchRow>
        {web.name && (
          <div className="pb-4">
            <LevelChoice value={level} onChange={setLevel} className="sm:grid-cols-2" />
            {level === null && <p className="mt-2 text-[15px] text-muted">Hiện web chỉ có tên của bạn, chưa có ảnh. Bạn chọn một mức ở trên nếu muốn đổi nhé.</p>}
          </div>
        )}
        {/* Đã bật chung thì mọi dự án đều hiện, không cần chọn riêng. */}
        {!web.name && projects.length > 0 && (
          <details className="group pb-4">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-extrabold text-apc-blue [&::-webkit-details-marker]:hidden">
              Chỉ hiện ở trang của một dự án
              <Icon name="expand_more" className="text-[22px] transition-[rotate] group-open:rotate-180" />
            </summary>
            <ul>
              {projects.map(({ project, consents: items }) => {
                const active = items.some((item) => item.purpose === 'PUBLIC_NAME' && item.active)
                return (
                  <li key={project!.id}>
                    <SwitchRow
                      title={project!.title}
                      small
                      checked={active}
                      disabled={pending}
                      onChange={(on) =>
                        void save({ level: on ? 'NAME_PHOTO' : 'OFF', projectId: project!.id }, () =>
                          setConsents((current) => ({
                            ...current,
                            targets: current.targets.map((target) => (target.project?.id === project!.id ? { ...target, consents: target.consents.map((item) => ({ ...item, active: on && item.purpose !== 'PUBLIC_PROFILE' })) } : target)),
                          })),
                        )
                      }
                    >
                      Hiện tên và ảnh của bạn trong danh sách người làm.
                    </SwitchRow>
                  </li>
                )
              })}
            </ul>
          </details>
        )}
        <SwitchRow
          title="Cho phép dùng ảnh của tôi trên fanpage"
          checked={consents.eventMedia}
          disabled={pending}
          onChange={(on) => void save({ purpose: 'EVENT_MEDIA', granted: on }, () => setConsents((current) => ({ ...current, eventMedia: on })))}
        >
          Khi bạn bật mục này, Ban Truyền thông có thể đăng ảnh có bạn trong các buổi sinh hoạt.
        </SwitchRow>
        {error && (
          <p role="alert" className="mb-2 rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
            {error}
          </p>
        )}
        <Button type="button" variant="text" onClick={onReportPhoto}>
          <Icon name="hide_image" className="text-[20px]" />
          Báo ảnh cần gỡ
        </Button>
        <div className="mt-2 flex items-center gap-3 rounded-2xl bg-soft p-3.5 lg:hidden">
          <PersonAvatar key={card.avatarUrl} name={card.fullName} src={card.avatarUrl} size={60} />
          <p className="min-w-0 flex-1 text-[15px] text-muted">
            <b className="block text-[16px] text-ink">{card.fullName}</b>
            {seen}
          </p>
        </div>
      </div>
      <aside className="max-lg:hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-[1/4] lg:self-start lg:[overflow-wrap:anywhere]">
        <p className="mb-2 flex items-center gap-2 font-extrabold">
          <Icon name={web.name ? 'visibility' : 'visibility_off'} className="text-[20px] text-apc-blue" />
          {web.name ? 'Khách xem web sẽ thấy bạn thế này' : 'Khách xem web chưa thấy bạn'}
        </p>
        <PersonCard fullName={card.fullName} title={card.title} line={web.profile || !web.name ? card.tagline : null} avatarUrl={web.photo || !web.name ? card.avatarUrl : null} className={`[--photo:clamp(250px,min(22vw,34vh),320px)] ${web.name ? '' : '[&>div:first-child]:opacity-45'}`} />
      </aside>
    </>
  )
}

/** Một dòng có công tắc lớn ở bên phải, dưới công tắc ghi rõ đang bật hay tắt. */
function SwitchRow({ title, checked, disabled, onChange, small = false, children }: { title: string; checked: boolean; disabled: boolean; onChange: (on: boolean) => void; small?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <div className="flex items-center gap-4 py-[17px] max-lg:border-t max-lg:border-[#D5DDE8] lg:border-t-2 lg:border-soft lg:py-6">
      <div className="min-w-0 flex-1">
        <p id={id} className={`font-display font-bold leading-[1.12] [overflow-wrap:anywhere] ${small ? 'text-[18px]' : 'text-[19px] lg:text-[21px]'}`}>
          {title}
        </p>
        <p id={`${id}-note`} className="mt-0.5 text-[15px] text-muted lg:max-w-[75ch]">
          {children}
        </p>
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-labelledby={id} aria-describedby={`${id}-note`} aria-disabled={disabled} onClick={() => onChange(!checked)} className="-mr-1 grid min-w-[66px] shrink-0 justify-items-center gap-[3px] rounded-lg p-1 aria-disabled:cursor-default">
        <span aria-hidden className={`block h-[33px] w-[57px] rounded-full p-1 transition-colors ${checked ? 'bg-apc-blue' : 'bg-[#8093AD]'}`}>
          <span className={`block h-[25px] w-[25px] rounded-full bg-paper transition-[translate] ${checked ? 'translate-x-6' : ''}`} />
        </span>
        <b className={`text-[14px] ${checked ? 'text-apc-blue' : 'text-muted'}`}>{checked ? 'Đang bật' : 'Đang tắt'}</b>
      </button>
    </div>
  )
}

/** Máy tính là ô có giải thích; điện thoại chỉ còn nút, lời giải thích nằm trong hộp mở ra. */
function DataTile({ icon, title, text, action, danger = false, onClick }: { icon: string; title: string; text: string; action: string; danger?: boolean; onClick: () => void }) {
  return (
    <li className={`flex flex-col gap-2.5 lg:rounded-2xl lg:px-[18px] lg:pb-[18px] lg:pt-4 ${danger ? 'lg:bg-apc-red-pale' : 'lg:bg-soft'}`}>
      <h3 className="flex items-center gap-2.5 font-display text-[21px] font-bold leading-[1.12] max-lg:hidden">
        <Icon name={icon} className={`text-[30px] ${danger ? 'text-apc-red-deep' : 'text-apc-blue'}`} />
        {title}
      </h3>
      <p className="flex-1 text-[15px] text-muted max-lg:hidden">{text}</p>
      <Button type="button" variant={danger ? 'danger' : 'outline'} className="max-lg:!min-h-[50px]" onClick={onClick}>
        <Icon name={icon} className="text-[20px]" />
        {action}
      </Button>
    </li>
  )
}

function Requests({ requests }: { requests: ReturnType<typeof useApi<Page<DataRequest>>> }) {
  const [all, setAll] = useState(false)
  const { hash } = useLocation()
  const section = useRef<HTMLElement>(null)
  const items = requests.data?.items ?? []
  const loaded = requests.data !== undefined
  // Mở từ chuông: chờ danh sách tải xong rồi mới cuộn tới.
  useEffect(() => {
    if (loaded && hash === '#requests') section.current?.scrollIntoView({ behavior: 'instant' })
  }, [loaded, hash])

  if (loaded && items.length === 0) return null
  return (
    <section ref={section} id="requests" className="scroll-mt-24">
      <h2 className="mb-2.5 font-display text-[20px] font-bold leading-[1.12]">Yêu cầu của bạn</h2>
      <AsyncState loading={requests.loading} error={requests.error} empty={false} onRetry={requests.reload}>
        <ul className="grid gap-2.5 lg:grid-cols-2 lg:gap-6">
          {(all ? items : items.slice(0, REQUESTS_SHOWN)).map((item) => (
            <li key={item.id}>
              <RequestCard request={item} />
            </li>
          ))}
        </ul>
        {!all && items.length > REQUESTS_SHOWN && (
          <Button type="button" variant="text" className="mt-1" onClick={() => setAll(true)}>
            <Icon name="expand_more" className="text-[20px]" />
            Xem {items.length - REQUESTS_SHOWN} yêu cầu trước đó
          </Button>
        )}
      </AsyncState>
    </section>
  )
}
