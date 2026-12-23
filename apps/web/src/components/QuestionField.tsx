import { type ReactNode, useId } from 'react'

import { isChoice, OTHER_PREFIX, type Question, SCALE } from '../lib/questions'
import { FieldError } from './FieldError'

const boxClass =
  'block w-full rounded-xl border-2 border-ink bg-paper px-3.5 py-2.5 text-[16px] font-semibold text-ink outline-none placeholder:text-muted focus:border-apc-blue focus:shadow-[0_0_0_4px_rgba(21,104,201,0.2)] aria-[invalid=true]:border-apc-red'

type QuestionFieldProps = {
  question: Question
  value: unknown
  onChange: (value: unknown) => void
  errors?: readonly string[] | undefined
  /** dòng nhỏ dưới câu hỏi, vd "Câu hỏi riêng của Ban Truyền thông" */
  note?: ReactNode
}

/** Một câu hỏi để người điền trả lời, đủ sáu kiểu câu. Dùng cho đơn vào CLB, câu hỏi khi giữ chỗ và khung xem thử của trang Sửa câu hỏi. */
export function QuestionField({ question, value, onChange, errors, note }: QuestionFieldProps) {
  const id = useId()
  const describedBy = [note && `${id}-note`, errors && `${id}-error`].filter(Boolean).join(' ') || undefined
  const hint = [!question.required && '(nếu có)', question.type === 'multiple_choice' && 'Bạn có thể chọn nhiều mục'].filter(Boolean).join(' ')
  const title = (
    <>
      <span className="font-extrabold [overflow-wrap:anywhere]">{question.label || 'Câu hỏi chưa có chữ'}</span>
      {hint && <span className="text-[14.5px] text-muted"> {hint}</span>}
    </>
  )
  const below = note && (
    <p id={`${id}-note`} className="mb-1.5 text-[14.5px] text-muted">
      {note}
    </p>
  )
  const problem = errors && (
    <p className="mt-1.5 font-bold">
      <FieldError id={`${id}-error`} messages={errors} />
    </p>
  )

  if (isChoice(question.type) || question.type === 'scale')
    return (
      <fieldset aria-describedby={describedBy} className="min-w-0">
        <legend className="mb-1.5">{title}</legend>
        {below}
        {question.type === 'scale' ? <Scale question={question} name={id} value={value} onChange={onChange} invalid={!!errors} /> : <Choices question={question} name={id} value={value} onChange={onChange} invalid={!!errors} />}
        {problem}
      </fieldset>
    )

  const common = {
    id,
    value: typeof value === 'string' ? value : '',
    'aria-invalid': !!errors,
    'aria-describedby': describedBy,
    'aria-required': question.required,
  }
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block">
        {title}
      </label>
      {below}
      {question.type === 'long_text' ? (
        <textarea {...common} maxLength={5000} placeholder="Vài câu là đủ" className={`${boxClass} min-h-[104px] resize-y`} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input
          {...common}
          type="text"
          maxLength={500}
          {...(question.type === 'link' && { inputMode: 'url' as const, autoCapitalize: 'none', placeholder: 'Dán đường link vào đây' })}
          className={`${boxClass} min-h-12`}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {problem}
    </div>
  )
}

type PartProps = { question: Question; name: string; value: unknown; onChange: (value: unknown) => void; invalid: boolean }

function Choices({ question, name, value, onChange, invalid }: PartProps) {
  const many = question.type === 'multiple_choice'
  const chosen = (Array.isArray(value) ? value : value ? [value] : []) as string[]
  const other = chosen.find((item) => item.startsWith(OTHER_PREFIX))
  const options = [...(question.options ?? []), ...(question.allowOther ? [{ id: OTHER_PREFIX, label: 'Khác' }] : [])]

  function toggle(id: string, on: boolean) {
    if (!many) return onChange(id)
    onChange(on ? [...chosen, id] : chosen.filter((item) => (id === OTHER_PREFIX ? item !== other : item !== id)))
  }

  return (
    <div className="grid gap-1.5">
      {options.map((option) => {
        const checked = option.id === OTHER_PREFIX ? other !== undefined : chosen.includes(option.id)
        return (
          <label
            key={option.id}
            className={`flex min-h-[50px] cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2 font-bold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue ${checked ? 'bg-apc-blue text-paper' : 'bg-soft text-ink hover:bg-apc-blue-pale'}`}
          >
            <input
              type={many ? 'checkbox' : 'radio'}
              name={name}
              checked={checked}
              aria-invalid={invalid}
              onChange={(event) => toggle(option.id, event.target.checked)}
              className="h-5 w-5 shrink-0 accent-[#F0A202] outline-none"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">{option.label || 'Lựa chọn chưa có chữ'}</span>
          </label>
        )
      })}
      {other !== undefined && (
        <input
          type="text"
          aria-label={`Ý khác của bạn cho câu ${question.label}`}
          aria-invalid={invalid && other === OTHER_PREFIX}
          placeholder="Bạn gõ ý của mình nhé"
          maxLength={200}
          value={other.slice(OTHER_PREFIX.length)}
          className={`${boxClass} min-h-12`}
          onChange={(event) => {
            const next = OTHER_PREFIX + event.target.value
            onChange(many ? chosen.map((item) => (item === other ? next : item)) : next)
          }}
        />
      )}
    </div>
  )
}

function Scale({ question, name, value, onChange, invalid }: PartProps) {
  return (
    <>
      <div className="grid grid-cols-5 gap-1.5">
        {SCALE.map((score) => (
          <label
            key={score}
            className="relative grid min-h-[54px] cursor-pointer place-items-center rounded-xl bg-soft font-display text-[20px] font-bold hover:bg-apc-blue-pale has-[:checked]:bg-apc-gold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue"
          >
            {/* Phủ kín ô: bàn phím tới đâu thì trang cuộn cho thấy trọn ô đó. */}
            <input type="radio" name={name} checked={Number(value) === score} aria-invalid={invalid} onChange={() => onChange(score)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            {score}
          </label>
        ))}
      </div>
      {(question.lowLabel || question.highLabel) && (
        <p className="mt-1 flex justify-between gap-4 text-[14.5px] text-muted">
          <span>
            <span className="sr-only">Mức 1: </span>
            {question.lowLabel}
          </span>
          <span className="text-right">
            <span className="sr-only">Mức 5: </span>
            {question.highLabel}
          </span>
        </p>
      )}
    </>
  )
}
