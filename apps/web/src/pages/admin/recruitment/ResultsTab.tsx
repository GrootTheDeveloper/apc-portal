import { Fragment, type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../components/ActionMenu'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FilterSelect } from '../../../components/FilterSelect'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDayMonth } from '../../../lib/format'
import { zaloLink } from '../../../lib/zalo'
import type { ApplicationListItem, RecruitmentRound } from '../../recruitment/types'
import { RoundStrip } from './applications/RoundStrip'
import { AccountPanel } from './AccountPanel'
import { cohortLabel, columnOf, departmentLabel, shortName } from './board'
import { DecisionDialog } from './DecisionDialog'
import { RecruitmentHead } from './RecruitmentHead'
import type { RecruitmentTabProps } from './recruitmentPath'
import { applicationPath, createMemberAccount, markNotified, type NewAccount } from './resultActions'
import { CorrectResultDialog, MessageDialog } from './ResultDialogs'
import { awaitingDecision, canOffer, type Decision, groupResults, momentLabel, names, nextStep, openSeats, resultLabel } from './results'

type Dialog =
  | { kind: 'decide'; people: ApplicationListItem[]; decision?: Decision }
  | { kind: 'result' | 'reminder' | 'mark' | 'correct'; app: ApplicationListItem }

/** Tab Báo kết quả: ai đã nhắn, ai đã trả lời, ai cần tạo tài khoản. */
export function ResultsTab({ round, list, reload }: RecruitmentTabProps) {
  const { user } = useAuth()
  const toast = useToast()
  const isBoard = hasRole(user, 'BOARD')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [accounts, setAccounts] = useState<Record<string, NewAccount & { sent: boolean }>>({})
  // Mật khẩu tạm chưa chép, chưa nhắn mà rời trang thì hỏi lại.
  useUnsaved(Object.values(accounts).some(({ sent }) => !sent))

  const groups = groupResults(list.items)
  const awaiting = awaitingDecision(list.items)
  const days = [...new Set(awaiting.map(({ interview }) => formatDayMonth(interview!.startAt)))]
  const seats = openSeats(list.items, round.targetCount)
  // Bạn đã chốt nhận mà chưa báo thì không còn ở nhóm dự bị nữa.
  const nextInLine = groups.WAITLIST[0]
  const due = round.replyDueAt && formatDayMonth(round.replyDueAt)
  const close = () => setDialog(null)
  const invite = (app: ApplicationListItem) => setDialog({ kind: 'decide', people: [app], decision: 'ACCEPT' })

  const rowProps = {
    round,
    isBoard,
    reload,
    onDialog: setDialog,
    invite: nextInLine && (() => invite(nextInLine)),
    onAccount: (id: string, account: NewAccount) => setAccounts((current) => ({ ...current, [id]: { ...account, sent: false } })),
  }
  const row = (app: ApplicationListItem, note: string | null, seatOpen = false) => {
    const account = accounts[app.id]
    return (
      <ResultRow key={app.id} app={app} note={note} seatOpen={seatOpen} justCreated={!!account} {...rowProps}>
        {account && (
          <AccountPanel
            account={account}
            name={app.applicantName}
            phone={app.phoneNumber}
            onSent={() => setAccounts((current) => ({ ...current, [app.id]: { ...account, sent: true } }))}
          />
        )}
      </ResultRow>
    )
  }

  return (
    <>
      <RecruitmentHead
        action={
          isBoard &&
          awaiting.length > 0 && (
            <Button onClick={() => setDialog({ kind: 'decide', people: awaiting })}>
              <Icon name="how_to_reg" className="text-[20px]" />
              Chốt kết quả
            </Button>
          )
        }
      />
      <RoundStrip round={round} accepted={list.items.filter((item) => columnOf(item) === 'accepted').length} wholeRound={list.wholeRound} canEdit={isBoard} />
      {(round.resultsBy || due) && (
        <p className="mb-3 font-bold text-muted">
          {round.resultsBy && `Tụi mình báo kết quả chậm nhất ${formatDayMonth(round.resultsBy)}${due ? ', các' : '.'}`}
          {due && `${round.resultsBy ? '' : 'Các'} bạn trả lời trước ${due}.`}
        </p>
      )}
      {awaiting.length > 0 && (
        <p className="admin-note admin-note-gold !mb-3 flex items-start gap-2 !rounded-[10px] !py-2.5 !font-normal !text-ink">
          <Icon name="hourglass_top" className="text-[20px] text-[#6b4700]" />
          <span>
            <b>
              Có {awaiting.length} bạn {days.length === 1 ? `phỏng vấn ngày ${days[0]}` : 'đã phỏng vấn'} chưa chốt kết quả:
            </b>{' '}
            {names(awaiting)}
          </span>
        </p>
      )}
      {list.total > list.items.length && (
        <p className="admin-note admin-note-gold">
          Đợt này có {list.total} đơn, bảng đang xét {list.items.length} đơn mới nhất. Đơn cũ hơn bạn mở ở tab Xét đơn, phần Tải danh sách nhé.
        </p>
      )}

      <AsyncState
        loading={false}
        empty={groups.ACCEPT.length + groups.WAITLIST.length + groups.REJECT.length === 0}
        emptyText="Chưa có bạn nào được chốt kết quả"
        emptyNote={isBoard ? 'Phỏng vấn xong, bạn chốt kết quả rồi quay lại đây để nhắn từng bạn nhé.' : 'Ban Chủ nhiệm chốt xong thì kết quả sẽ hiện ở đây.'}
      >
        <div className="result-panel">
          <AdminPanel>
            <div className="admin-scroll">
              <table className="admin-table result-table">
                <thead>
                  <tr>
                    <th>Bạn</th>
                    <th>Kết quả</th>
                    <th>Đã nhắn</th>
                    <th>Trả lời</th>
                    <th className="!text-right">Việc kế tiếp</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.ACCEPT.map((app) => row(app, cohortLabel(app.cohort), seats.includes(app)))}
                  {groups.WAITLIST.length > 0 && (
                    <GroupRow
                      title={`Dự bị ${groups.WAITLIST.length}`}
                      note={seats.length > 0 && `Hiện có ${seats.length} chỗ trống vì ${names(seats)} không tham gia.`}
                      action={
                        isBoard &&
                        seats.length > 0 && (
                          <Button variant="blue" onClick={() => invite(nextInLine!)}>
                            <Icon name="person_add" className="text-[20px]" />
                            Mời {shortName(nextInLine!.applicantName)} tham gia
                          </Button>
                        )
                      }
                    />
                  )}
                  {groups.WAITLIST.map((app, index) => {
                    const department = app.decidedDepartment ?? app.desiredDepartment
                    return row(app, department ? `${departmentLabel(department)}, thứ ${index + 1}` : `Thứ ${index + 1}`)
                  })}
                  {groups.REJECT.length > 0 && <GroupRow title={`Không nhận ${groups.REJECT.length}`} />}
                  {groups.REJECT.map((app) => row(app, cohortLabel(app.cohort)))}
                </tbody>
              </table>
            </div>
          </AdminPanel>
        </div>
        {isBoard && (
          <p className="mt-2.5 text-muted">
            <Icon name="lock" className="mr-1.5 align-[-4px] text-[19px]" />
            Nhắn rồi thì kết quả sẽ khóa lại, nếu báo nhầm bạn bấm ba chấm để sửa.
            {due && (
              <>
                {' '}
                Qua {due} mà bạn ấy chưa trả lời sẽ hiện <span className="admin-badge admin-badge-red mx-1">Quá hạn</span> và nút mời bạn dự bị.
              </>
            )}
          </p>
        )}
      </AsyncState>

      {dialog?.kind === 'decide' && (
        <DecisionDialog
          round={round}
          applications={dialog.people}
          decision={dialog.decision}
          onDone={() => {
            toast(dialog.people.length === 1 ? `Đã ghi kết quả của ${dialog.people[0]!.applicantName}` : `Đã ghi kết quả ${dialog.people.length} bạn`)
            reload()
          }}
          onClose={close}
          onReload={reload}
        />
      )}
      {(dialog?.kind === 'result' || dialog?.kind === 'reminder') && <MessageDialog roundId={round.id} app={dialog.app} kind={dialog.kind} onReload={reload} onClose={close} />}
      {dialog?.kind === 'correct' && <CorrectResultDialog round={round} app={dialog.app} onReload={reload} onClose={close} />}
      <ConfirmDialog
        open={dialog?.kind === 'mark'}
        title={dialog?.kind === 'mark' ? `Đánh dấu đã báo cho ${dialog.app.applicantName}?` : ''}
        description={dialog?.kind === 'mark' ? `Kết quả ${resultLabel(dialog.app)} sẽ khóa lại, và bạn ấy nhận thêm một email báo kết quả.` : ''}
        confirmLabel="Đánh dấu đã báo"
        reason="none"
        onConfirm={async () => {
          if (dialog?.kind !== 'mark') return
          await markNotified(round.id, dialog.app)
          reload()
        }}
        onClose={close}
        onReload={reload}
      />
    </>
  )
}

