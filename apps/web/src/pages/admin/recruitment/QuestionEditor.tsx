import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react'

import { Button } from '../../../components/Button'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { SortHandle } from '../../../components/SortHandle'
import { Switch } from '../../../components/Switch'
import { moveItem } from '../../../lib/moveItem'
import { isChoice, MAX_PER_DEPARTMENT, type Question, QUESTION_TYPES, type QuestionType } from '../../../lib/questions'
import { newOption, withType } from './questions'

const iconButton = 'grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink'

type Audience = { id: string; name: string; full: boolean }

type QuestionEditorProps = {
  question: Question
  position: number
  open: boolean
  /** câu đang có trên web và đợt đã có đơn: chỉ ẩn, không xóa, không đổi kiểu */
  locked: boolean
  /** lựa chọn đã có trên web khi đợt có đơn: không xóa được */
  lockedOptions: ReadonlySet<string>
  audiences: readonly Audience[]
  onOpen: () => void
  onChange: (question: Question) => void
  onMove: (by: -1 | 1) => void
  onCopy: () => void
  onRemove: () => void
}

/** Một câu trong danh sách soạn: bấm vào thì mở ra sửa tại chỗ. */
export function QuestionEditor(props: QuestionEditorProps) {
  const { question, position, open, locked, audiences, onOpen, onChange, onMove, onCopy, onRemove } = props
  const { icon, label: typeLabel } = QUESTION_TYPES[question.type]
  const handle = <SortHandle label={`Dời câu ${position}`} onMove={onMove} />
  const audience = <AudienceSelect position={position} question={question} audiences={audiences} onChange={onChange} />
  if (open)
    return (
      <li className="rounded-xl border-2 border-apc-blue bg-paper py-3.5 pl-1.5 pr-3 data-[dragging]:bg-apc-blue-pale sm:pr-4">
        <Editing {...props} handle={handle} audience={audience} />
      </li>
    )
  const removeLabel = !locked ? 'Xóa' : question.hidden ? 'Hiện lại' : 'Ẩn'
  return (
    <li className={`flex items-center rounded-[10px] border border-[var(--line)] pr-1.5 data-[dragging]:bg-apc-blue-pale max-sm:flex-wrap max-sm:pb-1.5 ${question.hidden ? 'bg-soft' : 'bg-paper'}`}>
      {handle}
      <button type="button" onClick={onOpen} className="flex min-h-14 min-w-0 flex-1 basis-[200px] items-center gap-3 rounded-md px-1 py-1.5 text-left">
        <Icon name={icon} className="text-[22px] text-apc-blue" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="sr-only">Sửa câu {position}: </span>
          <span className="font-bold">{question.label.trim() || <i className="text-apc-red-deep">Câu chưa có nội dung</i>}</span>
          {!question.required && <span className="text-[14.5px] text-muted"> (nếu có)</span>}
          <span className="block text-[14px] font-semibold leading-snug text-muted">
            {typeLabel}
            {question.type === 'scale' && ', 1 đến 5'}
            {question.hidden && ', đang ẩn'}
          </span>
        </span>
      </button>
      <span className="ml-auto flex items-center">
        {audience}
        <button type="button" aria-label={`Nhân bản câu ${position}`} title="Nhân bản" className={iconButton} onClick={onCopy}>
          <Icon name="content_copy" className="text-[20px]" />
        </button>
        <button type="button" aria-label={`${removeLabel} câu ${position}`} title={removeLabel === 'Ẩn' ? 'Ẩn, vì đã có đơn trả lời' : removeLabel} className={iconButton} onClick={onRemove}>
          <Icon name={!locked ? 'delete' : question.hidden ? 'visibility' : 'visibility_off'} className="text-[20px]" />
        </button>
      </span>
    </li>
  )
}

function AudienceSelect({ position, question, audiences, onChange }: { position: number; question: Question; audiences: readonly Audience[]; onChange: (question: Question) => void }) {
  const known = !question.departmentId || audiences.some((audience) => audience.id === question.departmentId)
  return (
    <label className="select-pale max-md:!text-[16px] md:!min-h-9 !gap-1 !bg-soft !pl-3 !pr-1 md:!text-[14.5px] !text-ink">
      <span className="shrink-0 font-bold">Dành cho:</span>
      <span className="sr-only">câu {position}</span>
      <select className="md:!min-h-9 [field-sizing:content]" value={question.departmentId ?? ''} onChange={(event) => onChange({ ...question, departmentId: event.target.value || null })}>
        <option value="">Mọi người</option>
        {audiences.map((audience) => (
          <option key={audience.id} value={audience.id} disabled={audience.full && audience.id !== question.departmentId}>
            {audience.name}
            {audience.full && audience.id !== question.departmentId ? ` (đủ ${MAX_PER_DEPARTMENT} câu)` : ''}
          </option>
        ))}
        {!known && <option value={question.departmentId!}>Ban không mở tuyển</option>}
      </select>
      <Icon name="arrow_drop_down" className="text-[20px]" />
    </label>
  )
}

