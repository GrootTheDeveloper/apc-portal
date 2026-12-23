import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { CopyMessage } from '../../../../components/CopyMessage'
import { FacePhoto } from '../../../../components/FacePhoto'
import { Icon } from '../../../../components/Icon'
import { ListHead } from '../../../../components/ListHead'
import { SearchField } from '../../../../components/SearchField'
import { SubTabs } from '../../../../components/SubTabs'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { departmentLook } from '../../../../lib/departmentLook'
import { copyText, zaloLink } from '../../../../lib/zalo'
import { plainDepartment } from '../../../people/types'
import { departmentLabel, shortName } from '../../../portal/feed/text'
import { cohortLabel } from '../../../portal/members/types'
import { AddAlumniDialog, AlumnusDialog, LabelDialog } from './dialogs'
import { type AdminAlumnus, type AdminFace, type AdminFaces, askText, FACES_API, type FaceStatus, groupInviteText, inviteText, moveFace } from './types'

const PAGE = '/admin/website/faces'
/** mỗi nhóm hiện mấy người trước khi bấm xem thêm */
const FIRST_SHOWN = 3
/** trang khách bắt đầu hàng cựu thành viên từ linh vật thứ năm */
const ALUMNI_SEED = 5

const STATUSES: { value: FaceStatus; param: string; label: string }[] = [
  { value: 'SHOWN', param: 'shown', label: 'Đang hiện' },
  { value: 'WAITING', param: 'waiting', label: 'Chờ trả lời' },
  { value: 'DECLINED', param: 'declined', label: 'Không hiện' },
]
const STATUS_BADGE: Record<FaceStatus, string> = { SHOWN: 'admin-badge-blue', WAITING: 'admin-badge-gold', DECLINED: '' }

const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replaceAll('đ', 'd')

