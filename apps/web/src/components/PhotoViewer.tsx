import { useEffect, useRef, useState } from 'react'

import { Icon } from './Icon'

type Props = { photos: string[]; start: number; alt: string; onClose: () => void }

const BUTTON = 'grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft text-ink hover:bg-apc-blue-pale'

/** Xem ảnh to, khung ôm vừa ảnh. Nhiều ảnh thì chuyển bằng nút hoặc phím mũi tên; Esc hay bấm ra ngoài để đóng. */
export function PhotoViewer({ photos, start, alt, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(start)
  const many = photos.length > 1
  const go = (step: number) => setIndex((current) => (current + step + photos.length) % photos.length)

  useEffect(() => ref.current?.showModal(), [])

  return (
    <dialog
      ref={ref}
      aria-label="Ảnh minh chứng"
      className="m-auto h-fit max-h-[92dvh] w-fit max-w-[92vw] overflow-hidden rounded-xl bg-paper p-0 text-ink backdrop:bg-ink/70"
      onClose={onClose}
      onClick={(event) => event.target === ref.current && ref.current.close()}
      onKeyDown={(event) => {
        if (many && event.key === 'ArrowLeft') go(-1)
        if (many && event.key === 'ArrowRight') go(1)
      }}
    >
      <div className="flex items-center gap-2 p-1.5">
        {many && (
          <>
            <button type="button" aria-label="Ảnh trước" className={BUTTON} onClick={() => go(-1)}>
              <Icon name="chevron_left" />
            </button>
            <p aria-live="polite" className="min-w-10 text-center font-extrabold">
              {index + 1}/{photos.length}
            </p>
            <button type="button" aria-label="Ảnh sau" className={BUTTON} onClick={() => go(1)}>
              <Icon name="chevron_right" />
            </button>
          </>
        )}
        <button type="button" aria-label="Đóng" className={`${BUTTON} ml-auto`} onClick={() => ref.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      <img src={photos[index]} alt={alt} className="mx-auto block h-auto max-h-[calc(85dvh-56px)] w-auto max-w-[92vw]" />
    </dialog>
  )
}
