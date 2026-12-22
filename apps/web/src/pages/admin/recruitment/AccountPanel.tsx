import { useState } from 'react'

import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { ZaloButton } from '../../../components/ZaloButton'
import { copyText, zaloLink } from '../../../lib/zalo'
import { shortName } from './board'
import type { NewAccount } from './resultActions'

/** Mở ngay dưới dòng của bạn vừa có tài khoản: email, mật khẩu tạm và tin soạn sẵn. */
export function AccountPanel({ account, name, phone, onSent }: { account: NewAccount; name: string; phone: string | null; onSent: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null)

  async function copy() {
    const done = await copyText(account.text)
    setCopied(done)
    if (done) onSent()
  }

  return (
    <div role="status" className="grid gap-3 pb-1.5 md:ml-[46px] md:grid-cols-[272px_minmax(0,1fr)]">
      <div className="rounded-xl bg-paper p-3.5">
        <p className="mb-2 flex items-center gap-2 font-extrabold">
          <Icon name="check_circle" className="text-[20px] text-apc-blue" />
          Đã tạo tài khoản
        </p>
        <dl className="[&_dd]:mb-2 [&_dd]:select-all [&_dd]:font-code [&_dd]:text-[16px] [&_dd]:font-bold [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-[14px] [&_dt]:font-bold [&_dt]:text-muted">
          <dt>Email</dt>
          <dd>{account.email}</dd>
          <dt>Mật khẩu tạm, dùng trong 72 giờ</dt>
          <dd>{account.password}</dd>
        </dl>
        <p className="text-[14px] text-muted">Mật khẩu chỉ hiện một lần. Nếu lỡ đóng, bạn vẫn cấp lại được.</p>
      </div>
      <div className="rounded-xl bg-paper p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold">Tin nhắn cho {shortName(name)}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void copy()}>
              <Icon name={copied ? 'check' : 'content_copy'} className="text-[20px]" />
              {copied ? 'Đã chép tin' : 'Chép tin'}
            </Button>
            <ZaloButton phone={phone} text={account.text} onSent={onSent} />
          </div>
        </div>
        <p className="select-all whitespace-pre-line [overflow-wrap:anywhere]">{account.text}</p>
        {copied === false && <p className="mt-2 font-bold">Trình duyệt chưa cho chép tự động, bạn bấm vào tin ở trên rồi chép tay nhé.</p>}
        {!zaloLink(phone) && <p className="mt-2 text-[15px] text-muted">Bạn ấy chưa có số Zalo đúng dạng, bạn chép tin rồi gửi riêng cho bạn ấy nhé.</p>}
      </div>
    </div>
  )
}