/** Gương mặt trên web (PAGE-MGT-WEB-04): ai đang hiện, ai chưa trả lời, xếp thứ tự, mời và ghi câu trả lời. */
export function AdminFacesPage() {
  const faces = useApi<AdminFaces>(FACES_API)
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState<{ kind: 'label'; face: AdminFace } | { kind: 'alumnus'; person: AdminAlumnus } | { kind: 'add' } | { kind: 'copy' } | null>(null)
  const [error, setError] = useState('')
  const [inviting, setInviting] = useState(false)
  const toast = useToast()

  const { data } = faces
  const onAlumni = params.get('tab') === 'alumni'
  const q = params.get('q') ?? ''
  const status = STATUSES.find((item) => item.param === params.get('status'))?.value
  const rows: readonly (AdminFace | AdminAlumnus)[] = (onAlumni ? data?.alumni : data?.members) ?? []
  const matches = (row: AdminFace | AdminAlumnus) => (!status || row.status === status) && ` ${plain(row.fullName)}`.includes(` ${plain(q)}`)
  const waiting = data?.members.filter((face) => face.status === 'WAITING').length ?? 0

  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const fail = (caught: unknown) => setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này, bạn thử lại giúp nhé.')

  async function invite(userId: string, byZalo: boolean) {
    setError('')
    try {
      await api(`${FACES_API}/invite`, { body: { userIds: [userId] } })
      toast(byZalo ? 'Đã chép tin, bạn ấy cũng có lời mời ở chuông' : 'Đã gửi lời mời tới chuông của bạn ấy')
    } catch (caught) {
      fail(caught)
      faces.reload()
    }
  }

  async function remindAll() {
    if (inviting) return
    setInviting(true)
    setError('')
    const copied = await copyText(groupInviteText())
    try {
      const { invited } = await api<{ invited: number }>(`${FACES_API}/invite`, { body: { all: true } })
      if (copied) toast(`Đã chép tin, ${invited} bạn cũng có lời mời ở chuông`)
      else setDialog({ kind: 'copy' })
    } catch (caught) {
      fail(caught)
    } finally {
      setInviting(false)
    }
  }

  const list = { matches, onError: fail, onClearError: () => setError(''), onMoved: faces.reload }
  const nothing = !!data && rows.filter(matches).length === 0

  return (
    <main>
      <h1 className="sr-only">Gương mặt trên web</h1>
      <ListHead
        tabs={
          <SubTabs
            label="Gương mặt"
            tabs={[
              { to: PAGE, label: 'Trong CLB', ...(data ? { count: data.members.length } : {}) },
              { to: `${PAGE}?tab=alumni`, label: 'Cựu thành viên', ...(data ? { count: data.alumni.length } : {}) },
            ]}
          />
        }
        action={
          onAlumni ? (
            <Button type="button" onClick={() => setDialog({ kind: 'add' })} disabled={!data}>
              <Icon name="person_add" className="text-[20px]" />
              Đưa cựu thành viên lên web
            </Button>
          ) : (
            waiting > 0 && (
              <Button type="button" onClick={() => void remindAll()} disabled={inviting}>
                <Icon name="content_copy" className="text-[20px]" />
                Chép tin nhắc cả nhóm
              </Button>
            )
          )
        }
      >
        <SearchField label="Tìm bạn" value={q} onSearch={(value) => update('q', value)} />
        <div role="group" aria-label="Tình trạng" className="flex flex-wrap gap-2">
          {STATUSES.map((item) => {
            const count = rows.filter((row) => row.status === item.value).length
            // Chưa ai từ chối thì không cần viên lọc này.
            if (item.value === 'DECLINED' && count === 0 && status !== 'DECLINED') return null
            const active = status === item.value
            return (
              <button key={item.value} type="button" aria-pressed={active} className={pillClass(active)} onClick={() => update('status', active ? '' : item.param)}>
                {item.label} {count}
              </button>
            )
          })}
        </div>
      </ListHead>
      {error && (
        <p role="alert" className="admin-note admin-note-red">
          {error}
        </p>
      )}

      <AsyncState
        loading={faces.loading}
        error={faces.error}
        refreshing={faces.refreshing}
        empty={nothing}
        filtered={rows.length > 0}
        emptyText={q ? `Không thấy ai tên “${q}”` : rows.length > 0 ? 'Chưa có bạn nào ở nhóm này' : onAlumni ? 'Chưa có cựu thành viên nào ở đây' : 'Chưa có thành viên nào'}
        emptyNote={rows.length === 0 && onAlumni ? 'Bạn chọn vài người đi trước, hỏi xem họ có đồng ý không rồi ghi lại ở đây nhé.' : undefined}
        emptyAction={
          rows.length > 0 && (
            <Button type="button" variant="blue" onClick={() => setParams(onAlumni ? { tab: 'alumni' } : {})}>
              Xem tất cả
            </Button>
          )
        }
        onRetry={faces.reload}
      >
        {data &&
          (onAlumni ? (
            <AlumniList {...list} alumni={data.alumni} onOpen={(person) => setDialog({ kind: 'alumnus', person })} />
          ) : (
            <div className="grid items-start gap-x-[26px] gap-y-6 xl:grid-cols-[minmax(0,1fr)_330px]">
              <div className="min-w-0">
                <p className="rounded-[10px] bg-soft px-4 py-2.5 text-muted">{waiting > 0 ? `${waiting} bạn chưa trả lời lời mời trên Portal. ` : 'Cả CLB đã trả lời lời mời. '}Vai có ổ khóa lấy từ phân quyền.</p>
                <MemberGroups {...list} data={data} open={q !== ''} onEditLabel={(face) => setDialog({ kind: 'label', face })} onInvite={invite} />
              </div>
              <GuestPreview data={data} />
            </div>
          ))}
      </AsyncState>
      {onAlumni && data && (
        <p className="mt-4 text-muted">
          Chưa có tên trong danh sách?{' '}
          <Link to="/admin/members?group=alumni" className="font-extrabold text-apc-blue underline">
            Thêm ở Thành viên, Cựu thành viên
          </Link>
        </p>
      )}

      {dialog?.kind === 'label' && <LabelDialog face={dialog.face} onClose={() => setDialog(null)} onSaved={faces.reload} />}
      {dialog?.kind === 'alumnus' && data && <AlumnusDialog person={dialog.person} seed={ALUMNI_SEED + data.alumni.indexOf(dialog.person)} members={data.members} onClose={() => setDialog(null)} onSaved={faces.reload} />}
      {dialog?.kind === 'add' && data && <AddAlumniDialog candidates={data.candidates} onClose={() => setDialog(null)} onSaved={faces.reload} />}
      {dialog?.kind === 'copy' && (
        <AdminModal narrow title="Bạn chép tin này giúp tụi mình nhé" onClose={() => setDialog(null)}>
          <CopyMessage text={groupInviteText()} />
        </AdminModal>
      )}
    </main>
  )
}

