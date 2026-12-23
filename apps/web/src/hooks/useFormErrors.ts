import { type FocusEvent, type FormEvent, useEffect, useRef, useState } from 'react'

import { ApiError } from '../lib/api'
import { CHECK_FIELDS, fieldErrors, pathErrors, withoutFields } from '../lib/formErrors'

type Fields = Record<string, string[]>
type FormError = {
  /** dòng báo chung của form */
  message: string
  /** lỗi theo tên trường: `fields.title` */
  fields: Fields
  /** lỗi theo đường dẫn đầy đủ, cho trường lồng nhau: `paths['questions.1.options.0.label']` */
  paths: Fields
  /** 409: người khác vừa sửa, phải tải lại */
  stale: boolean
}

/**
 * Báo lỗi của form theo một cách chung: lỗi API (422 theo ô, 409 có tên ô) gắn vào đúng ô, đưa con trỏ và cuộn tới ô sai
 * đầu tiên, sửa ô nào thì xóa lỗi ô đó.
 *   const errors = useFormErrors()
 *   try { await api(...) } catch (caught) { errors.fail(caught) }
 *   <form {...errors.form} noValidate>
 *     {errors.message && <p role="alert">{errors.message}</p>}
 *     <input name="title" aria-invalid={!!errors.fields.title} /> <FieldError messages={errors.fields.title} />
 * `name` của ô trùng tên trường của API thì lỗi tự xóa khi gõ; ô tự dựng (nút, ảnh) thì gọi `errors.edited('tên')`.
 * `live`: lỗi kiểm ngay trên web, chỉ hiện ở ô đã điền xong và sang ô khác, hoặc sau khi bấm gửi (`errors.showAll()`).
 */
export function useFormErrors(live: Partial<Record<string, string>> = {}) {
  const ref = useRef<HTMLFormElement>(null)
  const [error, setError] = useState<FormError | null>(null)
  const [left, setLeft] = useState<readonly string[] | 'all'>([])
  const jump = useRef(false)

  useEffect(() => {
    if (!error || !jump.current) return
    jump.current = false
    const field = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')
    if (field) {
      field.focus({ preventScroll: true })
      field.scrollIntoView({ block: 'center' })
      return
    }
    // Lỗi không thuộc ô nào trên màn: nói rõ ở dòng báo chung.
    const detail = [...new Set(Object.values(error.fields).flat())].join(' ')
    // oxlint-disable-next-line react/set-state-in-effect -- vẽ xong mới biết trên màn có ô nào nhận lỗi này không
    if (detail) setError({ ...error, message: detail })
    ref.current?.parentElement?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'center' })
  }, [error])

  function show(next: FormError) {
    jump.current = true
    setError(next)
  }

  function edited(...names: string[]) {
    setError((current) => {
      if (!current) return current
      const rest = withoutFields(current, names)
      // Hết ô lỗi thì bỏ luôn dòng báo chung.
      return Object.keys(rest.paths).length === 0 ? null : { ...current, ...rest }
    })
  }

  const liveFields = Object.entries(live).flatMap(([name, message]) => (message && (left === 'all' || left.includes(name)) ? [[name, [message]] as const] : []))
  const invalid = new Set([...liveFields.map(([name]) => name), ...Object.keys(error?.paths ?? {})]).size
  return {
    message: error?.message === CHECK_FIELDS && invalid > 0 ? `Còn ${invalid} ô cần sửa` : error?.message,
    stale: error?.stale ?? false,
    fields: { ...Object.fromEntries(liveFields), ...error?.fields } as Fields,
    paths: error?.paths ?? {},
    form: {
      ref,
      // Không dùng onInput: ô chọn phát `input` trước `change`, vẽ lại giữa hai lần đó là mất lựa chọn vừa bấm.
      onChange: (event: FormEvent<HTMLFormElement>) => {
        const { name } = event.target as HTMLInputElement
        if (name) edited(name)
      },
      onBlur: (event: FocusEvent<HTMLFormElement>) => {
        const { name, value } = event.target as unknown as HTMLInputElement
        // Chỉ tính là đã đi qua ô khi sang ô khác của form; bấm ra khoảng trống, bấm Đóng thì chưa đỏ.
        // Ô còn trống cũng chưa đỏ: hộp vừa mở đã đặt sẵn con trỏ ở ô đầu, người điền có thể bấm nút chọn trước rồi mới gõ.
        if (!value || !event.currentTarget.contains(event.relatedTarget)) return
        if (name && left !== 'all' && !left.includes(name)) setLeft([...left, name])
      },
    },
    /** lỗi từ API */
    fail(caught: unknown, fallback = 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.') {
      const fields = fieldErrors(caught)
      const known = Object.keys(fields).length > 0
      show({
        message: known && !(caught instanceof ApiError && caught.status === 409) ? CHECK_FIELDS : caught instanceof ApiError ? caught.message : fallback,
        fields,
        paths: pathErrors(caught),
        stale: caught instanceof ApiError && caught.status === 409 && !known,
      })
    },
    /** lỗi do web tự kiểm trước khi gửi */
    reject: (fields: Fields) => show({ message: CHECK_FIELDS, fields, paths: fields, stale: false }),
    /** hiện mọi lỗi `live` */
    showAll() {
      setLeft('all')
      show({ message: CHECK_FIELDS, fields: {}, paths: {}, stale: false })
    },
    edited,
    reset: () => setError(null),
  }
}
