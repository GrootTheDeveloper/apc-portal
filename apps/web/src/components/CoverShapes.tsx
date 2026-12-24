/** Dải ba mảng màu đứng thay ảnh bìa khi chưa có ảnh; nơi dùng tự đặt cỡ. */
export const CoverShapes = ({ className = '' }: { className?: string }) => (
  <div aria-hidden className={`relative overflow-hidden bg-apc-blue ${className}`}>
    <span className="absolute -right-[3%] top-0 aspect-square w-[25%] -translate-y-[30%] rounded-full bg-apc-gold" />
    <span className="absolute bottom-0 right-[30%] aspect-square w-[18%] translate-y-[64%] rounded-full bg-apc-red" />
  </div>
)
