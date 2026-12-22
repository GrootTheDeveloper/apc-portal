import { useEffect, useRef } from 'react'

import { FieldError } from '../../../components/FieldError'
import { inputClass } from '../../../components/formClass'
import type { RecruitmentQuestion } from '../../recruitment/types'
import { isChoice, newOption } from './questions'

type Props = {
  question: RecruitmentQuestion
  /** vị trí của câu trong đợt tuyển, cũng là đường dẫn lỗi của API: `questions.<index>.options` */
  index: number
  /** câu đã có hồ sơ trả lời: không cho xóa lựa chọn cũ */
  locked?: boolean
  errors: Record<string, string[]>
  onChange: (options: NonNullable<RecruitmentQuestion['options']>) => void
}

/** Các lựa chọn của câu trắc nghiệm, dùng cho trang tạo và trang sửa. Enter thêm lựa chọn kế và đưa con trỏ xuống, không gửi form. */
export function QuestionOptions({ question, index, locked = false, errors, onChange }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const focusId = useRef<string | null>(null)
  const options = question.options ?? []
  const base = `questions.${index}.options`

  useEffect(() => {
    if (!focusId.current) return
    list.current?.querySelector<HTMLInputElement>(`[data-option="${focusId.current}"]`)?.focus()
    focusId.current = null
  }, [options.length])

  if (!isChoice(question.type)) return null

  function addAfter(position: number) {
    const option = newOption()
    focusId.current = option.id
    onChange([...options.slice(0, position + 1), option, ...options.slice(position + 1)])
  }

  return (
    <div ref={list} className="mt-2 flex flex-wrap items-center gap-2">
      {options.map((option, position) => {
        const messages = errors[`${base}.${position}.label`]
        return (
          <span key={option.id} className="w-[240px] max-w-full">
            <span className="flex items-center">
              <input
                type="text"
                name={`${base}.${position}.label`}
                data-option={option.id}
                aria-label={`Câu ${index + 1}, lựa chọn ${position + 1}`}
                aria-invalid={!!messages}
                placeholder={`Lựa chọn ${position + 1}`}
                value={option.label}
                onChange={(event) => onChange(options.map((item) => (item.id === option.id ? { ...item, label: event.target.value } : item)))}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  if (option.label.trim()) addAfter(position)
                }}
                className={inputClass}
              />
              {!locked && options.length > 1 && (
                <button
                  type="button"
                  aria-label={`Xóa lựa chọn ${position + 1}`}
                  onClick={() => onChange(options.filter((item) => item.id !== option.id))}
                  className="h-9 w-9 shrink-0 text-muted hover:text-apc-red"
                >
                  ✕
                </button>
              )}
            </span>
            <FieldError messages={messages} />
          </span>
        )
      })}
      <button type="button" onClick={() => addAfter(options.length - 1)} className="min-h-9 font-bold text-apc-blue hover:underline">
        + Thêm lựa chọn
      </button>
      <FieldError messages={errors[base]} />
    </div>
  )
}
