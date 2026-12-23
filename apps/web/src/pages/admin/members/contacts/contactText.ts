import type { ApplicationStatus } from '../../../recruitment/types'
import { formatDayMonth, formatTime, vnParts } from '../../../../lib/format'
import { givenName } from '../../accounts/accountTypes'
import { phoneText } from '../../../portal/members/types'

export type ContactGroup = 'ALUMNI' | 'GUEST' | 'PARTNER'
export type PartnerKind = 'SPEAKER' | 'SCHOOL' | 'OUTSIDE'
export type ContactHelp = 'TALK' | 'MENTOR' | 'JUDGE'
export type GuestStatus = 'STOPPED' | 'APPLYING' | 'INVITED' | 'APPLIED_BEFORE' | 'NOT_INVITED'
export type GroupKey = 'alumni' | 'guests' | 'partners'

export type ContactRow = {
  /** mã của liên hệ, hoặc của lượt giữ chỗ khi khách chưa có dòng liên hệ riêng */
  id: string
  groups: ContactGroup[]
  fullName: string
  avatarUrl: string | null
  /** null khi chưa có, hoặc khi bạn ấy đã xin đừng liên hệ */
  phoneNumber: string | null
  /** trong danh sách chỉ có khi không có số Zalo */
  email: string | null
  doNotContact: boolean
  keepsContact: boolean
  cohort: string | null
  major: string | null
  graduatedYear: number | null
  pastRole: string | null
  currentJob: string | null
  place: string | null
  partnerKind: PartnerKind | null
  keeper: { id: string; fullName: string } | null
  visits: number
  lastVisitAt: string | null
  helped: number
  lastHelped: { id: string; title: string; startAt: string; location: string | null; part: string } | null
  status: GuestStatus
  appliedYear: number | null
  invitedAt: string | null
  canInvite: boolean
  application: { id: string; roundId: string } | null
}

export type RecentItem =
  | { kind: 'VISIT' | 'HELP'; id: string; at: string; title: string; location: string | null; part: string }
  | { kind: 'APPLICATION'; id: string; at: string; title: string | null; location: null; part: ApplicationStatus }

export type OpenRound = { id: string; closesAt: string } | null

export type ContactDetail = ContactRow & {
  userId: string | null
  note: string | null
  helpWith: ContactHelp[]
  updatedAt: string | null
  /** mới trước */
  recent: RecentItem[]
  openRound: OpenRound
  /** lần gộp gần nhất còn tách lại được */
  merged: { id: string; fullName: string; until: string } | null
  certificateCode: string | null
}

export const GROUP_LABEL: Record<ContactGroup, string> = { ALUMNI: 'Cựu thành viên', GUEST: 'Khách quen', PARTNER: 'Diễn giả, đối tác' }
export const PARTNER_LABEL: Record<PartnerKind, string> = { SPEAKER: 'Diễn giả', SCHOOL: 'Trong trường', OUTSIDE: 'Bên ngoài' }
export const HELP_LABEL: Record<ContactHelp, string> = { TALK: 'Về nói chuyện', MENTOR: 'Kèm bạn mới', JUDGE: 'Chấm thi' }

type GroupInfo = { key: GroupKey; group: ContactGroup; tab: string; add: string; search: string; filters: readonly { key: string; label: string }[]; empty: string }
export const GROUPS: readonly GroupInfo[] = [
  {
    key: 'alumni',
    group: 'ALUMNI',
    tab: 'Cựu thành viên',
    add: 'Thêm cựu thành viên',
    search: 'Tên, khóa hoặc chỗ làm',
    filters: [
      { key: 'held_role', label: 'Từng giữ vai' },
      { key: 'can_talk', label: 'Sẵn sàng về nói chuyện' },
    ],
    empty: 'Chưa có cựu thành viên nào ở đây',
  },
  {
    key: 'guests',
    group: 'GUEST',
    tab: 'Khách quen',
    add: 'Thêm khách',
    search: 'Tên hoặc trường',
    filters: [
      { key: 'not_invited', label: 'Chưa mời' },
      { key: 'invited', label: 'Đã mời' },
      { key: 'applying', label: 'Đang nộp' },
      { key: 'applied_before', label: 'Nộp đợt trước' },
    ],
    empty: 'Chưa có khách quen nào',
  },
  {
    key: 'partners',
    group: 'PARTNER',
    tab: 'Diễn giả, đối tác',
    add: 'Thêm liên hệ',
    search: 'Tên hoặc đơn vị',
    filters: [
      { key: 'speaker', label: 'Diễn giả' },
      { key: 'school', label: 'Trong trường' },
      { key: 'outside', label: 'Bên ngoài' },
    ],
    empty: 'Chưa có diễn giả hay đối tác nào',
  },
]

export type Badge = { text: string; className: string }

const sameDay = (a: string | Date, b: string | Date) => {
  const [x, y] = [vnParts(a), vnParts(b)]
  return x.year === y.year && x.month === y.month && x.day === y.day
}

