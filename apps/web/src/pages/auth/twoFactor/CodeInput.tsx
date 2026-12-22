import { useEffect, useState } from 'react'

import { Icon } from '../../../components/Icon'

type CodeInputProps = { value: string; onChange: (value: string) => void; errors?: string[] | undefined }

/**
 * Sáu ô số, thật ra là một ô nhập trong suốt nằm trên: nhờ vậy dán cả mã, gợi ý mã của điện thoại, phím xóa và trình đọc màn
 * hình đều chạy như ô thường. Dán "482 917" cũng nhận; không đặt maxLength vì trình duyệt sẽ cắt trước khi bỏ được dấu cách.
 */
export function CodeInput({ value, onChange, errors = [] }: CodeInputProps) {
  const invalid = errors.length > 0
  const current = Math.min(value.length, 5)
  return (
    <div>
      <div className="group relative mx-auto max-w-[328px]">
        <div aria-hidden className="flex gap-2">
          {Array.from({ length: 6 }, (_, index) => (
            <span
              key={index}
              className={`grid h-[68px] flex-1 place-items-center rounded-xl font-display text-[30px] font-extrabold leading-none transition-shadow ${
                invalid ? 'shadow-[inset_0_0_0_2px_#C23B22]' : 'shadow-[inset_0_0_0_2px_#081F3D]'
              } ${index === current ? 'group-focus-within:shadow-[inset_0_0_0_2px_#1568C9,0_0_0_4px_rgba(21,104,201,0.2)]' : ''}`}
            >
              {value[index]}
            </span>
          ))}
        </div>
        <input
          name="code"
          aria-label="Mã 6 số"
          className="absolute inset-0 h-full w-full cursor-text text-[16px] opacity-0"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'code-errors' : undefined}
        />
      </div>
      {invalid && (
        <p id="code-errors" className="mt-2.5 flex items-start justify-center gap-1.5 text-[15px] font-bold text-apc-red">
          <Icon name="error" className="mt-0.5 text-[18px]" />
          {errors.join(' ')}
        </p>
      )}
      <CodeCountdown />
    </div>
  )
}

const PERIOD = 30
const secondsLeft = () => PERIOD - (Math.floor(Date.now() / 1000) % PERIOD)

/** Còn bao lâu ứng dụng đổi mã, để khỏi nhập dở một mã sắp hết hạn. */
function CodeCountdown() {
  const [left, setLeft] = useState(secondsLeft)
  useEffect(() => {
    const timer = setInterval(() => setLeft(secondsLeft()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <p className="mt-3.5 flex items-center justify-center gap-1.5 text-muted">
      <Icon name="timer" className="text-[20px]" />
      <span>
        Còn <span className="tabular-nums">{left}</span> giây
      </span>
    </p>
  )
}

export function CodeHelp() {
  return (
    <p className="flex items-start gap-3 rounded-xl bg-soft px-4 py-3">
      <Icon name="smartphone" className="mt-2 text-[28px] text-apc-blue" />
      <span>
        Bạn tìm dòng <b>APC Portal</b> trong ứng dụng, dãy số to nhất là mã bạn cần nhập.
      </span>
    </p>
  )
}

/** Mã đúng mà vẫn bị báo sai gần như luôn do đồng hồ điện thoại lệch. */
export function ClockHint() {
  return <p className="mt-4 text-balance text-center text-muted">Nếu bạn nhập đúng số mà vẫn báo sai, bạn kiểm tra xem giờ trên điện thoại đã đặt tự động chưa nhé.</p>
}
