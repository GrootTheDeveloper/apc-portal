import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { centerCrop, type Crop, cutImage, maxZoom, moveCrop, type Point, type Size, zoomCrop, zoomOf } from '../lib/crop'
import { AdminModal, ModalCloseButton } from './AdminModal'
import { Button } from './Button'
import { Icon } from './Icon'

/** Tỉ lệ ảnh khi dán link, cũng vừa với các thẻ trên web. */
const LINK_RATIO = 1200 / 630

type Caption = { title: string; note?: string | undefined }

export type CropOptions = {
  /** rộng trên cao; để trống thì lấy tỉ lệ của ảnh khi dán link */
  ratio?: number
  /** khung xem trước thứ nhất; không có `title` thì chỉ hiện ảnh */
  card: { label: string } & Partial<Caption>
  /** khung xem trước khi dán link; ảnh không dùng để chia sẻ link thì để trống, khung thứ hai là trên điện thoại */
  link?: Caption
  /** tỉ lệ khi xem trên điện thoại, dùng khi không có `link` */
  phoneRatio?: number
}

type CropDialogProps = {
  file: File
  /** đường dẫn tạm của `file` */
  src: string
  options: CropOptions
  /** đang tải ảnh đã cắt lên */
  pending: boolean
  /** ảnh vừa chọn không dùng được, hoặc tải lên bị lỗi */
  error: string
  onPickAnother: () => void
  onUse: (file: File) => void
  onClose: () => void
}

/** Chỉnh khung ảnh trước khi tải lên. `FileUpload` tự mở hộp này khi có `crop`. */
export function CropDialog(props: CropDialogProps) {
  // Ô chọn ảnh thường nằm trong form của trang, mà form không lồng nhau được.
  return createPortal(
    <AdminModal narrow title="Chỉnh khung ảnh bìa" onClose={() => !props.pending && props.onClose()}>
      <CropForm key={props.src} {...props} />
    </AdminModal>,
    document.querySelector('.admin-area') ?? document.body,
  )
}

