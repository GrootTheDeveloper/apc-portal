import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { api, ApiError } from '../../../../lib/api'
import type { Prize, Standing } from './types'

type WinnersDialogProps = { eventId: string; prize: Prize; standings: Standing[]; onClose: () => void; onEdit: () => void; onDone: () => void }

/** Chọn người đạt một giải, xếp theo hạng. Bạn đã có giải khác thì không hiện ở đây. */
export function WinnersDialog({ eventId, prize, standings, onClose, onEdit, onDone }: WinnersDialogProps) {
  const candidates = standings.filter((row) => !row.notForPrize && (!row.prizeId || row.prizeId === prize.id))
  const [picked, setPicked] = useState<string[]>(() => candidates.filter(({ prizeId }) => prizeId).map(({ id }) => id))
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')
  const full = picked.length >= prize.quantity

  function toggle(id: string) {
    setProblem('')
    // Giải một người: bấm người khác là đổi luôn, khỏi bỏ chọn trước.
    setPicked(picked.includes(id) ? picked.filter((item) => item !== id) : prize.quantity === 1 ? [id] : [...picked, id])
  }

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    setPending(true)
    setProblem('')
    try {
      await api(`/admin/events/${eventId}/prizes/${prize.id}/winners`, { method: 'PUT', body: { registrationIds: picked } })
      onDone()
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được, bạn thử lại nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal small title={`Chọn người đạt giải ${prize.name}`} onClose={onClose}>
      <form noValidate onSubmit={submit}>
        <div className="px-1 pb-4 sm:px-2">
          <p className="mb-2.5 text-muted">Bạn chọn {prize.quantity} người đạt giải. Khách không xét giải nên sẽ không hiện ở đây.</p>
          {problem && (
            <p role="alert" className="admin-note admin-note-red">
              {problem}
            </p>
          )}
          {candidates.length === 0 ? (
            <p className="rounded-xl bg-soft px-3.5 py-3 font-bold">Bạn nào có điểm cũng đã có giải rồi.</p>
          ) : (
            <ul className="grid max-h-[46vh] max-sm:max-h-[calc(100dvh-300px)] gap-[7px] overflow-y-auto">
              {candidates.map((row) => {
                const checked = picked.includes(row.id)
                const blocked = !checked && full && prize.quantity > 1
                return (
                  <li key={row.id}>
                    <label className={`flex min-h-[54px] items-center gap-3 rounded-xl px-3.5 py-1 leading-[1.35] ${checked ? 'bg-apc-blue text-paper' : 'bg-soft'} ${blocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                      <input type="checkbox" checked={checked} disabled={blocked || pending} onChange={() => toggle(row.id)} className="h-5 w-5 shrink-0 accent-apc-gold" />
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        <b className="block">{row.fullName}</b>
                        <span className={`text-[14.5px] ${checked ? '' : 'text-muted'}`}>
                          Hạng {row.rank}, {row.points} điểm
                        </span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="mt-2 flex items-center justify-between gap-3">
            <p role="status" className="font-extrabold">
              Đã chọn {picked.length} trên {prize.quantity}
            </p>
            <Button type="button" variant="text" disabled={pending} onClick={onEdit}>
              Sửa giải này
            </Button>
          </div>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : 'Lưu giải'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

/** Thêm giải mới, hoặc sửa tên, số lượng, bỏ một giải chưa có người đạt. */
export function PrizeDialog({ eventId, prize, onClose, onDone }: { eventId: string; prize: Prize | null; onClose: () => void; onDone: (message: string) => void }) {
  const errors = useFormErrors()
  const [name, setName] = useState(prize?.name ?? '')
  const [quantity, setQuantity] = useState(String(prize?.quantity ?? 1))
  const [pending, setPending] = useState(false)

  async function send(body: Record<string, unknown>, message: string) {
    if (pending) return
    errors.reset()
    setPending(true)
    try {
      await api(`/admin/events/${eventId}/prizes${prize ? `/${prize.id}` : ''}`, { method: prize ? 'PATCH' : 'POST', body })
      onDone(message)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được, bạn thử lại nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal small title={prize ? `Sửa giải ${prize.name}` : 'Thêm giải'} onClose={onClose}>
      <form
        {...errors.form}
        noValidate
        onSubmit={(submitted) => {
          submitted.preventDefault()
          void send({ name, quantity: quantity.trim() === '' ? null : Number(quantity) }, prize ? 'Đã lưu giải' : 'Đã thêm giải')
        }}
      >
        <div className="grid gap-4 px-1 pb-4 sm:px-2">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red !mb-0">
              {errors.message}
            </p>
          )}
          <label className={labelClass}>
            Tên giải
            <input name="name" maxLength={40} autoComplete="off" placeholder="Ví dụ: Tiềm năng" className={inputClass} aria-invalid={!!errors.fields.name} value={name} onChange={(event) => setName(event.target.value)} />
            <FieldError messages={errors.fields.name} />
          </label>
          <label className={labelClass}>
            Số giải
            <input name="quantity" type="number" inputMode="numeric" min={1} max={50} className={inputClass} aria-invalid={!!errors.fields.quantity} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
            <FieldError messages={errors.fields.quantity} />
          </label>
          {prize && (
            <Button type="button" variant="danger" className="justify-self-start" disabled={pending} onClick={() => void send({ archived: true }, `Đã bỏ giải ${prize.name}`)}>
              Bỏ giải này
            </Button>
          )}
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : prize ? 'Lưu' : 'Thêm giải'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
