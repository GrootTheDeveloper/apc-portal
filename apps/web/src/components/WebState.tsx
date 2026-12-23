import { Icon } from './Icon'

export type WebState = 'SHOWN' | 'NO_CONSENT' | 'AWAY'

const STATES: Record<WebState, { icon: string; text: string; className: string }> = {
  SHOWN: { icon: 'visibility', text: 'Được hiện trên web', className: 'text-apc-blue-deep' },
  NO_CONSENT: { icon: 'visibility_off', text: 'Chưa đồng ý hiện trên web', className: 'text-muted' },
  AWAY: { icon: 'visibility_off', text: 'Không còn trong CLB nên web không hiện', className: 'text-muted' },
}

/** Ghi nhỏ cạnh một người trong màn quản trị: khách có thấy tên bạn ấy không. */
export function WebStateNote({ state }: { state: WebState }) {
  const { icon, text, className } = STATES[state]
  return (
    <span className={`flex items-start gap-1 text-[13.5px] font-bold leading-snug ${className}`}>
      <Icon name={icon} className="text-[16px]" />
      {text}
    </span>
  )
}
