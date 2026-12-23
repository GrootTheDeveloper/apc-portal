import { type ReactNode, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { fold, shortName } from '../../accounts/accountTypes'
import { careText, doneState, type FollowUps as FollowUpData, memberLine, type OpenFollowUp, openState, STATES, whyText } from './followUpText'
import { FollowUpDialog } from './FollowUpDialog'
import { markMessaged } from './markMessaged'

type Props = {
  canRecord: boolean
  self: string | undefined
  q: string
  departmentId: string
  state: string
  /** nút bỏ lọc khi không có ai khớp */
  resetAction: ReactNode
  /** vừa ghi gì đó: số đếm trên hàng tab cần tải lại */
  onChanged: () => void
}

function Dots({ recent }: { recent: OpenFollowUp['recent'] }) {
  if (recent.length === 0) return null
  return (
    <span role="img" aria-label={`${recent.length} buổi gần nhất: ${recent.map(({ present }) => (present ? 'có mặt' : 'vắng')).join(', ')}`} className="mb-1 flex gap-1">
      {recent.map(({ startAt, present }) => (
        <span key={startAt} className={present ? 'dot-present' : 'dot-absent'} />
      ))}
    </span>
  )
}

const Assignee = ({ person }: { person: OpenFollowUp['assignee'] }) =>
  person ? (
    <span className="flex items-center gap-2 font-bold">
      <PersonAvatar name={person.fullName} src={person.avatarUrl} size={28} />
      {shortName(person.fullName)}
    </span>
  ) : (
    <span className="text-muted">Chưa có ai</span>
  )

function State({ badge, className = '!text-ink', note }: { badge: string; className?: string; note: string }) {
  return (
    <>
      <span className={`admin-badge ${className}`}>{badge}</span>
      {note && <span className="mt-0.5 block text-muted">{note}</span>}
    </>
  )
}

/** Dòng thứ ba trên điện thoại: vì sao, hoặc bạn ấy đang ra sao khi đã có câu trả lời. */
function phoneLine(item: OpenFollowUp) {
  const { badge, note } = openState(item)
  return item.outcome ? [badge, note && note.charAt(0).toLowerCase() + note.slice(1)].filter(Boolean).join(', ') : whyText(item)
}

/** Các bạn cần hỏi thăm và các lượt đã xong, trong danh sách Trong CLB. Danh sách ngắn nên lọc ngay trên web. */
export function FollowUps({ canRecord, self, q, departmentId, state, resetAction, onChanged }: Props) {
  const toast = useToast()
  const followUps = useApi<FollowUpData>('/admin/follow-ups')
  const [openId, setOpenId] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  const needle = fold(q)
  const matches = (item: { fullName: string; studentId: string | null; department: { id: string } | null }) =>
    (!departmentId || item.department?.id === departmentId) && (!needle || fold(`${item.fullName} ${item.studentId ?? ''}`).includes(needle))
  const test = STATES.find(({ key }) => key === state)?.test
  const open = (followUps.data?.open ?? []).filter((item) => matches(item) && (!test || test(item)))
  const done = test ? [] : (followUps.data?.done ?? []).filter(matches)
  const filtered = !!q || !!departmentId || !!test
  const current = followUps.data?.open.find(({ id }) => id === openId)
  // Không ai tự ghi về mình.
  const recordable = (item: OpenFollowUp) => canRecord && item.id !== self
  const changed = () => {
    followUps.reload()
    onChanged()
  }

  const sending = useRef(false)
  async function messaged(item: OpenFollowUp) {
    // Bấm hai lần liền thì chỉ ghi một lần.
    if (!recordable(item) || sending.current) return
    sending.current = true
    await markMessaged(item.id, item.updatedAt, toast)
    sending.current = false
    changed()
  }

  return (
    <>
      <div className="mb-2 sm:hidden">
        <h2 className="font-display text-[26px] font-bold leading-tight">Cần hỏi thăm {open.length}</h2>
        {open.length > 0 && <p className="text-muted">Bấm vào tên để {canRecord ? 'ghi kết quả' : 'xem tin soạn sẵn'}</p>}
      </div>
      <AsyncState
        loading={followUps.loading}
        error={followUps.error}
        empty={open.length === 0 && done.length === 0}
        filtered={filtered}
        emptyText={filtered ? 'Không có bạn nào khớp bộ lọc' : 'Chưa có ai cần hỏi thăm'}
        emptyNote={filtered ? undefined : 'Bạn nào vắng 3 buổi liền sẽ tự hiện ở đây.'}
        emptyAction={filtered && resetAction}
        onRetry={followUps.reload}
      >
        {open.length === 0 ? (
          <p className="admin-note">{filtered ? 'Không có bạn nào đang cần hỏi thăm khớp bộ lọc.' : 'Hiện chưa có ai cần hỏi thăm. Bạn nào vắng 3 buổi liền sẽ tự hiện ở đây.'}</p>
        ) : (
          <section aria-label="Cần hỏi thăm" className="follow-table">
            <table className="admin-table">
              <thead className="max-sm:sr-only">
                <tr>
                  <th>Ai</th>
                  <th>Vì sao</th>
                  <th className="max-lg:hidden">Ai hỏi thăm</th>
                  <th>Lần nhắn và kết quả</th>
                </tr>
              </thead>
              <tbody>
                {open.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <PersonAvatar name={item.fullName} src={item.avatarUrl} size={42} />
                        <div className="min-w-0 flex-1">
                          <button type="button" className="row-link" onClick={() => setOpenId(item.id)}>
                            {item.fullName}
                          </button>
                          <p className="text-muted">{memberLine(item)}</p>
                          <p className="font-bold sm:hidden">{phoneLine(item)}</p>
                        </div>
                        <div className="relative z-[1] sm:hidden">
                          <ZaloButton phone={item.phoneNumber} text={careText(item)} onSent={() => void messaged(item)} />
                        </div>
                      </div>
                    </td>
                    <td className="max-sm:hidden">
                      <Dots recent={item.recent} />
                      <b className="block">{whyText(item)}</b>
                      {item.source === 'MANUAL' && item.reason && <span className="text-muted">{item.reason}</span>}
                    </td>
                    <td className="max-lg:hidden">
                      <Assignee person={item.assignee} />
                    </td>
                    <td className="max-sm:hidden">
                      <State {...openState(item)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[15px] text-muted max-sm:hidden">
          <p className="flex flex-wrap items-center gap-x-2">
            <span aria-hidden className="dot-present" /> 5 buổi gần nhất: có mặt <span aria-hidden className="dot-absent ml-1.5" /> vắng
          </p>
          <p className="flex items-center gap-1.5">
            <Icon name="visibility" className="text-[19px]" />
            Trưởng ban chỉ thấy các bạn thuộc ban của mình.
          </p>
        </div>
        {done.length > 0 && (
          <section aria-label="Đã hỏi thăm xong" className="mt-4">
            <h2 className="mb-2 font-display text-[20px] font-bold max-sm:hidden">Đã hỏi thăm xong</h2>
            <button type="button" className="inline-flex min-h-11 items-center gap-1.5 px-2 font-extrabold text-apc-blue sm:hidden" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
              <Icon name={showDone ? 'expand_less' : 'expand_more'} className="text-[22px]" />
              Đã hỏi thăm xong {done.length}
            </button>
            <div className={`follow-table ${showDone ? '' : 'max-sm:hidden'}`}>
              <table className="admin-table">
                {/* Hàng tên cột ẩn đi nên bề rộng đặt ở đây, để thẳng cột với bảng trên. */}
                <colgroup className="max-lg:hidden">
                  <col className="w-[31%]" />
                  <col className="w-[31%]" />
                </colgroup>
                <thead className="sr-only">
                  <tr>
                    <th>Ai</th>
                    <th>Vì sao</th>
                    <th className="max-lg:hidden">Ai hỏi thăm</th>
                    <th>Kết quả</th>
                  </tr>
                </thead>
                <tbody>
                  {done.map((item) => {
                    const result = doneState(item)
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            <PersonAvatar name={item.fullName} src={item.avatarUrl} size={36} />
                            <div className="min-w-0">
                              <Link className="row-link" to={`/admin/members/${item.id}`}>
                                {item.fullName}
                              </Link>
                              <p className="text-muted">{memberLine(item)}</p>
                              <p className="font-bold sm:hidden">
                                {result.badge}, {result.note.charAt(0).toLowerCase() + result.note.slice(1)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="max-sm:hidden">{item.source === 'MANUAL' ? `${shortName(item.markedBy)} đánh dấu` : 'Vắng 3 buổi liền'}</td>
                        <td className="max-lg:hidden">
                          <Assignee person={item.assignee} />
                        </td>
                        <td className="max-sm:hidden">
                          <State {...result} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </AsyncState>
      {current && <FollowUpDialog key={current.id} item={current} canRecord={recordable(current)} onClose={() => setOpenId(null)} onChanged={changed} />}
    </>
  )
}
