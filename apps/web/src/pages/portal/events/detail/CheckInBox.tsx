import { type FormEvent, useId, useState } from 'react'

import { Button } from '../../../../components/Button'
import { CodeInput } from '../../../../components/CodeInput'
import { Icon } from '../../../../components/Icon'
import { api, ApiError } from '../../../../lib/api'

type CheckInBoxProps = { eventId: string; live: boolean; /** mã do người đứng lớp đọc, khối nền sáng đứng dưới khối họp */ online: boolean; onDone: () => void }

/** Nhập mã 6 số để tự xác nhận có mặt. */
export function CheckInBox({ eventId, live, online, onDone }: CheckInBoxProps) {
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const errorId = useId()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (code.length < 6) return setError('Bạn nhập đủ 6 số giúp tụi mình nhé.')
    setPending(true)
    setError('')
    try {
      await api('/portal/check-in', { body: { code, eventId } })
      onDone()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa ghi được. Bạn thử lại giúp nhé.')
      setPending(false)
      // Buổi vừa chốt hay vừa hoãn: lấy tình trạng mới để trang đổi theo.
      if (caught instanceof ApiError && caught.status === 409) onDone()
    }
  }

  return (
    <form onSubmit={submit} noValidate className={`rounded-[18px] px-3.5 pb-3 pt-3.5 lg:px-5 lg:pb-[18px] lg:pt-[18px] ${online ? 'bg-soft' : 'bg-ink text-paper'}`}>
      {online ? (
        <p className="text-muted">
          <b className="text-ink">Điểm danh</b> nhập 6 số người đứng lớp đọc
        </p>
      ) : (
        <>
          <p className="inline-flex items-center gap-2 rounded-full bg-paper py-[3px] pl-[9px] pr-3 font-extrabold text-apc-red-deep">
            <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-apc-red" />
            {live ? 'Đang diễn ra' : 'Đã mở điểm danh'}
          </p>
          <p className="mt-2 text-apc-blue-pale">Bạn nhập 6 số đang hiện trên màn chiếu để xác nhận có mặt.</p>
        </>
      )}
      <div className="my-2.5">
        <CodeInput
          label="Mã điểm danh 6 số"
          split
          autoComplete="off"
          value={code}
          invalid={!!error}
          describedBy={error ? errorId : undefined}
          onChange={(value) => {
            setCode(value)
            setError('')
          }}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className={`mb-2.5 font-bold ${online ? 'text-apc-red-deep' : 'text-apc-gold-soft'}`}>
          {error}
        </p>
      )}
      <Button variant="blue" disabled={pending} className="w-full">
        <Icon name="how_to_reg" className="text-[20px]" />
        {pending ? 'Đang ghi…' : 'Mình có mặt'}
      </Button>
      {!online && <p className="mt-2 text-[14.5px] text-apc-blue-pale">Bạn mở camera điện thoại quét mã trên màn chiếu cũng được nhé.</p>}
    </form>
  )
}