function Editing({ question, position, locked, lockedOptions, onChange, handle, audience }: QuestionEditorProps & { handle: ReactNode; audience: ReactNode }) {
  const label = useRef<HTMLTextAreaElement>(null)
  // Vừa mở để sửa thì con trỏ vào sẵn ô nội dung.
  useEffect(() => {
    label.current?.focus()
  }, [])

  const settings = (
    <div className="ml-auto flex w-fit flex-wrap items-center justify-end gap-x-3.5 gap-y-1">
      {audience}
      <Switch label="Bắt buộc trả lời" checked={!!question.required} onChange={(required) => onChange({ ...question, required })} />
    </div>
  )
  return (
    <>
      <div className="mb-3 flex items-center gap-1.5 max-sm:flex-wrap">
        {handle}
        <textarea
          ref={label}
          rows={1}
          aria-label={`Nội dung câu ${position}`}
          placeholder="Bạn muốn hỏi gì?"
          maxLength={500}
          value={question.label}
          onChange={(event) => onChange({ ...question, label: event.target.value.replace(/\n/g, ' ') })}
          className="min-h-[46px] min-w-0 flex-1 resize-none border-b-2 border-ink bg-transparent px-1 py-2 text-[18px] font-extrabold leading-normal focus:border-apc-blue focus:shadow-[0_2px_0_#1568C9] focus-visible:outline-none [field-sizing:content] max-sm:basis-[200px]"
        />
        <label className="select-pale max-sm:ml-8">
          <Icon name={QUESTION_TYPES[question.type].icon} className="text-[20px]" />
          <span className="sr-only">Kiểu trả lời của câu {position}</span>
          <select value={question.type} disabled={locked} onChange={(event) => onChange(withType(question, event.target.value as QuestionType))}>
            {Object.entries(QUESTION_TYPES).map(([type, { label: name }]) => (
              <option key={type} value={type}>
                {name}
              </option>
            ))}
          </select>
          <Icon name="arrow_drop_down" className="text-[22px]" />
        </label>
      </div>

      {locked && <p className="mb-2 pl-8 text-[14.5px] text-muted">Câu này đã có đơn trả lời, nên bạn sửa chữ, thêm lựa chọn hoặc ẩn câu được thôi.</p>}
      {isChoice(question.type) && (
        <Options question={question} position={position} lockedOptions={lockedOptions} onChange={onChange}>
          {settings}
        </Options>
      )}
      {question.type === 'scale' && (
        <div className="grid gap-3 pl-8 sm:grid-cols-2">
          <label className={labelClass}>
            Chữ cạnh mức 1 (nếu có)
            <input maxLength={60} value={question.lowLabel ?? ''} placeholder="Chưa biết gì cũng không sao" className={inputClass} onChange={(event) => onChange({ ...question, lowLabel: event.target.value })} />
          </label>
          <label className={labelClass}>
            Chữ cạnh mức 5 (nếu có)
            <input maxLength={60} value={question.highLabel ?? ''} placeholder="Làm được sản phẩm" className={inputClass} onChange={(event) => onChange({ ...question, highLabel: event.target.value })} />
          </label>
        </div>
      )}

      {!isChoice(question.type) && <div className="mt-2 pl-8">{settings}</div>}
    </>
  )
}

/** `children`: phần nằm cuối hàng nút Thêm lựa chọn */
type OptionsProps = Pick<QuestionEditorProps, 'question' | 'position' | 'lockedOptions' | 'onChange'> & { children: ReactNode }

function Options({ question, position, lockedOptions, onChange, children }: OptionsProps) {
  const list = useRef<HTMLUListElement>(null)
  const focusId = useRef<string | null>(null)
  const options = question.options ?? []
  const set = (next: typeof options) => onChange({ ...question, options: next })

  useEffect(() => {
    if (!focusId.current) return
    list.current?.querySelector<HTMLInputElement>(`[data-option="${focusId.current}"]`)?.focus()
    focusId.current = null
  }, [options.length])

  function addAfter(index: number) {
    const option = newOption()
    focusId.current = option.id
    set([...options.slice(0, index + 1), option, ...options.slice(index + 1)])
  }

  /** Enter thêm lựa chọn kế và đưa con trỏ xuống. */
  function press(event: KeyboardEvent, index: number) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (options[index]!.label.trim()) addAfter(index)
  }

  return (
    <>
      <ul ref={list} className="grid gap-[7px]">
        {options.map((option, index) => (
          <li key={option.id} className="flex items-center data-[dragging]:bg-apc-blue-pale">
            <SortHandle label={`Dời lựa chọn ${index + 1}`} onMove={(by) => set(moveItem(options, option.id, by))} />
            <input
              data-option={option.id}
              aria-label={`Câu ${position}, lựa chọn ${index + 1}`}
              placeholder={`Lựa chọn ${index + 1}`}
              maxLength={200}
              value={option.label}
              onChange={(event) => set(options.map((item) => (item.id === option.id ? { ...item, label: event.target.value } : item)))}
              onKeyDown={(event) => press(event, index)}
              className={inputClass}
            />
            {lockedOptions.has(option.id) || options.length === 1 ? (
              <span className="w-11 shrink-0" />
            ) : (
              <button type="button" aria-label={`Xóa lựa chọn ${index + 1}`} className={iconButton} onClick={() => set(options.filter((item) => item.id !== option.id))}>
                <Icon name="close" className="text-[20px]" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {question.allowOther && (
        <div className="mt-1 flex min-h-[42px] items-center justify-between pl-8 font-bold text-muted">
          Khác, bạn nộp đơn tự nhập
          <button type="button" aria-label="Bỏ ô Khác" className={iconButton} onClick={() => onChange({ ...question, allowOther: false })}>
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-x-3 pl-6">
        <Button type="button" variant="text" onClick={() => addAfter(options.length - 1)}>
          <Icon name="add" className="text-[20px]" />
          Thêm lựa chọn
        </Button>
        {!question.allowOther && (
          <Button type="button" variant="text" onClick={() => onChange({ ...question, allowOther: true })}>
            <Icon name="add" className="text-[20px]" />
            Thêm ô Khác
          </Button>
        )}
        {children}
      </div>
    </>
  )
}
