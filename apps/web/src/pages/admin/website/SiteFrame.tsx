import { type ComponentProps, useEffect, useRef, useState } from 'react'

type SiteFrameProps = Omit<ComponentProps<'iframe'>, 'width' | 'height'> & {
  /** bề rộng màn của khách đang giả lập: 1280 máy tính, 390 điện thoại */
  screen: number
  /** chỉ để ngắm: không bấm, không cuộn được, trình đọc màn hình bỏ qua */
  still?: boolean
}

/** Trang web thật thu nhỏ vừa khung, giữ đúng bố cục của màn đang giả lập. */
export function SiteFrame({ screen, still = false, className = '', ...props }: SiteFrameProps) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => entry && setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const scale = size.width / screen
  return (
    <div ref={box} inert={still} aria-hidden={still || undefined} className={`relative overflow-hidden bg-paper ${className}`}>
      {scale > 0 && <iframe {...props} {...(still ? { tabIndex: -1, scrolling: 'no' } : {})} className="absolute left-0 top-0 origin-top-left border-0" style={{ width: screen, height: size.height / scale, scale: String(scale) }} />}
    </div>
  )
}

/** Ba chấm màu trên đầu khung trình duyệt. */
export const BrowserDots = () => (
  <div aria-hidden className="flex gap-1.5 bg-paper px-3 py-2.5">
    {['bg-apc-red', 'bg-apc-gold', 'bg-apc-blue'].map((color) => (
      <span key={color} className={`h-2.5 w-2.5 rounded-full ${color}`} />
    ))}
  </div>
)