type ListProps = { matches: (row: AdminFace | AdminAlumnus) => boolean; onError: (caught: unknown) => void; onClearError: () => void; onMoved: () => void }

/** Đổi thứ tự trên màn trước rồi mới lưu; lưu hỏng thì về thứ tự cũ. Con trỏ ở lại nút vừa bấm để bấm tiếp. */
function useOrder<T extends { id: string }>(group: 'members' | 'alumni', items: readonly T[], { onError, onClearError, onMoved }: ListProps) {
  const [order, setOrder] = useState<readonly string[] | null>(null)
  const [source, setSource] = useState(items)
  const [status, setStatus] = useState('')
  const busy = useRef(false)
  const pressed = useRef<string | null>(null)
  if (source !== items) {
    setSource(items)
    setOrder(null)
  }
  useEffect(() => {
    if (pressed.current) document.getElementById(pressed.current)?.focus()
    pressed.current = null
  }, [order])

  const ranked = order ? [...items].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : items

  async function move(all: readonly string[], shown: readonly string[], id: string, step: -1 | 1, name: string) {
    const ids = busy.current ? null : moveFace(all, shown, id, step)
    if (!ids) return
    busy.current = true
    pressed.current = `${step === -1 ? 'up' : 'down'}-${id}`
    onClearError()
    setOrder(ids)
    setStatus(`${name} đã ${step === -1 ? 'lên' : 'xuống'} một chỗ`)
    try {
      await api(`${FACES_API}/order`, { method: 'PUT', body: { group, ids } })
    } catch (caught) {
      setOrder(null)
      onError(caught)
    } finally {
      busy.current = false
      onMoved()
    }
  }
  return { ranked, move, announce: <p role="status" className="sr-only">{status}</p> }
}

function MoveButtons({ id, name, first, last, onMove }: { id: string; name: string; first: boolean; last: boolean; onMove: (step: -1 | 1) => void }) {
  const button = (step: -1 | 1, edge: boolean) => (
    <button
      type="button"
      id={`${step === -1 ? 'up' : 'down'}-${id}`}
      aria-disabled={edge}
      aria-label={`Đưa ${name} ${step === -1 ? 'lên' : 'xuống'}`}
      onClick={() => !edge && onMove(step)}
      className={`grid h-11 w-11 sm:h-7 place-items-center rounded-md ${edge ? 'cursor-default opacity-30' : 'hover:bg-apc-blue-pale'}`}
    >
      <Icon name={step === -1 ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} className="text-[24px]" />
    </button>
  )
  return (
    <div className="grid shrink-0">
      {button(-1, first)}
      {button(1, last)}
    </div>
  )
}

type MemberGroupsProps = ListProps & { data: AdminFaces; /** đang tìm thì mở hết, không gập */ open: boolean; onEditLabel: (face: AdminFace) => void; onInvite: (userId: string, byZalo: boolean) => void }

function MemberGroups({ data, open, onEditLabel, onInvite, ...list }: MemberGroupsProps) {
  const [expanded, setExpanded] = useState<readonly string[]>([])
  const groups = [
    { id: 'board', name: 'Ban Chủ nhiệm', code: undefined as string | undefined },
    ...data.departments.map((item) => ({ id: item.id, name: departmentLabel(item.name), code: item.code as string | undefined })),
    { id: 'none', name: 'Chưa vào ban', code: undefined },
  ]
  return (
    <>
      {groups.map((group, index) => {
        const members = data.members.filter((face) => face.group === group.id)
        if (!members.some(list.matches)) return null
        return (
          <MemberGroup
            key={group.id}
            {...list}
            name={group.name}
            card={departmentLook(group.code, index).card}
            // Ban Chủ nhiệm luôn đứng theo chức danh.
            fixed={group.id === 'board'}
            seed={Math.max(0, index - 1) * 3}
            members={members}
            open={open || expanded.includes(group.id)}
            onOpen={() => setExpanded((current) => [...current, group.id])}
            onEditLabel={onEditLabel}
            onInvite={onInvite}
          />
        )
      })}
    </>
  )
}

