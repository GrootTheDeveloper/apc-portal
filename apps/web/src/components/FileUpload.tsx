import { useEffect, useId, useRef, useState } from 'react'

import { api, ApiError } from '../lib/api'
import { buttonClass } from './buttonClass'
import { Icon } from './Icon'

// Upload một tệp lên POST /portal/files (D2). Server tự quyết định visibility và kiểm tra nội dung tệp;
// phần kiểm tra ở đây chỉ để báo lỗi sớm cho người dùng. Bấm chọn, kéo thả hay dán (Ctrl V) đều được.
//
// Ví dụ:
//   <FileUpload purpose="CONTENT_IMAGE" label="Ảnh bìa" onUploaded={(id) => setCoverId(id)} />
//   Ảnh công khai hiển thị qua `/api/public/files/${id}`; ảnh đại diện qua `/api/portal/files/${id}`.

export type FilePurpose = 'CONTENT_IMAGE' | 'AVATAR' | 'DOCUMENT' | 'COVER' | 'FEED_IMAGE' | 'EVENT_RULES'

const MAX_SIZE = 20 * 1024 * 1024
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'
const DOCUMENT_ACCEPT = [
  IMAGE_ACCEPT,
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
].join(',')

/** Trình duyệt không lọc loại tệp khi kéo thả, dán. Tài liệu thì để API kiểm, vì máy không có Office gửi loại tệp trống. */
function rejectReason(file: File, purpose: FilePurpose) {
  if (/\.hei[cf]$/i.test(file.name)) return 'Tụi mình chưa đọc được loại ảnh này, bạn đổi sang JPG giúp nhé.'
  if (purpose === 'EVENT_RULES') {
    if (file.type !== 'application/pdf') return 'Thể lệ chỉ nhận tệp PDF. Bạn đổi sang PDF giúp nhé.'
  } else if (purpose !== 'DOCUMENT' && !IMAGE_ACCEPT.split(',').includes(file.type)) return 'Tệp này không phải ảnh JPG, PNG, WebP hay GIF. Bạn chọn ảnh khác giúp nhé.'
  if (file.size > MAX_SIZE) return 'Tệp này lớn hơn 20 MB. Bạn thu nhỏ lại rồi thử lần nữa nhé.'
  return ''
}

type Status = 'idle' | 'uploading' | 'done' | 'error'

type FileUploadProps = {
  purpose: FilePurpose
  label?: string
  /** `file` để lấy tên, cỡ tệp khi cần ghi kèm */
  onUploaded: (id: string, file: File) => void
  disabled?: boolean
  /** chỉ là một nút bấm, trang tự hiện ảnh vừa chọn (ảnh đại diện) */
  compact?: boolean
}

export function FileUpload({ purpose, label = purpose === 'DOCUMENT' || purpose === 'EVENT_RULES' ? 'Thả tệp vào đây' : 'Thả ảnh vào đây', onUploaded, disabled = false, compact = false }: FileUploadProps) {
  const isImage = purpose !== 'DOCUMENT' && purpose !== 'EVENT_RULES'
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState('')

  const accept = purpose === 'EVENT_RULES' ? 'application/pdf' : purpose === 'DOCUMENT' ? DOCUMENT_ACCEPT : IMAGE_ACCEPT

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const uploading = status === 'uploading'
  const locked = disabled || uploading
  const [over, setOver] = useState(false)

  /** Tệp thả, dán đi cùng đường với tệp bấm chọn: gán vào ô rồi báo như vừa chọn, để form và hộp thoại biết có thay đổi. */
  function take(files: FileList | undefined) {
    const input = inputRef.current
    if (!input || !files?.length) return false
    input.files = files
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }

  // Dán ở bất kỳ đâu trên trang, trừ khi hộp thoại khác đang nằm trên hoặc ô soạn thảo đã tự nhận ảnh.
  useEffect(() => {
    if (locked) return
    function onPaste(event: ClipboardEvent) {
      if (event.defaultPrevented) return
      if ((inputRef.current?.closest('dialog') ?? undefined) !== [...document.querySelectorAll('dialog[open]')].at(-1)) return
      if (take(event.clipboardData?.files)) event.preventDefault()
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [locked])

  async function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const reason = rejectReason(file, purpose)
    setError(reason)
    setFileName(file.name)
    setPreview(!reason && file.type.startsWith('image/') ? URL.createObjectURL(file) : '')
    if (reason) {
      setStatus('error')
      return
    }

    const form = new FormData()
    form.append('purpose', purpose) // purpose phải đứng trước file (server đọc tuần tự)
    form.append('file', file)

    setStatus('uploading')
    try {
      const { id } = await api<{ id: string }>('/portal/files', { body: form })
      setStatus('done')
      onUploaded(id, file)
    } catch (caught) {
      setStatus('error')
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa tải được tệp này lên. Bạn thử lại giúp nhé.')
    }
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
            <Icon name="upload" className="text-[20px]" />
            {uploading ? 'Đang tải lên' : label}
          </>
        ) : (
          <>
            <Icon name={isImage ? 'add_photo_alternate' : 'upload_file'} className="text-[32px] text-apc-blue" />
            <span className="font-extrabold">{label}</span>
            <span className="text-[14px] text-muted">
              Bạn kéo vào, dán hoặc bấm để chọn. Nhận {purpose === 'EVENT_RULES' ? 'PDF' : purpose === 'DOCUMENT' ? 'ảnh, PDF, DOCX, XLSX, PPTX' : 'JPG, PNG, WebP, GIF'}, tối đa 20 MB.
            </span>
          </>
        )}
        <input ref={inputRef} id={inputId} type="file" accept={accept} className="sr-only" disabled={locked} onChange={handleChange} />
      </label>

      {preview && !compact && <img src={preview} alt="Ảnh bạn vừa chọn" className="max-h-48 w-auto self-start rounded-xl object-contain" />}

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
          </p>
        )}
      </div>
    </div>
  )
}