/** "hôm nay", "08/12", khác năm thì "08/12/2025" */
export function shortDay(at: string, now: Date = new Date()) {
  if (sameDay(at, now)) return 'hôm nay'
  const { year } = vnParts(at)
  return year === vnParts(now).year ? formatDayMonth(at) : `${formatDayMonth(at)}/${year}`
}

/** "Khóa 1, ra trường 2026"; chưa rõ năm ra trường thì ghi ngành. */
export const alumniLine = ({ cohort, graduatedYear, major }: Pick<ContactRow, 'cohort' | 'graduatedYear' | 'major'>) =>
  [cohort, graduatedYear ? `ra trường ${graduatedYear}` : major].filter(Boolean).join(', ')

export function reachBadge({ doNotContact, keepsContact }: Pick<ContactRow, 'doNotContact' | 'keepsContact'>): Badge {
  if (doNotContact) return { text: 'Không liên hệ', className: '' }
  return keepsContact ? { text: 'Có thể nhắn', className: 'admin-badge-blue' } : { text: 'Chưa hỏi', className: 'admin-badge-gold' }
}

export function guestBadge({ status, invitedAt, appliedYear }: Pick<ContactRow, 'status' | 'invitedAt' | 'appliedYear'>): Badge {
  switch (status) {
    case 'STOPPED':
      return { text: 'Không liên hệ', className: '' }
    case 'APPLYING':
      return { text: 'Đang nộp đơn', className: 'admin-badge-ink' }
    case 'INVITED':
      return { text: `Đã mời ${formatDayMonth(invitedAt!)}`, className: 'admin-badge-blue' }
    case 'APPLIED_BEFORE':
      return { text: `Từng nộp ${appliedYear}`, className: '!text-ink' }
    case 'NOT_INVITED':
      return { text: 'Chưa mời', className: 'admin-badge-gold' }
  }
}

/** Dòng nhỏ dưới tên ở danh sách đối tác. */
export function partnerLine({ partnerKind, groups, currentJob, place }: Pick<ContactRow, 'partnerKind' | 'groups' | 'currentJob' | 'place'>) {
  if (partnerKind === 'SCHOOL' || partnerKind === 'OUTSIDE') return PARTNER_LABEL[partnerKind]
  if (groups.includes('ALUMNI')) return ['Cựu thành viên', currentJob && currentJob.charAt(0).toLowerCase() + currentJob.slice(1)].filter(Boolean).join(', ')
  return currentJob ?? place ?? PARTNER_LABEL.SPEAKER
}

/** Cột Hỗ trợ CLB: diễn giả thì phần đã làm và số buổi, đơn vị thì việc họ giúp. */
export function partnerHelp({ partnerKind, place, helped, lastHelped }: Pick<ContactRow, 'partnerKind' | 'place' | 'helped' | 'lastHelped'>) {
  if (partnerKind !== 'SPEAKER') return place ?? 'Chưa ghi'
  return [lastHelped?.part ?? PARTNER_LABEL.SPEAKER, helped > 1 && `${helped} buổi`].filter(Boolean).join(', ')
}

/** Dòng dưới tên trong hộp của một người. */
export function personLine(person: ContactRow, now?: Date) {
  const { groups, currentJob, place, visits } = person
  if (groups.includes('ALUMNI')) return [alumniLine(person), currentJob].filter(Boolean).join(' · ')
  if (groups.includes('PARTNER')) return [partnerLine(person), person.partnerKind !== 'SPEAKER' && place].filter(Boolean).join(' · ')
  return [place, visits > 0 ? `đã tới ${visits} buổi` : 'chưa tới buổi nào', !groups.includes('GUEST') && person.lastVisitAt && `gần nhất ${shortDay(person.lastVisitAt, now)}`].filter(Boolean).join(' · ')
}

export const recentTitle = (item: RecentItem) =>
  item.kind === 'APPLICATION' ? (item.title ? `Nộp đơn vào Ban ${item.title.replace(/^Ban /, '')}` : 'Nộp đơn, chưa chọn ban') : item.kind === 'HELP' ? `${item.part}: ${item.title}` : item.title

/** "hôm nay 18:30", "07/11" */
export const recentDay = (item: RecentItem, now: Date = new Date()) => (sameDay(item.at, now) ? `hôm nay ${formatTime(item.at)}` : shortDay(item.at, now))

const APPLICATION_NOTE: Record<ApplicationStatus, string> = {
  NEW: 'Đơn mới, chưa được xem',
  REVIEWING: 'Đang xem đơn',
  INTERVIEW: 'Đang ở vòng phỏng vấn',
  WAITLISTED: 'Đang trong danh sách chờ',
  ACCEPTED: 'Đã được nhận',
  REJECTED: 'Không được nhận đợt đó',
  WITHDRAWN: 'Đã rút đơn',
}
export const recentNote = (item: RecentItem) =>
  item.kind === 'APPLICATION' ? APPLICATION_NOTE[item.part] : item.kind === 'HELP' ? 'Giúp CLB tổ chức' : item.part === 'MEMBER' ? 'Tham gia với vai thành viên' : 'Tham gia với vai khách'

