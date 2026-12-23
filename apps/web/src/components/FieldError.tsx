import { useEffect, useId, useRef } from 'react'

import { Icon } from './Icon'

const describedBy = (element: Element) => (element.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)

/** Ô sai gần dòng lỗi nhất. Gặp dòng lỗi khác trước thì thôi, để không nối nhầm sang ô của dòng đó. */
function nearestInvalid(error: HTMLElement) {
  for (let box = error.parentElement; box && !box.matches('form, dialog, main'); box = box.parentElement) {
    if (box.querySelectorAll('[data-field-error]').length > 1) return []
    // Nhóm lựa chọn: cả nhóm là một ô, lỗi nằm ngay trong nhóm.
    if (box.matches('[aria-invalid="true"]')) return [box]
    const fields = [...box.querySelectorAll('[aria-invalid="true"]')]
    if (fields.length > 0) return fields
  }
  return []
}

/**
 * Lỗi của một ô, đặt ngay dưới ô đó: `messages` lấy từ `errors.fields.<tên>` (useFormErrors). Nằm ngoài `<label>` thì tự nối
 * `aria-describedby` vào ô đang `aria-invalid` gần nhất, để trình đọc màn hình đọc lỗi cùng ô. Ô ở xa dòng lỗi thì truyền
 * `id` và tự đặt `aria-describedby`.
 */
export function FieldError({ messages, id }: { messages?: readonly string[] | undefined; id?: string }) {
  const ownId = useId()
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const error = ref.current
    if (!error || id || error.closest('label')) return
    const read = [...document.querySelectorAll('[aria-describedby]')].some((holder) => describedBy(holder).some((name) => document.getElementById(name)?.contains(error)))
    if (read) return
    const fields = nearestInvalid(error)
    for (const field of fields) field.setAttribute('aria-describedby', [...describedBy(field), ownId].join(' '))
    return () => {
      for (const field of fields) {
        const rest = describedBy(field).filter((name) => name !== ownId)
        if (rest.length > 0) field.setAttribute('aria-describedby', rest.join(' '))
        else field.removeAttribute('aria-describedby')
      }
    }
  })

  if (!messages?.length) return null
  return (
    <span ref={ref} id={id ?? ownId} data-field-error className="contents">
      {messages.map((message) => (
        <span key={message} className="flex items-start gap-1 font-body text-[15px] font-bold text-apc-red">
          <Icon name="error" className="mt-0.5 text-[18px]" />
          <span className="min-w-0">{message}</span>
        </span>
      ))}
    </span>
  )
}
