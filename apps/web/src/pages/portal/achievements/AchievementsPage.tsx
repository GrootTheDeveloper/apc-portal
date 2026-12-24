import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { PortalBack } from '../../../components/PortalBack'
import { StickyAction } from '../../../components/StickyAction'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import { monthYear } from '../../../lib/format'
import { AchievementDialog } from './AchievementDialog'
import { MAX_PINS, type Picks, pinFirst, pinnedItems, setShown, type Showcase, type ShowcaseItem, togglePin } from './showcase'

const PIN_TONES = ['bg-apc-red text-paper', 'bg-apc-blue text-paper', 'bg-apc-gold text-ink']
const CLUB_SOURCE = { AWARD: 'CLB ghi từ kết quả cuộc thi', PROJECT: 'CLB ghi từ dự án', EVENT: 'CLB ghi từ sự kiện' }
const FILL = "[font-variation-settings:'FILL'_1]"
const TEXT_BUTTON = 'inline-flex min-h-11 items-center px-2 font-extrabold underline'

/** Thành tích của tôi: thêm giải, chọn mục ghim và mục hiện trên trang công khai. */
export function AchievementsPage() {
  const showcase = useApi<Showcase>('/portal/me/showcase')
  /** null: đóng; 'new': thêm mới; còn lại là mục đang sửa */
  const [editing, setEditing] = useState<ShowcaseItem | 'new' | null>(null)
  const data = showcase.data
  const add = () => setEditing('new')

  return (
    <main>
      <PortalBack to="/portal/profile">Hồ sơ của tôi</PortalBack>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="portal-title !mb-0">Thành tích của tôi</h1>
        {data && (
          <div className="flex gap-3">
            {data.shareCode && (
              <Link to={`/people/${data.shareCode}`} className={buttonClass('outline', 'max-sm:!px-0 max-sm:!shadow-none max-sm:!text-apc-blue')}>
                <Icon name="public" className="text-[20px]" />
                Xem trang
              </Link>
            )}
            <StickyAction>
              <Button type="button" onClick={add}>
                <Icon name="add" className="text-[21px]" />
                Thêm thành tích
              </Button>
            </StickyAction>
          </div>
        )}
      </div>
      <AsyncState loading={showcase.loading} error={showcase.error} empty={false} onRetry={showcase.reload}>
        {data && <Lists data={data} refreshing={showcase.refreshing} reload={showcase.reload} onAdd={add} onEdit={setEditing} />}
      </AsyncState>
      {data && editing && <AchievementDialog item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={showcase.reload} />}
    </main>
  )
}

type ListsProps = { data: Showcase; refreshing: boolean; reload: () => void; onAdd: () => void; onEdit: (item: ShowcaseItem) => void }

