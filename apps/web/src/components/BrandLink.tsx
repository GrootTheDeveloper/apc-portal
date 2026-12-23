import { Link } from 'react-router-dom'

/** Logo và tên CLB, bấm về trang chủ. Dùng ở những trang không có menu. */
export function BrandLink() {
  return (
    <Link to="/" aria-label="Về trang chủ" className="inline-flex min-h-11 items-center gap-2.5 font-display text-[17px] font-bold leading-[1.05] text-apc-red-deep">
      <span aria-hidden className="mark-stack w-8">
        {['red', 'gold', 'blue'].map((color) => (
          <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
        ))}
      </span>
      <span>
        Applied
        <br />
        Programming Club
      </span>
    </Link>
  )
}