type MemberGroupProps = ListProps & { name: string; card: string; fixed: boolean; /** linh vật của người đầu nhóm, trùng với trang khách */ seed: number; members: AdminFace[]; open: boolean; onOpen: () => void; onEditLabel: (face: AdminFace) => void; onInvite: (userId: string, byZalo: boolean) => void }

function MemberGroup({ name, card, fixed, seed, members, open, onOpen, onEditLabel, onInvite, ...list }: MemberGroupProps) {
  const { ranked, move, announce } = useMemberOrder(members, list)
  const matched = ranked.filter(list.matches)
  const shown = open ? matched : matched.slice(0, FIRST_SHOWN)
  const ids = matched.map((face) => face.id)
  return (
    <section aria-label={name}>
      <h2 className="border-b-2 border-ink px-1.5 pb-1.5 pt-3 font-display text-[21px] font-bold leading-tight">
        {name} <span className="ml-1 text-[17px] text-muted">{matched.length}</span>
      </h2>
      {announce}
      <ul>
        {shown.map((face, index) => (
          <li key={face.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 max-sm:gap-2.5">
            {!fixed && <MoveButtons id={face.id} name={face.fullName} first={index === 0} last={index === matched.length - 1} onMove={(step) => void move(ranked.map((item) => item.id), ids, face.id, step, face.fullName)} />}
            <span className={`h-12 w-12 shrink-0 overflow-hidden rounded-xl ${card} ${fixed ? 'sm:ml-14' : ''}`}>
              <FacePhoto src={face.avatarUrl} sizes="48px" seed={seed + members.indexOf(face)} />
            </span>
            <div className="min-w-0 flex-1 leading-snug">
              <Link to={`/admin/members/${face.id}`} className="tap font-extrabold [overflow-wrap:anywhere] hover:underline">
                {face.fullName}
              </Link>
              <p className="text-[14.5px] text-muted max-sm:hidden">{noteOf(face)}</p>
              <span className="sm:hidden">
                <RoleBox face={face} name={name} compact onEdit={() => onEditLabel(face)} />
              </span>
            </div>
            <span className="w-[min(250px,32%)] shrink-0 max-sm:hidden">
              <RoleBox face={face} name={name} onEdit={() => onEditLabel(face)} />
            </span>
            <span className="flex shrink-0 justify-end sm:w-[132px]">
              <FaceAction face={face} onInvite={(byZalo) => onInvite(face.id, byZalo)} />
            </span>
          </li>
        ))}
      </ul>
      {matched.length > shown.length && (
        <button type="button" onClick={onOpen} className="flex min-h-12 w-full items-center gap-2 border-b border-[var(--line)] px-3.5 font-extrabold text-apc-blue hover:bg-soft">
          <Icon name="expand_more" className="text-[22px]" />
          Xem {matched.length - shown.length} bạn nữa
        </button>
      )}
    </section>
  )
}

const useMemberOrder = (members: readonly AdminFace[], list: ListProps) => useOrder('members', useStable(members), list)

/** Giữ nguyên mảng khi nội dung không đổi, vì danh sách được lọc lại ở mỗi lần vẽ. */
function useStable<T extends { id: string }>(items: readonly T[]) {
  const [kept, setKept] = useState(items)
  const same = kept.length === items.length && kept.every((item, index) => item === items[index])
  if (!same) setKept(items)
  return same ? kept : items
}

const noteOf = (face: AdminFace) =>
  face.status === 'DECLINED' ? 'Bạn ấy chọn không hiện' : face.tagline ? `“${face.tagline}”` : face.group === 'board' && face.status === 'WAITING' ? 'Chờ bạn ấy xem thẻ' : (cohortLabel(face.cohort) ?? 'Chưa ghi khóa')

/** Vai hiện trên thẻ: lấy từ phân quyền thì có ổ khóa, còn lại bấm để sửa. */
function RoleBox({ face, name, compact = false, onEdit }: { face: AdminFace; name: string; compact?: boolean; onEdit: () => void }) {
  const text = face.lockedTitle ?? face.label ?? name
  const size = compact ? 'min-h-11 gap-1.5 text-[14.5px]' : 'min-h-11 w-full justify-between gap-2 rounded-[9px] px-3'
  if (face.lockedTitle) {
    return (
      <span className={`flex items-center font-bold ${size} ${compact ? '' : 'bg-soft'}`}>
        <span className="min-w-0">{text}</span>
        <Icon name="lock" className="text-[19px] text-muted" />
        <span className="sr-only"> (lấy từ phân quyền)</span>
      </span>
    )
  }
  return (
    <button type="button" aria-label={`Sửa vai của ${face.fullName}: ${text}`} onClick={onEdit} className={`flex items-center text-left font-bold ${size} ${compact ? 'text-apc-blue' : 'shadow-[inset_0_0_0_1.5px_#1568C9] hover:bg-apc-blue-pale'}`}>
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
      <Icon name="edit" className="text-[19px] text-apc-blue" />
    </button>
  )
}

const viewLink = (shareCode: string, fullName: string) => (
  <Link to={`/people/${shareCode}`} target="_blank" className={buttonClass('outline', 'max-sm:!px-3')} aria-label={`Xem trang của ${fullName} (mở tab mới)`}>
    <Icon name="open_in_new" className="text-[20px]" />
    <span className="max-sm:hidden">Xem trang</span>
  </Link>
)

function FaceAction({ face, onInvite }: { face: AdminFace; onInvite: (byZalo: boolean) => void }) {
  if (face.status === 'SHOWN') return face.shareCode ? viewLink(face.shareCode, face.fullName) : <Badge status="SHOWN" />
  if (face.status === 'DECLINED') return <Badge status="DECLINED" />
  if (!zaloLink(face.phoneNumber)) {
    return (
      <Button type="button" variant="outline" className="max-sm:!px-3" onClick={() => onInvite(false)} aria-label={`Mời ${face.fullName} trên Portal`} title="Bạn ấy chưa có số Zalo, lời mời sẽ hiện ở chuông">
        <Icon name="notifications" className="text-[20px]" />
        <span className="max-sm:hidden">Mời</span>
      </Button>
    )
  }
  return <ResponsiveZalo phone={face.phoneNumber} name={face.fullName} text={inviteText(shortName(face.fullName))} onSent={() => onInvite(true)} />
}

/** Điện thoại dùng nút vuông chỉ có icon để tên còn chỗ. */
const ResponsiveZalo = ({ phone, name, text, onSent }: { phone: string | null; name: string; text: string; onSent?: () => void }) => (
  <>
    <span className="sm:hidden">
      <ZaloButton compactName={name} phone={phone} text={text} {...(onSent ? { onSent } : {})} />
    </span>
    <span className="max-sm:hidden">
      <ZaloButton phone={phone} text={text} {...(onSent ? { onSent } : {})} />
    </span>
  </>
)

const Badge = ({ status }: { status: FaceStatus }) => <span className={`admin-badge ${STATUS_BADGE[status]}`}>{STATUSES.find((item) => item.value === status)!.label}</span>

function AlumniList({ alumni, onOpen, ...list }: ListProps & { alumni: AdminAlumnus[]; onOpen: (person: AdminAlumnus) => void }) {
  const { ranked, move, announce } = useOrder('alumni', alumni, list)
  const shown = ranked.filter(list.matches)
  const ids = shown.map((person) => person.id)
  return (
    <>
      {announce}
      <ul className="border-t-2 border-ink">
        {shown.map((person, index) => (
          <li key={person.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 max-sm:gap-2.5">
            <MoveButtons id={person.id} name={person.fullName} first={index === 0} last={index === shown.length - 1} onMove={(step) => void move(ranked.map((item) => item.id), ids, person.id, step, person.fullName)} />
            <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-soft">
              <FacePhoto src={person.avatarUrl} sizes="56px" seed={ALUMNI_SEED + alumni.indexOf(person)} />
            </span>
            <div className="min-w-0 flex-1 leading-snug">
              <button type="button" aria-label={`Sửa thẻ ${person.fullName}`} onClick={() => onOpen(person)} className="tap text-left font-extrabold [overflow-wrap:anywhere] hover:underline">
                {person.fullName}
              </button>
              <p className="text-[14.5px] text-muted">{[person.pastRole, cohortLabel(person.cohort), person.major].filter(Boolean).join(', ') || 'Chưa có thông tin'}</p>
              <span className="sm:hidden">
                <Badge status={person.status} />
              </span>
            </div>
            <span className="max-sm:hidden">
              <Badge status={person.status} />
            </span>
            <span className="flex shrink-0 justify-end sm:w-[150px]">
              <AlumnusAction person={person} />
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

function AlumnusAction({ person }: { person: AdminAlumnus }): ReactNode {
  if (person.status === 'SHOWN') return person.shareCode ? viewLink(person.shareCode, person.fullName) : null
  if (person.status === 'DECLINED') return null
  const name = shortName(person.fullName)
  const text = person.userId ? inviteText(name) : askText(name)
  if (zaloLink(person.phoneNumber)) return <ResponsiveZalo phone={person.phoneNumber} name={person.fullName} text={text} />
  if (!person.email) return <span className="text-[14.5px] text-muted">Chưa có liên hệ</span>
  return (
    <a href={`mailto:${person.email}?subject=${encodeURIComponent('Trang Gương mặt của APC')}&body=${encodeURIComponent(text)}`} className={buttonClass('blue', 'max-sm:!px-3')} aria-label={`Gửi email cho ${person.fullName}`}>
      <Icon name="mail" className="text-[20px]" />
      <span className="max-sm:hidden">Gửi email</span>
    </a>
  )
}

/** Khung nhỏ cho thấy trang Gương mặt sẽ ra sao khi mọi người đồng ý. */
function GuestPreview({ data }: { data: AdminFaces }) {
  return (
    <aside aria-label="Xem trước trang Gương mặt" className="xl:sticky xl:top-20">
      <p className="mb-2 flex items-center gap-2 font-extrabold">
        <Icon name="visibility" className="text-[20px] text-apc-blue" />
        Đồng ý rồi thì khách thấy vầy
      </p>
      <div aria-hidden className="rounded-2xl bg-soft p-2.5">
        <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1.5">
          {['bg-apc-red', 'bg-apc-gold', 'bg-apc-blue'].map((color) => (
            <span key={color} className={`h-2 w-2 rounded-full ${color}`} />
          ))}
          <span className="ml-1 min-w-0 flex-1 truncate rounded-full bg-paper px-2.5 py-0.5 text-[13px] text-muted">{window.location.host}/people</span>
        </div>
        <div className="grid gap-1.5 rounded-xl bg-paper p-3">
          <p className="mb-0.5 font-display text-[19px] font-extrabold leading-tight">
            Những người <span className="text-apc-red">làm nên APC.</span>
          </p>
          {data.departments.map((department, index) => {
            const look = departmentLook(department.code, index)
            return (
              <div key={department.id} className="grid grid-cols-[76px_repeat(3,50px)] gap-1.5">
                <p className={`flex min-h-[62px] items-end rounded-md p-1.5 font-display text-[13px] font-bold leading-[1.05] ${look.tile}`}>{plainDepartment(department.name)}</p>
                {data.members
                  .filter((face) => face.group === department.id && face.status !== 'DECLINED')
                  .slice(0, 3)
                  .map((face, position) => (
                    <span key={face.id} className={`h-[62px] overflow-hidden rounded-md ${look.card}`}>
                      <FacePhoto src={face.avatarUrl} sizes="50px" seed={index * 3 + position} />
                    </span>
                  ))}
              </div>
            )
          })}
        </div>
      </div>
      <p className="my-2 text-muted">Chỉ bạn nào đồng ý mới hiện.</p>
      <Link to="/people" target="_blank" className={buttonClass('outline', 'w-full')}>
        <Icon name="open_in_new" className="text-[20px]" />
        Xem như khách
        <span className="sr-only"> (mở tab mới)</span>
      </Link>
    </aside>
  )
}
