import { type ReactNode, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../../components/ActionMenu'
import { ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { api } from '../../../../lib/api'
import { formatDate } from '../../../../lib/format'
import { copyText } from '../../../../lib/zalo'
import { shortName, vnDate } from '../../accounts/accountTypes'
import { phoneText } from '../../../portal/members/types'
import { ContactForm } from './ContactForm'
import { type ContactDetail, inviteText, keeperLine, personLine, recentDay, recentTitle } from './contactText'
import { InviteButton, ReachButton } from './ReachButton'

function CopyRow({ label, value, shown = value }: { label: string; value: string | null; /** cách viết trên màn, khi khác giá trị được chép */ shown?: string | null }) {
  const toast = useToast()
  return (
    <div className="flex min-h-[45px] items-center gap-3 border-b border-[#d5dde8]">
      <dt className="w-[86px] shrink-0 text-muted max-sm:w-[62px]">{label}</dt>
      <dd className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2">
        {value ? <b className="[overflow-wrap:anywhere]">{shown}</b> : <span className="text-muted">Chưa có</span>}
        {value && (
          <Button variant="text" className="ml-auto shrink-0 max-sm:!px-1" onClick={async () => toast((await copyText(value)) ? `Đã chép ${label.toLowerCase()}` : 'Trình duyệt chưa cho chép, bạn bôi đen rồi chép tay giúp nhé.')}>
            <Icon name="content_copy" className="text-[20px]" />
            Sao chép<span className="sr-only"> {label.toLowerCase()}</span>
          </Button>
        )}
      </dd>
    </div>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-4">
    <h2 className="mb-1 font-extrabold">{title}</h2>
    {children}
  </section>
)

type Asking = 'stop' | 'resume' | 'consent' | null

function ContactBox({ person, onEdit, onReload }: { person: ContactDetail; onEdit: () => void; onReload: () => void }) {
  const toast = useToast()
  const [asking, setAsking] = useState<Asking>(null)
  const [askedOn, setAskedOn] = useState(() => vnDate(new Date()))
  const { doNotContact, openRound, groups } = person
  const path = `/admin/contacts/${encodeURIComponent(person.id)}`
  const inviting = person.canInvite && !groups.includes('ALUMNI') && !groups.includes('PARTNER')
  const onlyPartner = groups.length === 1 && groups[0] === 'PARTNER'

  async function send(action: 'stop-contact' | 'consent', body: object, done: string) {
    await api(`${path}/${action}`, { body })
    toast(done)
    onReload()
  }

  const items: ActionItem[] = [
    ...(person.certificateCode ? [{ label: 'Tải giấy xác nhận', icon: 'download', to: `/certificates/${person.certificateCode}` }] : []),
    ...(onlyPartner ? [] : [{ label: 'Gộp với người khác', icon: 'merge', to: `/admin/members/contacts/${person.id}/merge` }]),
    { label: 'Sửa liên hệ', icon: 'edit', onClick: onEdit },
    // Có tài khoản thì bạn ấy tự trả lời ở Quyền riêng tư.
    ...(!person.keepsContact && !person.userId && !doNotContact && !onlyPartner ? [{ label: 'Bạn ấy đồng ý giữ liên hệ', icon: 'how_to_reg', onClick: () => setAsking('consent') }] : []),
    doNotContact ? { label: 'Cho liên hệ lại', icon: 'undo', onClick: () => setAsking('resume') } : { label: 'Không liên hệ', icon: 'do_not_disturb_on', danger: true, onClick: () => setAsking('stop') },
  ]

  return (
    <>
      <div className="flex items-center gap-3">
        <PersonAvatar name={person.fullName} src={person.avatarUrl} size={56} />
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="admin-title">{person.fullName}</h1>
          <p className="text-muted">{personLine(person)}</p>
        </div>
        <ActionMenu compact label={`Việc khác với ${person.fullName}`} items={items} />
      </div>

      {doNotContact ? (
        <p className="admin-note mt-3 !mb-0 flex gap-2.5">
          <Icon name="do_not_disturb_on" className="text-[21px]" />
          Bạn ấy đã nhờ CLB đừng liên hệ, nên tụi mình cất số Zalo và email đi rồi.
        </p>
      ) : (
        <dl className="mt-2">
          <CopyRow label="Số Zalo" value={person.phoneNumber} shown={person.phoneNumber && phoneText(person.phoneNumber)} />
          <CopyRow label="Email" value={person.email} />
        </dl>
      )}

      <Section title="Gần đây">
        {person.recent.length === 0 ? (
          <p className="text-muted">Tụi mình chưa ghi lần góp mặt nào.</p>
        ) : (
          <ul>
            {person.recent.map((item) => (
              <li key={`${item.kind}-${item.id}`} className="flex items-baseline justify-between gap-3 border-b border-[#d5dde8] py-[7px]">
                <span className="min-w-0">{recentTitle(item)}</span>
                <span className="shrink-0 text-muted">{recentDay(item)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {inviting && openRound && (
        <Section title="Tin mời">
          <p className="rounded-[10px] bg-soft px-3.5 py-2.5 [overflow-wrap:anywhere]">{inviteText(person.fullName, openRound)}</p>
          <p className="mt-1 text-[15px] text-muted">Khi bạn bấm Mời nộp đơn, web sẽ mở {person.phoneNumber ? 'Zalo với tin mời đã chép sẵn để bạn dán' : 'email với tin mời viết sẵn'}, đồng thời ghi bạn ấy là Đã mời.</p>
        </Section>
      )}
      {inviting && !openRound && <p className="mt-3 text-muted">Hiện chưa có đợt tuyển nào đang nhận đơn, nên tụi mình tạm khóa nút Mời nộp đơn.</p>}
      {groups.includes('GUEST') && !person.userId && !person.keepsContact && !doNotContact && !person.application && (
        <p className="mt-3 text-muted">Bạn ấy chưa trả lời về việc giữ liên hệ. Bạn nhắn hỏi trước nhé, khi bạn ấy đồng ý thì tụi mình mới mời nộp đơn được.</p>
      )}

      {groups.includes('PARTNER') && !groups.includes('ALUMNI')
        ? (person.note || person.keeper) && (
            <Section title="Ghi chú chung">
              {person.note && <p className="whitespace-pre-line rounded-[10px] bg-soft px-3.5 py-2.5">{person.note}</p>}
              {person.keeper && (
                <p className="mt-1 text-[15px] text-muted">
                  {shortName(person.keeper.fullName)} giữ liên lạc{person.updatedAt && `, ghi nhận ngày ${formatDate(person.updatedAt).slice(0, 5)}`}.
                </p>
              )}
            </Section>
          )
        : keeperLine(person) && <p className="mt-3 whitespace-pre-line text-[15px] text-muted">{keeperLine(person)}</p>}
      {person.merged && (
        <p className="mt-3 text-[15px] text-muted">
          Hồ sơ này đã gộp với {person.merged.fullName}.{' '}
          <Link className="font-bold text-apc-blue hover:underline" to={`/admin/members/contacts/${person.id}/merge?done=1`}>
            Xem lại hoặc tách ra
          </Link>
        </p>
      )}

      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
        {person.application ? (
          <Link className={buttonClass('blue')} to={`/admin/recruitment/${person.application.roundId}/applications/${person.application.id}`}>
            <Icon name="description" className="text-[20px]" />
            Xem đơn
          </Link>
        ) : inviting ? (
          <InviteButton person={person} round={openRound} onInvited={onReload} />
        ) : (
          <ReachButton person={person} />
        )}
      </div>

      <ConfirmDialog
        open={asking === 'stop'}
        danger
        title={`Không liên hệ với ${person.fullName}?`}
        description="Tụi mình sẽ cất số Zalo và email, và mọi nút nhắn tới bạn ấy sẽ biến mất. Lịch sử tham gia vẫn được giữ, và bạn có thể cho liên hệ lại khi bạn ấy đổi ý."
        confirmLabel="Không liên hệ"
        reason="none"
        onConfirm={() => send('stop-contact', { stop: true }, 'Đã ghi là Không liên hệ')}
        onClose={() => setAsking(null)}
        onReload={onReload}
      />
      <ConfirmDialog
        open={asking === 'resume'}
        title={`Cho liên hệ lại với ${person.fullName}?`}
        description="Bạn chọn mục này khi bạn ấy đã nói là CLB có thể nhắn lại nhé. Số Zalo và email sẽ hiện lại như trước."
        confirmLabel="Cho liên hệ lại"
        reasonLabel="Bạn ấy nói gì, qua đâu"
        onConfirm={({ reason }) => send('stop-contact', { stop: false, reason }, 'Đã cho liên hệ lại')}
        onClose={() => setAsking(null)}
        onReload={onReload}
      />
      <ConfirmDialog
        open={asking === 'consent'}
        title={`${person.fullName} đồng ý giữ liên hệ?`}
        description={
          <div className="grid gap-3">
            <p>Bạn ghi lại khi bạn ấy đã trả lời qua Zalo là đồng ý cho CLB giữ số Zalo và email để rủ về chơi nhé. Tên bạn sẽ được ghi kèm là người đã hỏi.</p>
            <label className={labelClass}>
              Bạn ấy trả lời ngày nào
              <input type="date" className={inputClass} value={askedOn} max={vnDate(new Date())} onChange={(event) => setAskedOn(event.target.value)} />
            </label>
          </div>
        }
        confirmLabel="Ghi đồng ý"
        reason="none"
        onConfirm={() => send('consent', { askedOn }, 'Đã ghi là bạn ấy đồng ý')}
        onClose={() => setAsking(null)}
        onReload={onReload}
      />
    </>
  )
}

/** Hộp của một người quanh CLB: liên hệ, những lần góp mặt gần đây, và các việc làm được. */
export function ContactDetailPage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const contact = useApi<ContactDetail>(`/admin/contacts/${encodeURIComponent(id)}`)
  const [editing, setEditing] = useState(false)
  const person = contact.data
  const close = () => setEditing(false)
  return (
    <main className={editing ? undefined : 'person-box'}>
      {/* Form dựng từ `person`: đang tải bản mới thì chờ, để chữ gõ trong lúc đó không bị mất. */}
      <AsyncState loading={contact.loading || (editing && contact.refreshing)} error={contact.error} empty={false} skeleton="record" onRetry={contact.reload}>
        {person &&
          (editing ? (
            <>
              <ModalTitle>Sửa liên hệ</ModalTitle>
              <ContactForm
                key={person.updatedAt}
                person={person}
                onBack={close}
                onReload={contact.reload}
                onSaved={() => {
                  close()
                  contact.reload()
                  toast('Đã lưu liên hệ')
                }}
              />
            </>
          ) : (
            <>
              <ModalTitle>{person.groups.includes('ALUMNI') ? 'Cựu thành viên' : person.groups.includes('PARTNER') ? 'Diễn giả, đối tác' : 'Khách quen'}</ModalTitle>
              <ContactBox person={person} onEdit={() => setEditing(true)} onReload={contact.reload} />
            </>
          ))}
      </AsyncState>
    </main>
  )
}
