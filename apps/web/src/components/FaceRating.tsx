import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useToast } from '../hooks/useToast'
import { api, ApiError } from '../lib/api'
import { FACES } from './faces'
import { Icon } from './Icon'

/** Năm mặt cảm nhận sau một sự kiện của thành viên, đặt trên nền vàng nhạt: chạm một mặt là ghi. */
export function FaceRating({ eventId, title, onAnswered }: { eventId: string; title: string; onAnswered: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function answer(rating: number) {
    setPending(true)
    setError('')
    try {
      const { responseId } = await api<{ responseId: string }>(`/portal/events/${eventId}/survey`, { body: { rating } })
      toast('Tụi mình ghi lại rồi, cảm ơn bạn nhé', { label: 'Góp ý thêm', onClick: () => void navigate('/survey', { state: { responseId, title, rating } }) })
      onAnswered()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <>
      <div role="group" aria-label="Mức cảm nhận" className="mt-2.5 grid grid-cols-5 gap-1.5">
        {FACES.map((face) => (
          <button
            key={face.rating}
            type="button"
            disabled={pending}
            onClick={() => answer(face.rating)}
            className="grid min-h-[76px] content-center justify-items-center gap-1 rounded-[14px] bg-paper px-0.5 text-[14.5px] font-extrabold leading-tight hover:bg-soft disabled:opacity-60"
          >
            <Icon name={face.icon} className="text-[30px]" />
            {face.label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 font-bold text-apc-red-deep">
          {error}
        </p>
      )}
    </>
  )
}
