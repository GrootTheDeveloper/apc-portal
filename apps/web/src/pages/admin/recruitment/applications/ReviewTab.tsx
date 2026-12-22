import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../../components/ActionMenu'
import { AdminModal } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { FilterSelect } from '../../../../components/FilterSelect'
import { Icon } from '../../../../components/Icon'
import { SearchField } from '../../../../components/SearchField'
import { SelectBar } from '../../../../components/SelectBar'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useSelection } from '../../../../hooks/useSelection'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import type { RecruitmentInvite } from '../../../recruitment/types'
import { applicationSummary, columnLinkClass, columnOf, type ColumnKey, COLUMNS, dayLabel, departmentLabel, matches } from '../board'
import { DecisionDialog } from '../DecisionDialog'
import { ImportDialog } from '../import/ImportDialog'
import { InviteDialog } from '../InviteDialog'
import { invitableDepartments, isAccepting } from '../inviteText'
import { OldRoundDialog } from '../OldRoundDialog'
import { roundDialogLink } from '../questions'
import { RecruitmentHead } from '../RecruitmentHead'
import { recruitmentPath, type RecruitmentTabProps } from '../recruitmentPath'
import { ScheduleDialog } from '../ScheduleDialog'
import { ApplicationCard, Column, InviteCard } from './ReviewColumn'
import { RoundStrip } from './RoundStrip'

type Dialog = 'schedule' | 'reject' | 'decide' | 'withdrawn' | 'import' | 'invite' | 'old'

