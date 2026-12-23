import { type InputHTMLAttributes, useLayoutEffect, useRef } from 'react'

import { moneyInput } from '../lib/money'
import { inputClass } from './formClass'

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'className'> & { value: string; onChange: (value: string) => void }

/** Ô số tiền, tự chấm hàng nghìn khi gõ; đọc ra số bằng `parseMoney`. */
export function MoneyInput({ value, onChange, ...rest }: MoneyInputProps) {
  const ref = useRef<HTMLInputElement>(null)
  /** số chữ số đứng sau con trỏ, để thêm dấu chấm xong con trỏ vẫn đúng chỗ */
  const after = useRef<number | null>(null)

  useLayoutEffect(() => {
    const input = ref.current
    if (!input || after.current === null) return
    let position = input.value.length
    for (let left = after.current; left > 0 && position > 0; position -= 1) if (/\d/.test(input.value[position - 1]!)) left -= 1
    after.current = null
    input.setSelectionRange(position, position)
  })

  return (
    <input
      {...rest}
      ref={ref}
      inputMode="numeric"
      autoComplete="off"
      maxLength={16}
      className={inputClass}
      value={value}
      onChange={({ target }) => {
        after.current = target.value.slice(target.selectionStart ?? target.value.length).replace(/\D/g, '').length
        onChange(moneyInput(target.value))
      }}
    />
  )
}
