import type { ReactNode } from 'react'

import { waitText } from '../lib/format'
import { AskFanpage } from './FanpageButton'
import { Icon } from './Icon'

/**
 * Bị chặn tạm vì thử nhiều lần quá (429): còn chờ bao lâu, vì sao, và đường đi khác là nhắn fanpage.
 * `seconds` lấy từ `error.retryAfter`, `text` thường là `error.message`; `action` là nút thêm, vd Thử lại.
 */
export function WaitState({ seconds, text, action }: { seconds: number | undefined; text: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-[14px] border border-[#D5DDE8] bg-paper px-[18px] py-4">
      <Icon name="hourglass_top" className="text-[30px] text-apc-blue" />
      <div className="min-w-0">
        <p className="text-[17px] font-extrabold">{waitText(seconds)}</p>
        <p className="mb-3 mt-0.5 text-muted">{text}</p>
        <div className="flex flex-wrap gap-2">
          <AskFanpage />
          {action}
        </div>
      </div>
    </div>
  )
}