function GroupRow({ title, note, action }: { title: string; note?: ReactNode; action?: ReactNode }) {
  return (
    <tr className="group-row">
      <td colSpan={5}>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <h2 className="font-display text-[17px] font-bold">{title}</h2>
          {note && <p className="text-muted">{note}</p>}
          {action && <div className="ml-auto">{action}</div>}
        </div>
      </td>
    </tr>
  )
}

const REPLY_TONES = { JOIN: '!bg-apc-blue !text-paper', DECLINE: '!bg-apc-red-pale !text-apc-red-deep', none: '!bg-apc-gold-pale !text-[#6b4700]' }
const ROW_SELECT = 'md:!min-h-[38px] !rounded-lg !pl-3 !pr-2 md:[&>select]:!min-h-[38px] [&>select]:[field-sizing:content]'

type ResultRowProps = {
  round: RecruitmentRound
  app: ApplicationListItem
  /** dòng nhỏ dưới tên */
  note: string | null
  isBoard: boolean
  /** bạn này từ chối và chỗ còn trống */
  seatOpen: boolean
  justCreated: boolean
  /** mời bạn dự bị đầu tiên */
  invite: (() => void) | undefined
  reload: () => void
  onDialog: (dialog: Dialog) => void
  onAccount: (applicationId: string, account: NewAccount) => void
  /** phần mở ra ngay dưới dòng */
  children: ReactNode
}

