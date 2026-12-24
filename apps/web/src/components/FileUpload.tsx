import { useEffect, useId, useRef, useState } from 'react'

import { ApiError } from '../lib/api'
import { DOCUMENT_ACCEPT, type FilePurpose, IMAGE_ACCEPT, rejectReason, uploadFile } from '../lib/upload'
import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { CropDialog, type CropOptions } from './CropDialog'
import { Icon } from './Icon'

// Upload một tệp lên POST /portal/files (D2). Server tự quyết định visibility và kiểm tra nội dung tệp;
// phần kiểm tra ở đây chỉ để báo lỗi sớm cho người dùng. Bấm chọn, kéo thả hay dán (Ctrl V) đều được.
//
// Ví dụ:
//   <FileUpload purpose="CONTENT_IMAGE" label="Ảnh bìa" onUploaded={(id) => setCoverId(id)} />
//   Ảnh công khai hiển thị qua `/api/public/files/${id}`; ảnh đại diện qua `/api/portal/files/${id}`.

type Status = 'idle' | 'uploading' | 'done' | 'error'

type FileUploadProps = {
  purpose: FilePurpose
  label?: string
  /** `file` để lấy tên, cỡ tệp khi cần ghi kèm */
  onUploaded: (id: string, file: File, cutout?: boolean) => void
  disabled?: boolean
  /** đang tải lên hay không, để form khóa nút Lưu cho tới khi có tệp */
  onBusy?: (busy: boolean) => void
  /** chỉ là một nút bấm, trang tự hiện ảnh vừa chọn (ảnh đại diện) */
  compact?: boolean
  /** ảnh bìa: cho người đăng chỉnh khung trước khi tải lên. Ảnh GIF thì bỏ qua bước này để còn chuyển động. */
  crop?: CropOptions | undefined
  /** ảnh đang dùng: có thì thêm nút chỉnh lại khung của ảnh đó, đi cùng `crop` và `compact` */
  current?: string | null | undefined
  /** chọn được nhiều tệp một lần, nhận tối đa chừng này tệp; không dùng cùng `crop` */
  max?: number
}