/** Tab Xét đơn: đơn của đợt chia bốn cột theo bước đang ở. */
export function ReviewTab({ round, list, reload }: RecruitmentTabProps) {
  const { user } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<ColumnKey | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(round.importedStats ? 'old' : null)
  const [openInvite, setOpenInvite] = useState<RecruitmentInvite>()
  const [exportError, setExportError] = useState<string | null>(null)
  const isBoard = hasRole(user, 'BOARD')
  const invites = useApi<{ items: RecruitmentInvite[] }>(round.status === 'OPEN' ? `/admin/recruitment/${round.id}/invites` : null)
  const departmentId = list.wholeRound ? (params.get('dept') ?? '') : ''
  const filtered = query !== '' || departmentId !== ''

  const found = list.items.filter((item) => (!departmentId || item.desiredDepartmentId === departmentId) && matches(item, query))
  // Bạn được mời mà chưa điền đơn đứng đầu cột Phỏng vấn.
  const invited = (invites.data?.items ?? []).filter((item) => (!departmentId || item.department?.id === departmentId) && matches({ applicantName: item.fullName, studentId: '' }, query))
  const columns = COLUMNS.map((column) => ({ ...column, items: found.filter((item) => columnOf(item) === column.key), invited: column.key === 'interview' ? invited : [] }))
  const onBoard = columns.flatMap(({ items }) => items)
  const accepted = list.total === 0 && round.importedStats ? round.importedStats.accepted : list.items.filter((item) => columnOf(item) === 'accepted').length
  const withdrawn = list.items.filter((item) => item.status === 'WITHDRAWN')
  // Điện thoại chỉ hiện một cột.
  const current = columns.find(({ key }) => key === picked) ?? columns.find((column) => column.items.length + column.invited.length > 0) ?? columns[0]!

  // Chốt kết quả là việc của Ban Chủ nhiệm, nên người khác không cần đánh dấu ở cột Phỏng vấn.
  const canSelect = (key: ColumnKey) => key === 'new' || key === 'reviewing' || (key === 'interview' && isBoard)
  const selection = useSelection(columns.flatMap(({ key, items }) => (canSelect(key) ? items.map(({ id }) => id) : [])))
  const chosen = onBoard.filter(({ id }) => selection.has(id))
  const interviews = chosen.filter((item) => columnOf(item) === 'interview')
  const mixed = interviews.length > 0 && interviews.length < chosen.length
  const allMet = interviews.length > 0 && interviews.every(({ interview }) => interview?.status === 'SCHEDULED' && new Date(interview.startAt) < new Date())

  function done(failed: string[]) {
    selection.set(failed)
    reload()
  }
  function reloadAll() {
    invites.reload()
    reload()
  }
  function invite(item?: RecruitmentInvite) {
    setOpenInvite(item)
    setDialog('invite')
  }

  async function download() {
    setExportError(null)
    try {
      const file = await api<{ id: string; filename: string }>(`/admin/recruitment/${round.id}/applications/export`, {
        body: { ...(departmentId ? { departmentId } : {}), ...(query ? { search: query } : {}) },
      })
      const link = document.createElement('a')
      link.href = `/api/portal/exports/${encodeURIComponent(file.id)}/download`
      link.download = file.filename
      link.click()
      toast('Đã tải danh sách')
    } catch (error) {
      setExportError(error instanceof ApiError ? error.message : 'Tụi mình chưa tải được danh sách. Bạn thử lại giúp nhé.')
    }
  }

  const accepting = isAccepting(round)
  const canInvite = accepting && invitableDepartments(round, user, list.wholeRound).length > 0
  const actions: ActionItem[] = [
    ...(isBoard && round.importedStats ? [{ label: 'Xem số liệu đợt cũ', icon: 'bar_chart', onClick: () => setDialog('old') }] : []),
    ...(isBoard && round.status !== 'ARCHIVED' ? [{ label: 'Nhập đơn từ tệp', icon: 'upload_file', onClick: () => setDialog('import') }] : []),
    { label: 'Tải danh sách', icon: 'download', onClick: () => void download() },
    ...(withdrawn.length > 0 ? [{ label: `Đơn đã rút (${withdrawn.length})`, icon: 'undo', onClick: () => setDialog('withdrawn') }] : []),
    ...(isBoard ? [{ label: 'Sửa câu hỏi', icon: 'quiz', to: `/admin/recruitment/${round.id}/questions` }] : []),
    ...(isBoard && accepting ? [{ label: 'Nhắn các bạn đang chờ', icon: 'hourglass_top', to: roundDialogLink(round.id, 'waiting', params) }] : []),
    ...(isBoard && round.status !== 'OPEN' ? [{ label: 'Mở đợt tuyển mới', icon: 'add', to: roundDialogLink('new', null, params) }] : []),
  ]
  const menu = (items: ActionItem[]) => <ActionMenu compact label="Việc khác với đợt tuyển" items={items} />
  const moveProps = { roundId: round.id, applications: chosen, onDone: done, onClose: () => setDialog(null), onReload: reload }

  return (
    <>
      <RecruitmentHead
        extra={
          <>
            {menu(actions)}
            {canInvite && (
              <Button variant="outline" onClick={() => invite()}>
                <Icon name="person_add" className="text-[20px]" />
                Mời phỏng vấn
              </Button>
            )}
          </>
        }
      />
      <div className="mb-3 flex items-center gap-2 md:hidden">
        <div className="min-w-0 flex-1 [&_label]:w-full [&_select]:flex-1">
          <FilterSelect label="Bước của đơn" value={current.key} onChange={(key) => setPicked(key as ColumnKey)}>
            {columns.map((column) => (
              <option key={column.key} value={column.key}>
                {column.label} {column.items.length + column.invited.length}
              </option>
            ))}
          </FilterSelect>
        </div>
        {menu(canInvite ? [{ label: 'Mời phỏng vấn', icon: 'person_add', onClick: () => invite() }, ...actions] : actions)}
      </div>
      <RoundStrip round={round} accepted={accepted} wholeRound={list.wholeRound} canEdit={isBoard} />
      <div className="list-head-row mb-3 max-md:!hidden">
        <SearchField label="Tìm theo tên, MSSV" value={query} onSearch={setQuery} />
        {list.wholeRound && round.departments.length > 1 && (
          <FilterSelect
            label="Ban"
            value={departmentId}
            onChange={(id) => {
              const next = new URLSearchParams(params)
              if (id) next.set('dept', id)
              else next.delete('dept')
              setParams(next, { replace: true })
            }}
          >
            <option value="">Ban: Mọi ban</option>
            {round.departments.map((department) => (
              <option key={department.id} value={department.id}>
                Ban: {departmentLabel(department)}
              </option>
            ))}
          </FilterSelect>
        )}
      </div>
      {exportError && (
        <p role="alert" className="admin-note admin-note-red">
          {exportError}
        </p>
      )}
      {list.total > list.items.length && (
        <p className="admin-note admin-note-gold">
          Đợt này có {list.total} đơn, bảng đang hiện {list.items.length} đơn mới nhất. Bạn tải danh sách để xem đủ nhé.
        </p>
      )}

      <AsyncState
        loading={false}
        empty={onBoard.length + invited.length === 0 && (filtered || list.total === 0)}
        filtered={filtered}
        emptyText={query ? `Không thấy đơn nào khớp “${query}”` : departmentId ? 'Ban này chưa có đơn nào' : 'Đợt này chưa có đơn nào'}
        emptyNote={filtered ? 'Bạn thử tên khác hoặc xem mọi ban nhé.' : round.importedStats ? 'Đợt này nhập tay theo báo cáo năm, web chỉ giữ số liệu.' : round.status === 'OPEN' ? 'Bạn chép link nộp đơn rồi gửi cho các bạn sinh viên nhé.' : undefined}
      >
        <div className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-4">
          {columns.map(({ key, label, edge, items, invited: waiting }) => (
            <Column
              key={key}
              label={label}
              className={`${edge} ${key === current.key ? '' : 'max-md:hidden'}`}
              footer={
                key === 'accepted' &&
                items.length > 0 && (
                  <Link to={recruitmentPath(params, 'results')} className={columnLinkClass}>
                    Mở Báo kết quả
                  </Link>
                )
              }
            >
              {[
                ...waiting.map((item) => <InviteCard key={item.id} invite={item} onOpen={() => invite(item)} />),
                ...items.map((item) => (
                  <ApplicationCard
                    key={item.id}
                    roundId={round.id}
                    item={item}
                    siblings={items.map(({ id }) => id)}
                    viewerId={user?.id}
                    selected={selection.has(item.id)}
                    onToggle={canSelect(key) ? () => selection.toggle(item.id) : undefined}
                  />
                )),
              ]}
            </Column>
          ))}
        </div>
      </AsyncState>

      {chosen.length > 0 && (
        <SelectBar
          label={mixed ? 'Bạn chọn các đơn ở cùng một bước để làm tiếp nhé' : `Đang chọn ${chosen.length} bạn${allMet ? ' đã phỏng vấn' : ''}`}
          onClear={selection.clear}
        >
          {interviews.length === 0 ? (
            <>
              <Button onClick={() => setDialog('schedule')}>
                <Icon name="event" className="text-[20px]" />
                Hẹn phỏng vấn
              </Button>
              {isBoard && (
                <Button variant="danger" onClick={() => setDialog('reject')}>
                  Không nhận
                </Button>
              )}
            </>
          ) : (
            !mixed && (
              <Button onClick={() => setDialog('decide')}>
                <Icon name="how_to_reg" className="text-[20px]" />
                Chốt kết quả
              </Button>
            )
          )}
        </SelectBar>
      )}

      {dialog === 'import' && (
        <ImportDialog
          roundId={round.id}
          onImported={() => {
            setPicked('new')
            reload()
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'invite' && <InviteDialog round={round} wholeRound={list.wholeRound} invite={openInvite} onChanged={reloadAll} onClose={() => setDialog(null)} />}
      {dialog === 'old' && round.importedStats && <OldRoundDialog round={round} stats={round.importedStats} hasApplications={list.total > 0} onClose={() => setDialog(null)} />}
      {dialog === 'schedule' && <ScheduleDialog {...moveProps} />}
      {(dialog === 'reject' || dialog === 'decide') && (
        <DecisionDialog
          round={round}
          applications={chosen}
          decision={dialog === 'reject' ? 'REJECT' : undefined}
          resultsTo={recruitmentPath(params, 'results')}
          onDone={() => done([])}
          onClose={() => setDialog(null)}
          onReload={reload}
        />
      )}
      {dialog === 'withdrawn' && (
        <AdminModal narrow title="Đơn đã rút" onClose={() => setDialog(null)}>
          <ul className="divide-y divide-[#d5dde8] px-1">
            {withdrawn.map((item) => (
              <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                <Link to={`/admin/recruitment/${round.id}/applications/${item.id}`} className="font-bold text-apc-blue hover:underline">
                  {item.applicantName}
                </Link>
                <span className="text-muted">
                  {applicationSummary(item)}, nộp {dayLabel(item.submittedAt)}
                </span>
              </li>
            ))}
          </ul>
        </AdminModal>
      )}
    </>
  )
}
