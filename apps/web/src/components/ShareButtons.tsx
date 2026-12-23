import { useToast } from '../hooks/useToast'
import { copyText } from '../lib/zalo'
import { buttonClass } from './buttonClass'
import { Icon } from './Icon'

/** Hai nút dưới bài: Chia sẻ mở bảng chia sẻ của máy (máy không có thì chép link), và Chép link. */
export function ShareButtons({ title, path }: { title: string; path: string }) {
  const toast = useToast()
  const url = new URL(path, window.location.origin).href

  async function copy() {
    toast((await copyText(url)) ? 'Đã chép link bài viết' : 'Trình duyệt chưa cho chép. Bạn chép link trên thanh địa chỉ giúp nhé.')
  }
  async function share() {
    if (!navigator.share) return copy()
    // Người dùng tự đóng bảng chia sẻ cũng ném lỗi.
    await navigator.share({ title, url }).catch(() => {})
  }

  return (
    <div className="flex gap-3 max-md:w-full max-md:flex-col">
      <button type="button" onClick={() => void share()} className={buttonClass('outline', '!px-[18px] !text-[16px] max-md:!bg-apc-red max-md:!text-paper max-md:!shadow-[0_5px_0_#9A2A16]')}>
        <Icon name="share" className="text-[21px]" />
        Chia sẻ
      </button>
      <button type="button" onClick={() => void copy()} className={buttonClass('outline', '!px-[18px] !text-[16px]')}>
        <Icon name="link" className="text-[21px]" />
        Chép link
      </button>
    </div>
  )
}
