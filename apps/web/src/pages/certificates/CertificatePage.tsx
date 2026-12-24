import { type FormEvent, type ReactNode, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { inputClass } from '../../components/formClass'
import { Icon } from '../../components/Icon'
import { PageTitle, Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { formatCode, formatDate } from '../../lib/format'
import { CardScreen } from '../auth/AuthScreen'
import type { Credentials } from '../lookup/types'
import { monthYear, type PaperData, paperTitle, praisePeriod, roleStory, type VerifyResult } from './paper'
import { PaperScreen } from './PaperScreen'

/** Khách mở từ vé của mình: email và mã vé đi theo `state` của router, không nằm trên URL (OPS-11). */
function handedOver(state: unknown): Credentials | null {
  const { email, code } = (state ?? {}) as Partial<Record<keyof Credentials, unknown>>
  return typeof email === 'string' && typeof code === 'string' ? { email, code } : null
}

/** PAGE-PUB: kiểm một tờ giấy bằng mã (quét QR trên giấy). Khách mở từ vé của mình thì thấy tờ giấy để tải. */
export function CertificatePage() {
  const { code } = useParams()
  // Giữ lại lần đầu: trang in xong sẽ xóa `state` để tải lại không in nữa.
  const [credentials] = useState(handedOver(useLocation().state))
  return (
    <div className="min-h-svh md:bg-soft">
      <Seo title="Kiểm tra giấy xác nhận" path="/certificates" robots="noindex, nofollow" />
      {credentials ? (
        <GuestPaper credentials={credentials} />
      ) : (
        <CardScreen>
          <Link to="/" className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
            <Icon name="arrow_back" className="text-[20px]" />
            Trang chủ
          </Link>
          {code ? <Verify key={code} code={code} /> : <Finder title="Kiểm tra giấy xác nhận của APC" text="Bạn nhập mã in cạnh ô QR trên giấy nhé." />}
        </CardScreen>
      )}
    </div>
  )
}

function GuestPaper({ credentials }: { credentials: Credentials }) {
  const options = useMemo(() => ({ method: 'POST' as const, body: credentials }), [credentials])
  const { data, loading, error, reload } = useApi<PaperData>('/public/event-registrations/certificate', options)
  const back = (
    <Link to="/lookup" state={credentials} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
      <Icon name="arrow_back" className="text-[20px]" />
      Vé của bạn
    </Link>
  )
  return (
    <main className="mx-auto max-w-[1000px] px-4 py-6">
      {!data && <div className="mb-2">{back}</div>}
      <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
        {data && (
          <>
            <PageTitle title={paperTitle(data)} />
            <PaperScreen paper={data} back={back} />
          </>
        )}
      </AsyncState>
    </main>
  )
}

function Verify({ code }: { code: string }) {
  const options = useMemo(() => ({ method: 'POST' as const, body: { code } }), [code])
  const { data, loading, error, reload } = useApi<VerifyResult>('/public/certificates/verify', options)
  if (error && (error.status === 404 || error.status === 422)) {
    return <Finder mascot initial={formatCode(code)} title="Tụi mình chưa tìm thấy giấy xác nhận" text="Bạn xem lại mã in cạnh ô QR rồi nhập thử lại nhé." onSame={reload} />
  }
  return (
    <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
      {data && (data.valid ? <Valid paper={data} /> : <Revoked code={data.code} revokedAt={data.revokedAt} />)}
    </AsyncState>
  )
}

const banner = 'flex items-center gap-3.5 rounded-[20px] px-5 py-[18px]'
const bannerTitle = 'font-display text-[27px] font-extrabold leading-[1.05]'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[15.5px] font-semibold text-muted">{label}</dt>
      <dd className="text-[18px] font-extrabold leading-[1.55] [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

function Valid({ paper }: { paper: Extract<VerifyResult, { valid: true }> }) {
  const { event, tenure, praise } = paper
  return (
    <>
      <div className={`${banner} bg-apc-blue text-paper`}>
        <Icon name="verified" className="text-[44px] text-apc-gold-soft" />
        <div>
          <h1 className={bannerTitle}>Giấy hợp lệ</h1>
          <p>APC cấp ngày {formatDate(paper.issuedAt)}</p>
        </div>
      </div>
      <dl className="mb-6 mt-5 grid gap-[11px]">
        <Row label={event ? 'Người tham gia' : 'Thành viên'}>{paper.recipientName}</Row>
        {event && (
          <>
            <Row label="Buổi">{event.eventTitle}</Row>
            <Row label="Ngày">
              {formatDate(event.startAt)}, {event.location}
            </Row>
            {/* Dự thôi thì đã nói ở dòng đầu; giải thưởng, thí sinh, ban tổ chức thì cần đối chiếu với giấy. */}
            {paper.roleLabel && paper.roleLabel !== 'Tham dự' && <Row label="Vai trò">{paper.roleLabel}</Row>}
          </>
        )}
        {praise && <Row label="Giấy khen">{praisePeriod(praise).replace(/^h/, 'H')}</Row>}
        {tenure && (
          <>
            <Row label="Tại CLB">
              Từ {monthYear(tenure.joinedAt)} tới {tenure.leftAt ? monthYear(tenure.leftAt) : 'ngày cấp'}
            </Row>
            <Row label="Vai trò">{roleStory(tenure.periods)}</Row>
          </>
        )}
        <Row label="Mã">{formatCode(paper.code)}</Row>
      </dl>
      <p className="text-[15.5px] text-muted">{event ? 'Trang này chỉ hiện tên, buổi và ngày, không hiện MSSV.' : 'Trang này không hiện MSSV.'}</p>
    </>
  )
}

function Revoked({ code, revokedAt }: { code: string; revokedAt: string }) {
  return (
    <>
      <div className={`${banner} bg-apc-red-pale text-apc-red-deep`}>
        <Icon name="block" className="text-[44px] text-apc-red" />
        <div>
          <h1 className={bannerTitle}>Đã thu hồi</h1>
          <p>Giấy xác nhận này không còn giá trị</p>
        </div>
      </div>
      <p className="mb-2.5 mt-[18px]">CLB đã thu hồi vào ngày {formatDate(revokedAt)}. Nếu bạn cần giấy đúng, bạn nhắn CLB để tụi mình cấp lại nhé.</p>
      <p className="text-muted">Mã {formatCode(code)}</p>
    </>
  )
}

type FinderProps = { title: string; text: string; mascot?: boolean; initial?: string; /** kiểm lại đúng mã đang xem */ onSame?: () => void }

function Finder({ title, text, mascot = false, initial = '', onSame }: FinderProps) {
  const navigate = useNavigate()
  const [code, setCode] = useState(initial)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const typed = code.replace(/[\s-]/g, '').toUpperCase()
    if (!typed) return
    if (typed === initial.replace(/\s/g, '')) onSame?.()
    else void navigate(`/certificates/${encodeURIComponent(typed)}`, { replace: true })
  }

  return (
    <>
      <div className="text-center" role={mascot ? 'alert' : undefined}>
        {mascot && <img src="/assets/mascot/song_tim.webp" alt="" className="mx-auto mb-4 h-[200px] w-auto" />}
        <h1 className="text-balance font-display text-[31px] font-extrabold leading-[1.1]">{title}</h1>
        <p className="mt-2">{text}</p>
      </div>
      <form onSubmit={handleSubmit} className="mt-6 grid gap-3.5">
        <label className="grid gap-1.5 font-extrabold">
          Mã trên giấy
          <input className={inputClass} value={code} onChange={(event) => setCode(event.target.value)} required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="7K2F 9MXD 3HQ8" />
        </label>
        <Button type="submit" className="w-full">
          {mascot ? 'Kiểm tra lại' : 'Kiểm tra'}
        </Button>
      </form>
    </>
  )
}
