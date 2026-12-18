import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Eyebrow } from '../../../components/Eyebrow'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { api } from '../../../lib/api'

type Card = {
  fullName: string
  studentId: string | null
  department: string | null
  cohort: string | null
  avatarUrl: string | null
  shareUrl: string
  qrSvg: string
}

const MARK_PIECES = ['/assets/home/mark/mark-red.png', '/assets/home/mark/mark-gold.png', '/assets/home/mark/mark-blue.png']

// Cỡ chữ tính theo bề rộng thẻ (cqw) để thẻ co giãn nguyên tỉ lệ ở mọi màn hình.
const FRAME = { containerType: 'inline-size' } as const
const cq = (size: number) => ({ fontSize: `${size}cqw` })

/** Mặt trước: poster đứng 2:3, nền xanh APC. */
function CardFront({ card }: { card: Card }) {
  const initial = card.fullName.trim().charAt(0).toUpperCase() || '?'
  return (
    <div style={FRAME} className="mx-auto w-full max-w-[360px]" aria-label="Mặt trước thẻ thành viên" role="img">
      <div className="relative flex aspect-[2/3] flex-col overflow-hidden rounded-2xl bg-apc-blue text-paper">
        <span
          aria-hidden
          style={{ ...cq(40), writingMode: 'vertical-rl' }}
          className="absolute -left-[3cqw] top-0 select-none font-display font-extrabold leading-none text-paper/10"
        >
          UMT
        </span>
        <span
          aria-hidden
          style={{ ...cq(40), writingMode: 'vertical-rl' }}
          className="absolute -right-[3cqw] bottom-0 rotate-180 select-none font-display font-extrabold leading-none text-paper/10"
        >
          APC
        </span>

        <div aria-hidden className="mark-stack relative mx-auto mt-[7cqw] w-[14cqw]">
          {MARK_PIECES.map((src) => (
            <img key={src} alt="" src={src} />
          ))}
        </div>

        <div className="relative mx-auto mt-[6cqw] flex h-[50cqw] w-[50cqw] items-center justify-center overflow-hidden rounded-full bg-paper">
          {card.avatarUrl ? (
            <img alt="" src={card.avatarUrl} className="h-full w-full object-cover" />
          ) : (
            <span style={cq(22)} className="font-display font-extrabold text-apc-blue">
              {initial}
            </span>
          )}
        </div>

        <div className="relative mx-auto mt-[6cqw] w-[78cqw] rounded-xl bg-paper px-[3cqw] py-[2.5cqw] text-center text-ink">
          <p style={cq(7)} className="font-display font-extrabold leading-tight">
            {card.fullName}
          </p>
        </div>
        <p style={cq(4.6)} className="relative mt-[3cqw] text-center font-bold">
          {card.department ?? 'CLB APC'}
        </p>

        <div className="relative mt-auto bg-ink px-[6cqw] py-[4cqw] text-center">
          <p style={cq(4.2)} className="font-code font-bold">
            {[card.studentId, card.cohort].filter(Boolean).join(' · ') || 'Thành viên APC'}
          </p>
        </div>
      </div>
    </div>
  )
}

/** Mặt sau: QR dẫn tới hồ sơ công khai. */
function CardBack({ card, onRotate }: { card: Card; onRotate: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(card.shareUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="mx-auto flex w-full max-w-[360px] flex-col items-center gap-5 rounded-2xl bg-soft px-6 py-8 text-center">
      <img
        alt="Mã QR tới hồ sơ công khai của bạn"
        className="aspect-square w-full max-w-[240px] rounded-xl bg-paper p-3"
        src={`data:image/svg+xml;utf8,${encodeURIComponent(card.qrSvg)}`}
      />
      <p className="font-display text-[22px] font-extrabold leading-tight">Quét để xem hồ sơ của mình</p>
      <p className="w-full break-all rounded-lg bg-paper px-3 py-2 font-code text-[14px]">{card.shareUrl}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button variant="outline" onClick={() => void copy()}>
          {copied ? 'Đã sao chép' : 'Sao chép'}
        </Button>
        <Button variant="outline" onClick={onRotate}>
          Đổi mã chia sẻ
        </Button>
      </div>
    </div>
  )
}

/** Thẻ thành viên của chính mình: mặt trước, mặt sau (QR), đổi mã chia sẻ. */
export function PortalCardPage() {
  const loaded = useApi<Card>('/portal/me/card')
  const [rotated, setRotated] = useState<Card | null>(null)
  const [confirming, setConfirming] = useState(false)
  const card = rotated ?? loaded.data

  return (
    <main className="px-4 py-8 md:px-8">
      <Seo title="Thẻ thành viên — APC Portal" robots="noindex, nofollow" path="/portal/card" />
      <h1 className="sr-only">Thẻ thành viên</h1>
      <AsyncState loading={loaded.loading} error={loaded.error} empty={false} onRetry={loaded.reload}>
        {card && (
          <>
            <Eyebrow className="text-apc-blue">thẻ của bạn</Eyebrow>
            <p className="mt-2 max-w-[60ch] text-muted">
              Hồ sơ công khai chỉ hiện phần bạn đã bật ở{' '}
              <Link className="font-bold text-apc-blue underline" to="/portal/privacy">
                Quyền riêng tư
              </Link>
              . Chưa bật gì thì người quét sẽ không thấy gì cả.
            </p>
            <div className="mt-8 grid items-start gap-8 md:grid-cols-2">
              <CardFront card={card} />
              <CardBack card={card} onRotate={() => setConfirming(true)} />
            </div>
          </>
        )}
      </AsyncState>
      <ConfirmDialog
        open={confirming}
        title="Đổi mã chia sẻ?"
        description="Link và mã QR cũ sẽ không mở được hồ sơ của bạn nữa. Thẻ đã in hay đã gửi cho ai cần cập nhật lại."
        confirmLabel="Đổi mã"
        reason="none"
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          setRotated(await api<Card>('/portal/me/card/rotate', { method: 'POST' }))
          setConfirming(false)
        }}
      />
    </main>
  )
}