function ResultRow({ round, app, note, isBoard, seatOpen, justCreated, invite, reload, onDialog, onAccount, children }: ResultRowProps) {
  /** giá trị vừa chọn, hiện trong lúc chờ máy chủ */
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const step = nextStep(app, round.replyDueAt)
  const path = applicationPath(round.id, app.id)
  const profile = `/admin/members/${app.convertedUserId}`
  const busy = saving !== null

  async function run(value: string, work: () => Promise<unknown>) {
    if (busy) return
    setSaving(value)
    setError(null)
    try {
      await work()
      reload()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.'))
    } finally {
      setSaving(null)
    }
  }

  function changeResult(value: string) {
    const [decision, departmentId = ''] = value.split(':') as [Decision, string?]
    // Nhận mà đợt chưa có ngày hẹn hợp lệ thì phải chọn ngày trong hộp chốt.
    if (decision === 'ACCEPT' && !canOffer(round)) return onDialog({ kind: 'decide', people: [app], decision })
    void run(value, () =>
      api(`/admin/recruitment/${round.id}/decisions`, { body: { items: [{ applicationId: app.id, updatedAt: app.updatedAt, decision, departmentId: departmentId || null }] } }),
    )
  }

  function notify() {
    if (app.decision === 'ACCEPT' && !canOffer(round)) onDialog({ kind: 'decide', people: [app], decision: 'ACCEPT' })
    else onDialog({ kind: 'result', app })
  }

  const createAccount = () =>
    run('', async () => {
      const account = await createMemberAccount(round.id, app.id)
      if (account) onAccount(app.id, account)
    })

  const current = app.decision === 'ACCEPT' ? `ACCEPT:${app.decidedDepartment?.id ?? ''}` : app.decision!
  const fromList = round.departments.some(({ id }) => id === app.decidedDepartment?.id)
  const existingUserId = typeof error?.data?.existingUserId === 'string' ? error.data.existingUserId : null

  const actions: ActionItem[] = !app.resultNotifiedAt
    ? [
        { label: 'Đổi kết quả', icon: 'edit', onClick: () => onDialog({ kind: 'decide', people: [app] }) },
        { label: 'Đánh dấu đã báo', icon: 'check', onClick: () => onDialog({ kind: 'mark', app }) },
      ]
    : app.convertedUserId
      ? [
          { label: 'Mở hồ sơ thành viên', icon: 'person', to: profile },
          { label: 'Cấp lại mật khẩu tạm', icon: 'key', to: `/admin/accounts/${app.convertedUserId}` },
        ]
      : [
          ...(app.decision === 'WAITLIST' ? [{ label: 'Mời bạn ấy tham gia', icon: 'person_add', onClick: () => onDialog({ kind: 'decide', people: [app], decision: 'ACCEPT' }) }] : []),
          ...(step === 'overdue' ? [{ label: 'Nhắc trả lời', icon: 'chat', onClick: () => onDialog({ kind: 'reminder', app }) }] : []),
          { label: 'Nhắn lại kết quả', icon: 'forum', onClick: () => onDialog({ kind: 'result', app }) },
          { label: 'Sửa kết quả đã báo', icon: 'edit', onClick: () => onDialog({ kind: 'correct', app }) },
        ]

  const replyLabel = app.offerReply === 'JOIN' ? 'Đồng ý' : app.offerReply === 'DECLINE' ? 'Không tham gia' : step === 'overdue' ? 'Quá hạn' : 'Chưa trả lời'
  const replyTone = app.offerReply ? REPLY_TONES[app.offerReply] : step === 'overdue' ? REPLY_TONES.DECLINE : REPLY_TONES.none
  const offered = !!app.resultNotifiedAt && app.decision === 'ACCEPT'
  const extra = children || error

  return (
    <Fragment>
      <tr className={extra ? 'has-extra' : ''}>
        <td>
          <div className="flex items-center gap-2.5">
            <PersonAvatar name={app.applicantName} size={36} />
            <div className="min-w-0 leading-snug">
              <Link to={path} className="tap !text-ink [overflow-wrap:anywhere]">
                {app.applicantName}
              </Link>
              {note && <p className="text-[14.5px] text-muted max-md:hidden">{note}</p>}
              <p className="text-[14.5px] text-muted md:hidden">{app.decision === 'WAITLIST' ? note : resultLabel(app)}</p>
            </div>
          </div>
        </td>
        <td className="max-md:!hidden">
          {isBoard && !app.resultNotifiedAt ? (
            <FilterSelect
              label={`Kết quả của ${app.applicantName}`}
              value={saving || current}
              disabled={busy}
              onChange={changeResult}
              className={`${ROW_SELECT} !bg-paper !text-ink shadow-[inset_0_0_0_1.5px_var(--edge)]`}
            >
              {/* Đơn chưa ai mở ra xem thì chỉ có thể không nhận. */}
              {app.status !== 'NEW' && (
                <>
                  {app.decision === 'ACCEPT' && !fromList && <option value={current}>{resultLabel(app)}</option>}
                  {round.departments.map((department) => (
                    <option key={department.id} value={`ACCEPT:${department.id}`}>
                      Nhận, {departmentLabel(department)}
                    </option>
                  ))}
                  <option value="WAITLIST">Dự bị</option>
                </>
              )}
              <option value="REJECT">Không nhận</option>
            </FilterSelect>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-bold">
              {app.resultNotifiedAt && <Icon name="lock" className="text-[18px] text-[#8093ad]" />}
              {resultLabel(app)}
            </span>
          )}
        </td>
        <td className={offered ? 'max-md:!hidden' : ''}>
          {app.resultNotifiedAt ? (
            <div className="leading-snug">
              <b className="block">{app.resultNotifiedBy ? shortName(app.resultNotifiedBy.fullName) : 'Đã nhắn'}</b>
              <span className="text-[14.5px] text-muted">{momentLabel(app.resultNotifiedAt)}</span>
            </div>
          ) : (
            <div className="grid justify-items-start">
              <span className="admin-badge max-md:!bg-paper">Chưa nhắn</span>
              {isBoard && (
                <button type="button" className="min-h-6 text-[14.5px] font-bold text-apc-blue underline underline-offset-2 max-md:hidden" onClick={() => onDialog({ kind: 'mark', app })}>
                  Đánh dấu đã báo<span className="sr-only"> cho {app.applicantName}</span>
                </button>
              )}
            </div>
          )}
        </td>
        <td className={offered ? '' : 'max-md:!hidden'}>
          {offered && (
            <div className="grid justify-items-start leading-snug">
              {isBoard && !app.convertedUserId ? (
                <FilterSelect
                  label={`Trả lời của ${app.applicantName}`}
                  value={saving ?? app.offerReply ?? ''}
                  disabled={busy}
                  className={`${ROW_SELECT} ${replyTone} [&_option]:!text-ink`}
                  onChange={(reply) => void run(reply, () => api(`${path}/reply`, { body: { reply: reply || null, updatedAt: app.updatedAt } }))}
                >
                  <option value="">{app.offerReply ? 'Chưa trả lời' : replyLabel}</option>
                  <option value="JOIN">Đồng ý</option>
                  <option value="DECLINE">Không tham gia</option>
                </FilterSelect>
              ) : (
                <span className={`admin-badge ${replyTone}`}>{replyLabel}</span>
              )}
              {app.offerRepliedAt && (
                <span className="text-[14.5px] text-muted">
                  {app.offerRepliedBy ? `${shortName(app.offerRepliedBy.fullName)} ghi` : 'Bạn ấy tự bấm'}, {formatDayMonth(app.offerRepliedAt)}
                </span>
              )}
            </div>
          )}
        </td>
        <td>
          <div className="flex items-center justify-end gap-2">
            {step === 'message' &&
              (isBoard ? (
                <Button variant="blue" onClick={notify}>
                  <Icon name={zaloLink(app.phoneNumber) ? 'chat' : 'mail'} className="text-[20px]" />
                  {zaloLink(app.phoneNumber) ? 'Nhắn Zalo' : 'Gửi email'}
                  <span className="sr-only"> cho {app.applicantName}</span>
                </Button>
              ) : (
                <span className="text-muted">Chờ báo kết quả</span>
              ))}
            {step === 'account' &&
              (isBoard ? (
                <Button variant="blue" disabled={busy} onClick={() => void createAccount()}>
                  <Icon name="key" className="text-[20px]" />
                  {saving === '' ? 'Đang tạo…' : 'Tạo tài khoản'}
                  <span className="sr-only"> cho {app.applicantName}</span>
                </Button>
              ) : (
                <span className="text-muted">Chờ tạo tài khoản</span>
              ))}
            {(step === 'remind' || (step === 'overdue' && !invite)) &&
              (isBoard ? (
                <Button variant="outline" onClick={() => onDialog({ kind: 'reminder', app })}>
                  <Icon name="chat" className="text-[20px]" />
                  Nhắc qua {zaloLink(app.phoneNumber) ? 'Zalo' : 'email'}
                  <span className="sr-only"> cho {app.applicantName}</span>
                </Button>
              ) : (
                <span className="text-muted">Chờ bạn ấy trả lời</span>
              ))}
            {step === 'overdue' && invite && isBoard && <InviteButton onClick={invite} />}
            {step === 'declined' &&
              (seatOpen && invite ? (
                <>
                  <Finished className={isBoard ? 'max-md:hidden' : ''}>Nhường chỗ cho bạn dự bị</Finished>
                  {isBoard && <InviteButton className="md:hidden" onClick={invite} />}
                </>
              ) : (
                <Finished>Đã ghi trả lời</Finished>
              ))}
            {step === 'hasAccount' && <Finished>{justCreated ? 'Vừa tạo tài khoản' : 'Đã có tài khoản'}</Finished>}
            {step === 'done' && <Finished>Đã báo</Finished>}
            {isBoard && (
              <div className={`result-menu ${app.resultNotifiedAt ? '' : 'md:invisible'}`}>
                <ActionMenu compact label={`Việc khác với ${app.applicantName}`} items={actions} />
              </div>
            )}
          </div>
        </td>
      </tr>
      {extra && (
        <tr className="extra-row">
          <td colSpan={5}>
            {error && (
              <div role="alert" className="admin-note admin-note-red !mb-1 flex flex-wrap items-center gap-2">
                <p className="flex-1">
                  {error.message}{' '}
                  {existingUserId && (
                    <Link to={`/admin/members/${existingUserId}`} className="!text-inherit underline">
                      Mở hồ sơ của bạn đó
                    </Link>
                  )}
                </p>
                {error.status === 409 && !existingUserId && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setError(null)
                      reload()
                    }}
                  >
                    Tải lại
                  </Button>
                )}
              </div>
            )}
            {children}
          </td>
        </tr>
      )}
    </Fragment>
  )
}

function Finished({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-muted ${className}`}>
      <Icon name="check" className="text-[18px] text-apc-blue" />
      {children}
    </span>
  )
}

function InviteButton({ className = '', onClick }: { className?: string; onClick: () => void }) {
  return (
    <Button variant="outline" className={className} onClick={onClick}>
      <Icon name="person_add" className="text-[20px]" />
      Mời bạn dự bị
    </Button>
  )
}