// ─── Tin soạn sẵn ────────────────────────────────────────────────────────────

/** Lời mời nộp đơn vào đợt đang mở. */
export const inviteText = (fullName: string, round: NonNullable<OpenRound>, origin = window.location.origin) =>
  `Chào ${givenName(fullName)}, tụi mình ở APC đây. APC đang nhận đơn tới ${formatDayMonth(round.closesAt)}, bạn ghé nộp thử nha: ${origin}/recruitment`

/** Tin mở đầu khi nhắn riêng; chưa hỏi giữ liên hệ thì hỏi luôn. Đơn vị thì chào cả nhà, không gọi bằng chữ cuối của tên. */
export function greetingText({ fullName, keepsContact, partnerKind }: Pick<ContactRow, 'fullName' | 'keepsContact' | 'partnerKind'>) {
  const unit = partnerKind === 'SCHOOL' || partnerKind === 'OUTSIDE'
  const hello = `Chào ${unit ? fullName : givenName(fullName)}, tụi mình ở APC đây. `
  return keepsContact || unit || partnerKind ? hello : `${hello}Tụi mình muốn giữ số Zalo và email của bạn để thỉnh thoảng rủ bạn về chơi, bạn thấy được không? Khi nào đổi ý, bạn nhắn một câu là tụi mình xóa ngay.`
}

export const visitText = (origin = window.location.origin) =>
  `Chào cả nhà, tụi mình ở APC đây. Lâu rồi chưa gặp, tụi mình nhớ mọi người lắm. Sắp tới CLB có mấy buổi vui, mọi người xem lịch ở ${origin}/events rồi ghé chơi với tụi mình nha.`

/** Ai giữ liên lạc và lời ghi chú, viết liền thành một đoạn. */
export const keeperLine = ({ keeper, note }: Pick<ContactDetail, 'keeper' | 'note'>) => [keeper && `Người giữ liên lạc: ${keeper.fullName}.`, note].filter(Boolean).join(' ')

// ─── Gộp hai hồ sơ ───────────────────────────────────────────────────────────

export type PersonKind = 'ACCOUNT' | 'APPLICANT' | ContactGroup
export type FoundPerson = { id: string; kind: PersonKind; fullName: string; avatarUrl: string | null; department: string | null; visits: number; applications: number }
export type MergeSide = FoundPerson & { since: string | null; email: string | null; phoneNumber: string | null; place: string | null; studentId: string | null; doNotContact: boolean; updatedAt: string | null }
export type Comparison = { a: MergeSide; b: MergeSide; same: { phone: boolean; studentId: boolean; name: boolean }; blocked: string | null }

export const KIND: Record<PersonKind, { label: string; icon: string }> = {
  ACCOUNT: { label: 'Có tài khoản', icon: 'badge' },
  APPLICANT: { label: 'Đơn tuyển', icon: 'description' },
  ALUMNI: { label: 'Cựu thành viên', icon: 'school' },
  GUEST: { label: 'Khách giữ chỗ', icon: 'confirmation_number' },
  PARTNER: { label: 'Diễn giả, đối tác', icon: 'handshake' },
}

/** "2 buổi, 1 đơn"; chưa có gì thì "chưa tới buổi nào" */
export const historyLine = ({ visits, applications }: Pick<FoundPerson, 'visits' | 'applications'>) =>
  [visits > 0 && `${visits} buổi`, applications > 0 && `${applications} đơn`].filter(Boolean).join(', ') || 'chưa tới buổi nào'

export const foundLine = (person: FoundPerson) => [KIND[person.kind].label, person.department && `Ban ${person.department.replace(/^Ban /, '')}`, historyLine(person)].filter(Boolean).join(', ')

/** "Dùng Gmail, từ 21/11" */
export function sideLine({ email, since }: Pick<MergeSide, 'email' | 'since'>, now?: Date) {
  const mail = !email ? '' : /@gmail\.com$/i.test(email) ? 'Dùng Gmail' : /\.edu\.vn$/i.test(email) ? 'Dùng email trường' : 'Dùng email riêng'
  const day = since && shortDay(since, now)
  const from = day && (day === 'hôm nay' ? day : `từ ${day}`)
  return [mail, from].filter(Boolean).join(', ') || 'Chưa có email'
}

const LIST = new Intl.ListFormat('vi')

/** Câu nói vì sao hai hồ sơ có vẻ là một người; không giống ở đâu thì null. */
export function sameText({ a, same }: Pick<Comparison, 'a' | 'same'>): string | null {
  const shared = [same.phone && `số Zalo${a.phoneNumber ? ` ${phoneText(a.phoneNumber)}` : ''}`, same.studentId && `MSSV${a.studentId ? ` ${a.studentId}` : ''}`].filter((item): item is string => !!item)
  if (shared.length === 0) return same.name ? 'Hai hồ sơ này có tên gần giống nhau.' : null
  return `Hai hồ sơ này có chung ${same.name ? `${shared.join(', ')} và tên cũng gần giống nhau` : LIST.format(shared)}.`
}