function CropForm({ file, src, options, pending, error, onPickAnother, onUse }: CropDialogProps) {
  const ratio = options.ratio ?? LINK_RATIO
  const hintId = useId()
  const image = useRef<HTMLImageElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  /** các ngón tay, hoặc chuột, đang giữ trên ảnh */
  const pointers = useRef(new Map<number, Point>())
  const [size, setSize] = useState<Size | null>(null)
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, width: 1, height: 1 })
  const [failed, setFailed] = useState('')
  const [cutting, setCutting] = useState(false)

  const top = size ? maxZoom(size, ratio) : 1
  const zoom = size ? zoomOf(size, crop) : 1
  const percent = top > 1 ? ((zoom - 1) / (top - 1)) * 100 : 0
  const busy = pending || cutting
  const message = failed || error

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (busy || event.button !== 0 || pointers.current.size >= 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const before = pointers.current.get(event.pointerId)
    if (busy || !before || !size || !frame.current) return
    const now = { x: event.clientX, y: event.clientY }
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1]
    pointers.current.set(event.pointerId, now)
    const box = frame.current.getBoundingClientRect()
    const fingers = other ? 2 : 1
    const spread = other && Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y))
    const at = other && { x: ((now.x + other.x) / 2 - box.left) / box.width, y: ((now.y + other.y) / 2 - box.top) / box.height }
    setCrop((current) => {
      const scale = current.width / box.width / fingers
      const moved = moveCrop(size, current, (before.x - now.x) * scale, (before.y - now.y) * scale)
      return spread ? zoomCrop(size, moved, zoomOf(size, moved) * spread, at) : moved
    })
  }

  const release = (event: PointerEvent) => pointers.current.delete(event.pointerId)

  // Mũi tên đẩy ảnh đi cùng chiều với kéo chuột.
  function onKeyDown(event: KeyboardEvent) {
    if (busy || !size || event.ctrlKey || event.metaKey || event.altKey) return
    const step = crop.width * (event.shiftKey ? 0.1 : 0.02)
    const keys: Record<string, () => Crop> = {
      ArrowLeft: () => moveCrop(size, crop, step, 0),
      ArrowRight: () => moveCrop(size, crop, -step, 0),
      ArrowUp: () => moveCrop(size, crop, 0, step),
      ArrowDown: () => moveCrop(size, crop, 0, -step),
      '+': () => zoomCrop(size, crop, zoom * 1.1),
      '=': () => zoomCrop(size, crop, zoom * 1.1),
      '-': () => zoomCrop(size, crop, zoom / 1.1),
    }
    const change = keys[event.key]
    if (!change) return
    event.preventDefault()
    setCrop(change())
  }

  async function use() {
    if (busy || !size || !image.current) return
    setFailed('')
    setCutting(true)
    try {
      onUse(await cutImage(image.current, crop, file))
    } catch {
      setFailed('Tụi mình chưa cắt được ảnh này. Bạn thử lại, hoặc chọn ảnh khác giúp nhé.')
    } finally {
      setCutting(false)
    }
  }

  const view = (viewRatio: number, className: string) =>
    size && (
      <div className={`relative shrink-0 overflow-hidden bg-soft ${className}`} style={{ aspectRatio: viewRatio }}>
        <CropImage src={src} size={size} crop={centerCrop(crop, viewRatio)} />
      </div>
    )

  return (
    <form
      noValidate
      // Sự kiện React đi xuyên portal: đừng để form và hộp thoại bên ngoài tưởng là của mình.
      onInput={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void use()
      }}
    >
      <div className="grid items-start gap-x-6 gap-y-5 px-1 pb-4 pt-1 sm:grid-cols-[minmax(0,1fr)_256px] sm:px-2">
        <div className="min-w-0">
          <div
            role="application"
            aria-label="Vị trí ảnh trong khung"
            aria-describedby={hintId}
            tabIndex={size ? 0 : -1}
            className={`peer relative aspect-[470/263] touch-none select-none overflow-hidden rounded-xl bg-ink ${size ? 'cursor-grab active:cursor-grabbing' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={release}
            onPointerCancel={release}
            onKeyDown={onKeyDown}
          >
            <div ref={frame} className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${ratio > 2 ? 'w-[92%]' : 'h-[78.3%]'}`} style={{ aspectRatio: ratio }}>
              <CropImage
                ref={image}
                src={src}
                size={size}
                crop={crop}
                onLoad={({ naturalWidth: width, naturalHeight: height }) => {
                  setSize({ width, height })
                  setCrop(centerCrop({ width, height }, ratio))
                }}
                onError={() => setFailed('Tụi mình chưa mở được ảnh này. Bạn chọn ảnh khác giúp nhé.')}
              />
              {size && (
                <span aria-hidden className="absolute inset-0 grid grid-cols-3 rounded border-[3px] border-paper shadow-[0_0_0_900px_rgb(8_31_61/0.55)]">
                  <i />
                  <i className="border-x border-paper/60" />
                </span>
              )}
            </div>
            {!size && !failed && <p className="absolute inset-0 grid place-items-center font-bold text-paper">Đang mở ảnh</p>}
          </div>

          {size && (
            <div className="mt-1 flex items-center gap-3 text-muted">
              <Icon name="photo_size_select_small" className="text-[21px]" />
              <input
                type="range"
                aria-label="Phóng ảnh"
                aria-valuetext={`${Math.round(zoom * 100)}%`}
                min={0}
                max={100}
                value={percent}
                disabled={busy || top === 1}
                className="crop-range min-w-0 flex-1"
                style={{ '--fill': `${percent}%` } as CSSProperties}
                onChange={(event) => setCrop(zoomCrop(size, crop, 1 + (Number(event.target.value) / 100) * (top - 1)))}
              />
              <Icon name="photo_size_select_large" className="text-[25px]" />
            </div>
          )}
          <p className="text-[14.5px] text-muted">Bạn kéo ảnh để chỉnh vị trí, chụm hai ngón tay để phóng to.</p>
          <p id={hintId} className="hidden text-[14.5px] text-muted peer-focus-visible:block">
            Trên bàn phím, bạn dùng phím mũi tên để chỉnh vị trí, phím cộng và trừ để phóng to, thu nhỏ.
          </p>
          {size && top === 1 && (
            <p role="status" className="mt-2.5 flex items-center gap-2.5 rounded-xl bg-apc-gold-pale px-3.5 py-2.5 text-[#6B4700]">
              <Icon name="info" className="text-[22px]" />
              <span>
                Ảnh này hơi nhỏ ({size.width} x {size.height}) nên tụi mình giữ nguyên cỡ, không phóng thêm để ảnh khỏi vỡ. Bạn chọn ảnh lớn hơn thì sẽ nét hơn.
              </span>
            </p>
          )}
          {message && (
            <p role="alert" className="mt-2.5 flex items-center gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
              <Icon name="error" className="text-[22px]" />
              <span>{message}</span>
            </p>
          )}
        </div>

        {size && (
          <div className="grid min-w-0 gap-4">
            <Preview label={options.card.label}>
              {options.card.title ? (
                <div className="w-[236px] max-w-full overflow-hidden rounded-[14px] border border-[#D5DDE8]">
                  {view(2, 'w-full')}
                  <Text title={options.card.title} note={options.card.note} className="px-3 pb-2.5 pt-2" />
                </div>
              ) : (
                view(ratio, 'w-[236px] max-w-full rounded-[14px]')
              )}
            </Preview>
            {options.link ? (
              <Preview label="Khi dán link vào Zalo">
                <div className="flex w-64 max-w-full items-center gap-[11px] rounded-[14px] bg-soft p-[9px]">
                  {view(1, 'w-[72px] rounded-[10px]')}
                  <Text {...options.link} className="min-w-0" />
                </div>
              </Preview>
            ) : (
              <Preview label="Trên điện thoại">{view(options.phoneRatio ?? 5 / 4, `${options.phoneRatio ? 'w-[180px]' : 'w-[150px]'} rounded-[14px]`)}</Preview>
            )}
          </div>
        )}
      </div>

      <div className="admin-actions">
        <span className="mr-auto max-sm:w-full">
          <Button type="button" variant="text" disabled={busy} onClick={onPickAnother}>
            <Icon name="image" className="text-[20px]" />
            Chọn ảnh khác
          </Button>
        </span>
        <ModalCloseButton disabled={busy}>Quay lại</ModalCloseButton>
        <Button type="submit" disabled={busy || !size}>
          <Icon name="check" className="text-[20px]" />
          {busy ? 'Đang tải lên' : 'Dùng khung này'}
        </Button>
      </div>
    </form>
  )
}

