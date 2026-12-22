import { CodeInput } from './CodeInput'
import { Icon } from './Icon'

type SixDigitsProps = {
  value: string
  onChange: (value: string) => void
  errors?: readonly string[] | undefined
  /** mã đọc trên màn chiếu: ô thấp hơn, tách 3 và 3 số, điện thoại không gợi ý */
  onScreen?: boolean
}

/** Ô mã 6 số là việc chính của màn: con trỏ vào sẵn, lỗi nằm ngay bên dưới. */
export function SixDigits({ value, onChange, errors = [], onScreen = false }: SixDigitsProps) {
  const invalid = errors.length > 0
  return (
    <>
      <div className="mx-auto max-w-[328px]">
        <CodeInput
          label="Mã 6 số"
          value={value}
          onChange={onChange}
          look={onScreen ? 'medium' : 'large'}
          split={onScreen}
          autoComplete={onScreen ? 'off' : 'one-time-code'}
          autoFocus
          invalid={invalid}
          describedBy={invalid ? 'code-errors' : undefined}
        />
      </div>
      {invalid && (
        <p id="code-errors" role="alert" className="mt-2.5 flex items-start justify-center gap-1.5 text-[15px] font-bold text-apc-red">
          <Icon name="error" className="mt-0.5 text-[18px]" />
          {errors.join(' ')}
        </p>
      )}
    </>
  )
}