export function FileUpload({ purpose, label = purpose === 'DOCUMENT' || purpose === 'EVENT_RULES' ? 'Thả tệp vào đây' : 'Thả ảnh vào đây', onUploaded, onBusy, disabled = false, compact = false, crop, current, max }: FileUploadProps) {
  const isImage = purpose !== 'DOCUMENT' && purpose !== 'EVENT_RULES'
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState('')
  /** ảnh gốc đang chỉnh khung */
  const [cropping, setCropping] = useState<File | null>(null)
  /** ảnh gốc vừa chọn, để chỉnh lại từ ảnh gốc chứ không phải từ phần đã cắt */
  const original = useRef<File | null>(null)
  /** đang chỉnh lại ảnh cũ thì mở đúng kiểu đã chọn, ảnh mới thì mở kiểu tách nền trước */
  const [adjusting, setAdjusting] = useState(false)
  /** tệp chưa tải được vì mạng hay máy chủ, và các tệp đứng sau: giữ lại để thử tiếp, vì ảnh vừa chụp thường không lưu trong máy */
  const [left, setLeft] = useState<readonly File[]>([])

  // Tải lên mất vài giây, lúc đó form có thể đã đổi: báo về bằng hàm của lần vẽ mới nhất để không ghi đè chữ vừa gõ.
  const uploaded = useRef(onUploaded)
  useEffect(() => {
    uploaded.current = onUploaded
  })

  const accept = purpose === 'EVENT_RULES' ? 'application/pdf' : purpose === 'DOCUMENT' ? DOCUMENT_ACCEPT : IMAGE_ACCEPT

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const uploading = status === 'uploading'
  const locked = disabled || uploading
  const [over, setOver] = useState(false)

  /** Tệp thả, dán đi cùng đường với tệp bấm chọn: gán vào ô rồi báo như vừa chọn, để form và hộp thoại biết có thay đổi. */
  function take(files: FileList) {
    const input = inputRef.current
    if (!input || !files.length) return false
    input.files = files
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }

  // Dán ở bất kỳ đâu trên trang, trừ khi hộp thoại khác đang nằm trên hoặc ô soạn thảo đã tự nhận ảnh. Chép từ Excel, Word thì
  // bộ nhớ tạm có cả chữ lẫn ảnh chụp đoạn đó: người dùng muốn dán chữ, và ảnh chụp có thể là dữ liệu không được công khai.
  useEffect(() => {
    if (locked) return
    function onPaste(event: ClipboardEvent) {
      const data = event.clipboardData
      if (event.defaultPrevented || !data || data.types.includes('text/plain')) return
      const input = inputRef.current
      if (!input || input.closest('details:not([open])')) return
      if ((input.closest('dialog') ?? undefined) !== [...document.querySelectorAll('dialog[open]')].at(-1)) return
      // Con trỏ đang ở nhóm có ô chọn tệp riêng thì ảnh vào ô của nhóm đó.
      const group = event.target instanceof Element && event.target.closest('details:has(input[type="file"])')
      if (group && !group.contains(input)) return
      if (take(data.files)) event.preventDefault()
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [locked])

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])].slice(0, max ?? 1)
    event.target.value = ''
    void pickAll(files)
  }

  async function pickAll(files: readonly File[]) {
    for (const [index, file] of files.entries()) if (!(await pick(file, files.slice(index + 1)))) break
  }

  /** Trả về false khi tệp này lỗi, để không tải tiếp các tệp sau. */
  async function pick(file: File, rest: readonly File[], again = false) {
    const reason = rejectReason(file, purpose)
    setError(reason)
    setLeft([])
    // Đang chỉnh khung mà chọn nhầm tệp thì giữ ảnh cũ, hộp chỉnh khung tự báo lỗi.
    if (reason && cropping) return
    setFileName(file.name)
    setPreview(!reason && file.type.startsWith('image/') ? URL.createObjectURL(file) : '')
    if (reason) {
      setStatus('error')
      return false
    }

    const croppable = !!crop && file.type !== 'image/gif'
    setCropping(croppable ? file : null)
    setAdjusting(again)
    if (croppable) setStatus('idle')
    else if (!(await send(file, rest))) {
      setStatus('error')
      return false
    }
    return true
  }

  /** Tải lên, trả về có xong không. */
  async function send(file: File, rest: readonly File[] = [], cutout?: boolean) {
    setStatus('uploading')
    setError('')
    onBusy?.(true)
    try {
      const id = await uploadFile(file, purpose)
      setStatus('done')
      uploaded.current(id, file, cutout)
      return true
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa tải được tệp này lên. Bạn thử lại giúp nhé.')
      if (caught instanceof ApiError && (caught.status === 0 || caught.status >= 500)) setLeft([file, ...rest])
      return false
    } finally {
      onBusy?.(false)
    }
  }

  /** Lỗi thì hộp chỉnh khung vẫn mở, khung đã chọn còn nguyên để thử lại. */
  async function sendCropped(file: File, cutout: boolean) {
    if (!(await send(file, [], cutout))) return setStatus('idle')
    original.current = cropping
    setFileName(file.name)
    setPreview(URL.createObjectURL(file))
    setCropping(null)
  }

  async function adjust() {
    try {
      const saved = async () => {
        const blob = await (await fetch(current!)).blob()
        return new File([blob], 'anh-dang-dung.webp', { type: blob.type })
      }
      await pick(original.current ?? (await saved()), [], true)
    } catch {
      setFileName('Ảnh đang dùng')
      setError('Tụi mình chưa mở lại được ảnh này. Bạn thử lại, hoặc chọn ảnh khác giúp nhé.')
      setStatus('error')
    }
  }

  function cancelCrop() {
    setCropping(null)
    setPreview('')
    setError('')
  }

  return (
    <div className={compact ? '[&>div:not(:empty)]:mt-2.5' : 'flex flex-col gap-2.5'}>
      <label
        htmlFor={inputId}
        className={`${compact ? buttonClass('outline', 'has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-[3px] has-[:focus-visible]:outline-apc-blue') : `drop-zone ${over ? 'drop-zone-over' : ''}`} ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(!locked)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          if (!locked) take(event.dataTransfer.files)
        }}
      >
        {compact ? (
          <>
            <Icon name={isImage ? 'image' : 'upload'} className="text-[20px]" />
            {uploading ? 'Đang tải lên' : label}
          </>
        ) : (
          <>
            <Icon name={purpose === 'RECEIPT' ? 'add_a_photo' : isImage ? 'add_photo_alternate' : 'upload_file'} className="text-[32px] text-apc-blue" />
            <span className="font-extrabold">{label}</span>
            <span className="text-[14px] text-muted">
              Bạn kéo vào, dán hoặc bấm để chọn. Nhận {purpose === 'EVENT_RULES' ? 'PDF' : purpose === 'DOCUMENT' ? 'ảnh, PDF, DOCX, XLSX, PPTX' : 'JPG, PNG, WebP, GIF'}, tối đa 20 MB.
            </span>
          </>
        )}
        <input ref={inputRef} id={inputId} type="file" accept={accept} multiple={!!max} className="sr-only" disabled={locked} onChange={handleChange} />
      </label>
      {crop && current && (
        <Button type="button" variant="outline" className="ml-2" disabled={locked} onClick={() => void adjust()}>
          <Icon name="crop" className="text-[20px]" />
          Chỉnh khung
        </Button>
      )}

      {preview && !compact && !cropping && <img src={preview} alt="Ảnh bạn vừa chọn" className="max-h-48 w-auto self-start rounded-xl object-contain" />}

      <div aria-live="polite">
        {!compact && (uploading || status === 'done') && (
          <div className="flex items-center gap-3 rounded-xl bg-soft px-3.5 py-2.5">
            <Icon name={isImage ? 'image' : 'description'} className="text-[26px] text-apc-blue" />
            <div className="min-w-0 flex-1">
              <p className="[overflow-wrap:anywhere]">
                {uploading ? 'Đang tải lên' : 'Đã tải lên'} <b>{fileName}</b>
              </p>
              {uploading && <span aria-hidden className="upload-bar" />}
            </div>
          </div>
        )}
        {status === 'error' && (
          <p role="alert" className="flex items-center gap-3 rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
            <Icon name="error" className="text-[24px]" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {fileName}: {error}
            </span>
            {left.length > 0 && (
              <button type="button" className="tap ml-auto shrink-0 underline" onClick={() => void pickAll(left)}>
                Thử lại
              </button>
            )}
          </p>
        )}
      </div>

      {crop && cropping && (
        <CropDialog file={cropping} src={preview} options={adjusting || crop.cutout === undefined ? crop : { ...crop, cutout: true }} pending={uploading} error={error} onPickAnother={() => inputRef.current?.click()} onUse={(file, cutout) => void sendCropped(file, cutout)} onClose={cancelCrop} />
      )}
    </div>
  )
}