function Lists({ data, refreshing, reload, onAdd, onEdit }: ListsProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<ShowcaseItem | null>(null)
  const busy = saving || refreshing
  const pins = pinnedItems(data)
  const picks: Picks = { pins: pins.map((item) => item.key), hidden: data.hidden }
  const awards = data.items.filter((item) => item.kind === 'AWARD')
  const approved = data.items.filter((item) => item.status === 'APPROVED')

  async function save(next: Picks) {
    if (busy) return
    setSaving(true)
    setError('')
    try {
      await api('/portal/me/showcase', { method: 'PUT', body: next })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
    }
    reload()
    setSaving(false)
  }

  const row = (item: ShowcaseItem) => {
    const shown = !data.hidden.includes(item.key)
    const pinned = picks.pins.includes(item.key)
    const done = item.status === 'APPROVED'
    return (
      <li key={item.key} className="flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-xl bg-soft px-4 py-3">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere] max-lg:basis-full">
          <b className="block text-[18px] font-extrabold leading-snug">{item.title}</b>
          <p className="text-[15px] text-muted">
            {[monthYear(item.year, item.month), item.detail].filter(Boolean).join(', ')}. {item.source === 'SELF' ? 'Bạn tự thêm' : CLUB_SOURCE[item.kind]}
          </p>
          {item.proofs.length > 0 && (
            <p className="flex items-center gap-1 text-[15px] text-muted">
              <Icon name="image" className="text-[18px]" />
              Có {item.proofs.length} ảnh minh chứng
            </p>
          )}
          {item.kind === 'AWARD' && <Status status={item.status} />}
          {item.status === 'RETURNED' && item.reviewNote && <p className="mt-1 text-[15px] font-bold">Lời nhắn: {item.reviewNote}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-5 max-lg:w-full">
          {item.status !== 'RETURNED' && (
            <span className="text-[15px] lg:w-[264px]">
              <Switch
                label={!done ? (shown ? 'Hiện sau khi xác nhận' : 'Đang ẩn khỏi trang công khai') : shown ? 'Hiện trên trang công khai' : 'Đang ẩn khỏi trang công khai'}
                checked={shown}
                disabled={busy}
                onChange={(value) => save(setShown(picks, item.key, value))}
              />
            </span>
          )}
          <span className="flex gap-1 lg:w-[190px] lg:justify-end">
            {done && item.id && (
              <button type="button" className={`${TEXT_BUTTON} text-apc-blue`} aria-label={`Sửa ${item.title}`} onClick={() => onEdit(item)}>
                Sửa
              </button>
            )}
            {done ? (
              <button
                type="button"
                aria-pressed={pinned}
                aria-label={`${pinned ? 'Đang ghim' : 'Ghim'} ${item.title}`}
                aria-disabled={busy}
                disabled={!pinned && (!shown || picks.pins.length >= MAX_PINS)}
                onClick={() => save(togglePin(picks, item.key))}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-extrabold disabled:opacity-60 ${pinned ? 'bg-ink text-paper' : 'bg-paper text-ink disabled:text-muted'}`}
              >
                <Icon name="keep" className={`text-[19px] ${pinned ? FILL : ''}`} />
                {pinned ? 'Đang ghim' : 'Ghim'}
              </button>
            ) : (
              item.id && (
                <>
                  <button type="button" className={`${TEXT_BUTTON} text-apc-blue`} onClick={() => onEdit(item)}>
                    {item.status === 'RETURNED' ? 'Sửa và gửi lại' : 'Sửa'}
                  </button>
                  <button type="button" className={`${TEXT_BUTTON} text-apc-red-deep`} onClick={() => setRemoving(item)}>
                    Xóa
                  </button>
                </>
              )
            )}
          </span>
        </div>
      </li>
    )
  }

  const block = (title: string, note: string, items: ShowcaseItem[]) =>
    items.length > 0 && (
      <Section title={title} note={note}>
        <ul className="grid gap-2">{items.map(row)}</ul>
      </Section>
    )

  return (
    <>
      {!data.publicProfile && (
        <p className="admin-note admin-note-gold mt-3">
          Trang của bạn chưa hiện ra ngoài, nên người khác chưa thấy các mục dưới đây. Bạn bật ở{' '}
          <Link to="/portal/privacy" className="underline">
            Quyền riêng tư
          </Link>{' '}
          nhé.
        </p>
      )}
      {error && (
        <p role="alert" className="admin-note admin-note-red mt-3">
          {error}
        </p>
      )}
      {data.items.length === 0 && (
        <div className="mt-6 rounded-[20px] bg-soft px-5 py-10 text-center">
          <h2 className="font-display text-[23px] font-bold">Bạn chưa có mục nào</h2>
          <p className="mb-4 mt-1 text-muted">Giải của CLB, dự án và sự kiện bạn tổ chức sẽ tự hiện ở đây. Giải bên ngoài thì bạn thêm giúp tụi mình nhé.</p>
          <Button type="button" variant="outline" onClick={onAdd}>
            Thêm giải đầu tiên
          </Button>
        </div>
      )}
      {approved.length > 0 && (
        <Section
          title="Ghim lên đầu trang"
          note={`${
            pins.length >= MAX_PINS
              ? `Bạn đã ghim đủ ${MAX_PINS} mục. Muốn đổi thì bỏ một mục trước.`
              : pins.length === 0
                ? `Bạn chọn tối đa ${MAX_PINS} mục để người xem thấy trước.`
                : `Bạn còn ghim thêm được ${MAX_PINS - pins.length} mục.`
          } Giải đứng đầu sẽ hiện to nhất.`}
        >
          <ul className="grid gap-3 lg:grid-cols-3">
            {pins.map((item, index) => (
              <li key={item.key} className={`flex flex-col rounded-[20px] p-5 max-sm:rounded-2xl max-sm:p-4 ${PIN_TONES[index % PIN_TONES.length]}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <b className="font-display text-[46px] font-extrabold leading-none max-sm:text-[34px]">{item.year}</b>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => save(togglePin(picks, item.key))}
                    aria-label={`Bỏ ghim ${item.title}`}
                    className="-mr-1 -mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-paper px-3.5 text-[15px] font-extrabold text-ink"
                  >
                    <Icon name="keep_off" className="text-[19px]" />
                    Bỏ ghim
                  </button>
                </div>
                <h3 className="mt-3 font-display text-[23px] font-bold leading-[1.15] [overflow-wrap:anywhere] max-sm:text-[21px]">{item.title}</h3>
                <p className="mt-1 text-[15.5px] font-bold">{[item.month && `Tháng ${item.month}`, item.detail].filter(Boolean).join(', ')}</p>
                {index > 0 && (
                  <button type="button" disabled={busy} onClick={() => save(pinFirst(picks, item.key))} aria-label={`Đưa lên đầu ${item.title}`} className="mt-auto inline-flex min-h-11 w-fit items-center gap-1 pt-2 text-[15px] font-extrabold underline">
                    <Icon name="arrow_upward" className="text-[19px]" />
                    Đưa lên đầu
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {block(
        'Ban Chủ nhiệm trả lại',
        'Bạn sửa theo lời nhắn rồi gửi lại nhé.',
        awards.filter((item) => item.status === 'RETURNED'),
      )}
      {block(
        'Đang chờ Ban Chủ nhiệm xác nhận',
        'Chưa hiện trên trang công khai.',
        awards.filter((item) => item.status === 'PENDING'),
      )}
      {block(
        'Đã xác nhận',
        'Công tắc quyết định mục nào người ngoài nhìn thấy.',
        awards.filter((item) => item.status === 'APPROVED'),
      )}
      {block(
        'Dự án',
        'Các dự án bạn tham gia.',
        data.items.filter((item) => item.kind === 'PROJECT'),
      )}
      {block(
        'Sự kiện đã tổ chức',
        'Các buổi bạn góp tay tổ chức.',
        data.items.filter((item) => item.kind === 'EVENT'),
      )}
      <ConfirmDialog
        open={!!removing}
        title="Xóa thành tích này?"
        description={`“${removing?.title}” sẽ không còn trong danh sách của bạn.`}
        confirmLabel="Xóa"
        danger
        reason="none"
        onConfirm={async () => {
          await api(`/portal/me/achievements/${removing?.id}`, { method: 'DELETE' })
          reload()
        }}
        onClose={() => setRemoving(null)}
      />
    </>
  )
}

const Section = ({ title, note, children }: { title: string; note: string; children: ReactNode }) => (
  <section className="mt-7">
    <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3">
      <h2 className="font-display text-[23px] font-bold leading-tight">{title}</h2>
      <p className="text-muted">{note}</p>
    </div>
    {children}
  </section>
)

function Status({ status }: { status: ShowcaseItem['status'] }) {
  if (status === 'APPROVED')
    return (
      <p className="mt-1 flex items-center gap-1 text-[15px] font-extrabold text-apc-blue">
        <Icon name="verified" className={`text-[19px] ${FILL}`} />
        Ban Chủ nhiệm đã xác nhận
      </p>
    )
  const returned = status === 'RETURNED'
  return (
    <p className={`mt-1 flex w-fit items-center gap-1 rounded-[7px] px-2 py-0.5 text-[15px] font-extrabold ${returned ? 'bg-apc-red-pale text-apc-red-deep' : 'bg-apc-gold-pale text-[#6b4700]'}`}>
      <Icon name={returned ? 'undo' : 'hourglass_top'} className="text-[18px]" />
      {returned ? 'Đã trả lại' : 'Đang chờ xác nhận'}
    </p>
  )
}