type CropImageProps = { ref?: Ref<HTMLImageElement>; src: string; size: Size | null; crop: Crop; onLoad?: (image: HTMLImageElement) => void; onError?: () => void }

/** Ảnh gốc đặt sao cho phần `crop` lấp đúng khung cha. */
function CropImage({ ref, src, size, crop, onLoad, onError }: CropImageProps) {
  return (
    <img
      ref={ref}
      src={src}
      alt=""
      draggable={false}
      onLoad={(event) => onLoad?.(event.currentTarget)}
      onError={onError}
      className={`pointer-events-none absolute max-w-none ${size ? '' : 'invisible'}`}
      style={size ? { width: `${(size.width / crop.width) * 100}%`, height: `${(size.height / crop.height) * 100}%`, left: `${(-crop.x / crop.width) * 100}%`, top: `${(-crop.y / crop.height) * 100}%` } : undefined}
    />
  )
}

const Preview = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <p className="mb-1.5 text-[16px] font-extrabold">{label}</p>
    {children}
  </div>
)

const Text = ({ title, note, className }: Caption & { className: string }) => (
  <div className={`text-[16px] leading-[1.3] ${className}`}>
    <p className="line-clamp-2 font-bold [overflow-wrap:anywhere]">{title}</p>
    {note && <p className="line-clamp-2 text-[14.5px] text-muted [overflow-wrap:anywhere]">{note}</p>}
  </div>
)
