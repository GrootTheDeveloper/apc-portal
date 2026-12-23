import { useEffect, useState } from 'react'

import { Icon } from '../../../components/Icon'
import { SixDigits } from '../../../components/SixDigits'

type CodeInputProps = { value: string; onChange: (value: string) => void; errors?: string[] | undefined }

/** Ô mã của ứng dụng xác thực: sáu ô số kèm đồng hồ đếm lúc mã đổi. */
export function CodeInput(props: CodeInputProps) {
  return (
    <div>
      <SixDigits {...props} />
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
