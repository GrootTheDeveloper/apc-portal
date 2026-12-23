import { type ClipboardEvent, type DragEvent, type TextareaHTMLAttributes, useLayoutEffect, useRef, useState } from 'react'

import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { ApiError } from '../../../lib/api'
import { uploadedImage } from '../../../lib/image'
import { hasMark, insertLink, joinPost, type PostParts, splitPost, type TextEdit, toggleLines, toggleMark } from '../../../lib/postText'
import { IMAGE_ACCEPT, rejectReason, uploadFile } from '../../../lib/upload'
import { fileSrc } from './postTypes'

/** Ô chữ không viền, tự cao theo nội dung. */
function GrowingText({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const area = ref.current
    if (!area || CSS.supports('field-sizing', 'content')) return
    const fit = () => {
      area.style.height = 'auto'
      area.style.height = `${area.scrollHeight}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [rest.value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`post-area ${className}`}
      // Ô tự cao nên không bao giờ cần cuộn; trình duyệt hay cuộn sẵn một nhịp khi chữ vừa xuống dòng.
      onScroll={(event) => {
        event.currentTarget.scrollTop = 0
      }}
      {...rest}
    />
  )
}

/** Sửa chữ trong ô như người dùng tự gõ, để Ctrl Z vẫn lùi lại được. */
function applyEdit(area: HTMLTextAreaElement, edit: TextEdit) {
  area.focus()
  area.setSelectionRange(edit.from, edit.to)
  if (!document.execCommand(edit.insert ? 'insertText' : 'delete', false, edit.insert)) {
    area.setRangeText(edit.insert, edit.from, edit.to)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  }
  area.setSelectionRange(...edit.select)
}

type Tool = { label: string; icon: string; edit: (text: string, start: number, end: number) => TextEdit; mark?: '**' | '*' }
const TOOLS: readonly Tool[] = [
  { label: 'In đậm (Ctrl B)', icon: 'format_bold', mark: '**', edit: (...args) => toggleMark(...args, '**') },
  { label: 'In nghiêng (Ctrl I)', icon: 'format_italic', mark: '*', edit: (...args) => toggleMark(...args, '*') },
  { label: 'Tiêu đề', icon: 'format_h2', edit: (...args) => toggleLines(...args, '## ') },
  { label: 'Danh sách', icon: 'format_list_bulleted', edit: (...args) => toggleLines(...args, '- ') },
  { label: 'Trích dẫn', icon: 'format_quote', edit: (...args) => toggleLines(...args, '> ') },
  { label: 'Chèn link', icon: 'link', edit: insertLink },
]

type PostBodyProps = {
  title: string
  onTitle: (title: string) => void
  /** nội dung lúc mở trang; sau đó ô này tự giữ */
  initial: string
  onContent: (content: string) => void
  errors: { title?: string[] | undefined; content?: string[] | undefined }
}

/** Khung soạn: thanh định dạng, tiêu đề, rồi các đoạn chữ xen ảnh. Ký hiệu trong chữ: lib/postText.ts. */
export function PostBody({ title, onTitle, initial, onContent, errors }: PostBodyProps) {
  const [parts, setParts] = useState(() => splitPost(initial))
  const latest = useRef(parts)
  const [marks, setMarks] = useState({ '**': false, '*': false })
  const [openImage, setOpenImage] = useState<number | null>(null)
  const [upload, setUpload] = useState<{ busy: boolean; error?: string }>({ busy: false })
  /** ô chữ đang gõ gần nhất, nơi các nút định dạng tác động */
  const active = useRef<{ area: HTMLTextAreaElement; index: number } | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  /** ảnh sắp chọn thay cho ảnh số mấy; null là chèn thêm */
  const replacing = useRef<number | null>(null)

  function change(next: PostParts) {
    latest.current = next
    setParts(next)
    onContent(joinPost(next))
  }

  function track(area: HTMLTextAreaElement, index: number) {
    active.current = { area, index }
    const at = [area.value, area.selectionStart, area.selectionEnd] as const
    setMarks({ '**': hasMark(...at, '**'), '*': hasMark(...at, '*') })
  }

  function run(tool: Tool) {
    const area = active.current?.area.isConnected ? active.current.area : body.current?.querySelector<HTMLTextAreaElement>('textarea[data-text]:last-of-type')
    if (!area) return
    applyEdit(area, tool.edit(area.value, area.selectionStart, area.selectionEnd))
  }

  function pickImage(index: number | null) {
    replacing.current = index
    picker.current?.click()
  }

  async function addImage(file: File, replace: number | null) {
    const reason = rejectReason(file, 'CONTENT_IMAGE')
    if (reason) return setUpload({ busy: false, error: reason })
    setUpload({ busy: true })
    try {
      const fileId = await uploadFile(file, 'CONTENT_IMAGE')
      // Đọc lại sau khi tải xong: người viết có thể đã gõ tiếp trong lúc chờ.
      const { texts, images } = latest.current
      if (replace !== null) {
        change({ texts, images: images.map((image, index) => (index === replace ? { ...image, fileId } : image)) })
      } else {
        const index = Math.min(active.current?.index ?? texts.length - 1, texts.length - 1)
        const text = texts[index]!
        const caret = active.current?.index === index && active.current.area.isConnected ? active.current.area.selectionEnd : text.length
        // Ảnh đứng riêng một dòng: con trỏ ở giữa dòng thì ảnh nằm sau dòng đó, không cắt đôi câu chữ.
        const lineEnd = text.indexOf('\n', caret)
        const at = caret === 0 || text[caret - 1] === '\n' ? caret : lineEnd === -1 ? text.length : lineEnd
        change({
          texts: [...texts.slice(0, index), text.slice(0, at).trimEnd(), text.slice(at).trimStart(), ...texts.slice(index + 1)],
          images: [...images.slice(0, index), { fileId, caption: '' }, ...images.slice(index)],
        })
        setOpenImage(index)
      }
      setUpload({ busy: false })
    } catch (caught) {
      setUpload({ busy: false, error: caught instanceof ApiError ? caught.message : 'Tụi mình chưa tải được ảnh này lên. Bạn thử lại giúp nhé.' })
    }
  }

  function removeImage(index: number) {
    const { texts, images } = latest.current
    change({
      texts: [...texts.slice(0, index), [texts[index], texts[index + 1]].filter(Boolean).join('\n\n'), ...texts.slice(index + 2)],
      images: images.filter((_, other) => other !== index),
    })
    setOpenImage(null)
  }

  /** Ảnh dán hoặc thả vào ô chữ thì nằm đúng chỗ con trỏ. */
  function takeImage(event: ClipboardEvent<HTMLTextAreaElement> | DragEvent<HTMLTextAreaElement>, files: FileList) {
    const file = files[0]
    if (!file) return
    event.preventDefault()
    if (!upload.busy) void addImage(file, null)
  }

  return (
    <div className="min-w-0 rounded-xl border border-[#D5DDE8]">
      <div role="toolbar" aria-label="Định dạng chữ" className="post-toolbar">
        {TOOLS.map((tool) => (
          <button
            key={tool.icon}
            type="button"
            aria-label={tool.label}
            title={tool.label}
            aria-pressed={tool.mark ? marks[tool.mark] : undefined}
            // Giữ con trỏ và vùng đang bôi đen trong ô chữ.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(tool)}
          >
            <Icon name={tool.icon} />
          </button>
        ))}
        <button type="button" aria-label="Chèn ảnh" title="Chèn ảnh" disabled={upload.busy} onMouseDown={(event) => event.preventDefault()} onClick={() => pickImage(null)}>
          <Icon name="image" />
        </button>
        <input
          ref={picker}
          type="file"
          accept={IMAGE_ACCEPT}
          aria-label="Chọn ảnh để chèn vào bài"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void addImage(file, replacing.current)
          }}
        />
      </div>
      <p role="status" className={upload.busy ? 'bg-soft px-4 py-2 font-bold' : 'sr-only'}>
        {upload.busy && 'Đang tải ảnh lên…'}
      </p>
      {upload.error && (
        <p role="alert" className="bg-apc-red-pale px-4 py-2 font-bold text-apc-red-deep">
          {upload.error}
        </p>
      )}

      <div ref={body} className="mx-auto max-w-[860px] px-4 pb-8 pt-5 md:px-11 md:pb-9 md:pt-[26px]">
        <GrowingText
          aria-label="Tiêu đề bài viết"
          aria-invalid={!!errors.title}
          placeholder="Tiêu đề bài viết"
          className="post-title"
          maxLength={255}
          value={title}
          onChange={(event) => onTitle(event.target.value.replace(/\n+/g, ' '))}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            body.current?.querySelector<HTMLTextAreaElement>('textarea[data-text]')?.focus()
          }}
        />
        <FieldError messages={errors.title} />
        {parts.texts.map((text, index) => {
          const image = parts.images[index]
          const only = parts.texts.length === 1
          return (
            <div key={index} className="mt-3.5">
              <GrowingText
                data-text
                aria-label={only ? 'Nội dung bài viết' : `Nội dung bài viết, đoạn ${index + 1}`}
                placeholder={index === 0 ? 'Bạn viết ở đây nhé. Gõ 1. ở đầu dòng để đánh số, dán ảnh vào chỗ nào thì ảnh nằm ở đó.' : 'Viết tiếp…'}
                className={only ? 'min-h-[320px]' : ''}
                value={text}
                onChange={(event) => {
                  change({ ...latest.current, texts: latest.current.texts.map((other, at) => (at === index ? event.target.value : other)) })
                  track(event.target, index)
                }}
                onSelect={(event) => track(event.currentTarget, index)}
                // Chép từ Word, Excel thì bộ nhớ tạm có cả chữ lẫn ảnh chụp đoạn đó: dán chữ.
                onPaste={(event) => !event.clipboardData.types.includes('text/plain') && takeImage(event, event.clipboardData.files)}
                onDrop={(event) => takeImage(event, event.dataTransfer.files)}
                onKeyDown={(event) => {
                  const mark = { b: '**', i: '*' }[event.key.toLowerCase()]
                  if (!mark || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
                  event.preventDefault()
                  run(TOOLS.find((tool) => tool.mark === mark)!)
                }}
              />
              {image && (
                <figure className="mt-4">
                  <button type="button" aria-expanded={openImage === index} onClick={() => setOpenImage(openImage === index ? null : index)} className="block w-full text-left">
                    <img {...uploadedImage(fileSrc(image.fileId)!, '(min-width: 820px) 780px, 100vw')} width={780} height={420} alt={image.caption || `Ảnh ${index + 1} trong bài`} className="max-h-[420px] w-full rounded-xl bg-soft object-cover" />
                    {openImage !== index && <span className="mt-1.5 block text-[15px] text-muted">{image.caption || 'Chạm vào ảnh để đổi hoặc thêm chú thích'}</span>}
                  </button>
                  {openImage === index && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        aria-label="Chú thích ảnh"
                        placeholder="Chú thích ảnh"
                        maxLength={200}
                        className={`${inputClass} !w-auto min-w-[200px] flex-1`}
                        value={image.caption}
                        onChange={(event) => change({ ...latest.current, images: latest.current.images.map((other, at) => (at === index ? { ...other, caption: event.target.value } : other)) })}
                      />
                      <Button type="button" variant="outline" disabled={upload.busy} onClick={() => pickImage(index)}>
                        <Icon name="image" className="text-[20px]" />
                        Đổi ảnh này
                      </Button>
                      <Button type="button" variant="text" onClick={() => removeImage(index)}>
                        Bỏ ảnh này
                      </Button>
                    </div>
                  )}
                </figure>
              )}
            </div>
          )
        })}
        <FieldError messages={errors.content} />
      </div>
    </div>
  )
}
