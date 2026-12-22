import { useState } from 'react'

import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { type LeaveText, useUnsaved } from '../../../hooks/useUnsaved'
import { Continue } from '../Continue'

const smallButton =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 font-extrabold shadow-[inset_0_0_0_2px_#9FB0C6] hover:bg-soft'

const LEAVE: LeaveText = {
  title: 'Bạn đã cất mã dự phòng chưa?',
  text: 'Rời trang này là không xem lại được các mã nữa. Xác minh 2 bước vẫn đang bật cho tài khoản của bạn.',
  leave: 'Rời trang',
  stay: 'Ở lại lưu mã',
}

/**
 * Bộ mã dự phòng, chỉ hiện một lần (FLOW-27, SEC-12). Mã chỉ nằm trong bộ nhớ của trang, không lưu vào trình duyệt; chưa đánh
 * dấu đã cất mà rời trang thì được hỏi lại.
 */
export function RecoveryCodes({ codes, returnTo }: { codes: string[]; returnTo: string }) {
  const [saved, setSaved] = useState(false)
  const [done, setDone] = useState(false)
  const [notice, setNotice] = useState('')
  useUnsaved(!saved, undefined, LEAVE)

  if (done) return <Continue returnTo={returnTo} />

  // Hiện chữ hoa cho dễ chép tay; API nhận cả hoa lẫn thường.
  const list = codes.map((code) => code.toUpperCase())

  async function copy() {
    try {
      await navigator.clipboard.writeText(list.join('\n'))
      setNotice(`Đã chép cả ${list.length} mã, bạn dán vào chỗ cất nhé.`)
    } catch {
      setNotice('Trình duyệt chưa cho chép. Bạn bấm Tải về hoặc ghi ra giấy giúp nhé.')
    }
  }

  function download() {
    const text = `Mã dự phòng APC Portal\r\nMỗi mã dùng được một lần khi bạn không có điện thoại.\r\n\r\n${list.join('\r\n')}\r\n`
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'ma-du-phong-apc.txt'
    link.click()
    URL.revokeObjectURL(url)
    setNotice('Đã tải tệp ma-du-phong-apc.txt về máy.')
  }

  return (
    <>
      <p className="mb-4 mt-1.5">
        Mỗi mã dùng được một lần. Bạn nên cất các mã này ở nơi khác với điện thoại, chẳng hạn ghi vào sổ hoặc giữ ảnh chụp trên máy khác. Khi rời trang này, bạn sẽ không xem lại được các mã nữa.
      </p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-2xl bg-ink px-[18px] py-4 font-code text-[17px] font-bold tracking-[0.5px] text-paper">
        {list.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" className={smallButton} onClick={download}>
          <Icon name="download" className="text-[20px]" />
          Tải về
        </button>
        <button type="button" className={smallButton} onClick={() => void copy()}>
          <Icon name="content_copy" className="text-[20px]" />
          Chép tất cả
        </button>
      </div>
      <p role="status" className="text-[15px] text-muted empty:hidden [&:not(:empty)]:mt-2">
        {notice}
      </p>
      <p className="mt-3 flex items-center gap-3 rounded-xl bg-apc-gold-pale px-4 py-2.5 font-bold">
        <Icon name="phonelink_erase" className="text-[24px] text-[#8A5B00]" />
        Nếu lỡ mất điện thoại, bạn dùng mã này để đăng nhập.
      </p>
      <label className="my-4 flex min-h-11 cursor-pointer items-center gap-3 font-bold">
        <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} className="size-6 shrink-0 accent-apc-blue" />
        Mình đã lưu mã ở chỗ an toàn
      </label>
      <Button
        type="button"
        className="w-full disabled:bg-[#DDE4EE] disabled:text-muted disabled:!opacity-100 disabled:shadow-none"
        disabled={!saved}
        onClick={() => setDone(true)}
      >
        Hoàn tất, vào Portal
      </Button>
    </>
  )
}
