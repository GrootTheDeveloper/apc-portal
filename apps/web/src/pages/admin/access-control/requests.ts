import { formatDate } from '../../../lib/format'
import { type RoleDecision, type RoleHolder, givenName, shortName } from '../accounts/accountTypes'

type Face = RoleDecision['decidedBy']
export type TwoFactorReset = { id: string; identityCheck: string; createdAt: string; user: Face; requestedBy: Face }

/** Một việc chờ người giữ quyền kỹ thuật duyệt: về vai kỹ thuật, hoặc đặt lại 2 bước. */
export type PendingRequest = {
  id: string
  /** đường dẫn API của yêu cầu, thêm `/execute` hoặc `/cancel` */
  url: string
  from: Face
  about: Face
  createdAt: string
  reason: string
  /** ghép thành câu: "An Khang đang" + `verb` + tên + `tail` */
  verb: string
  tail: string
  /** duyệt xong thì xảy ra gì */
  effects: { icon: string; text: string }[]
  done: string
}

export const fromReset = ({ id, user, requestedBy, createdAt, identityCheck }: TwoFactorReset): PendingRequest => ({
  id,
  url: `/admin/accounts/${user.id}/two-factor-reset`,
  from: requestedBy,
  about: user,
  createdAt,
  reason: identityCheck,
  verb: 'đặt lại 2 bước cho',
  tail: '',
  effects: [
    { icon: 'phonelink_erase', text: 'Mã 2 bước và mã dự phòng cũ không còn dùng được' },
    { icon: 'logout', text: `${givenName(user.fullName)} bị đăng xuất trên mọi máy` },
    { icon: 'lock', text: `Ở lần đăng nhập sau, ${givenName(user.fullName)} cài lại 2 bước rồi mới dùng tiếp vai của mình` },
  ],
  done: `Đã đặt lại 2 bước cho ${shortName(user.fullName)}`,
})

/** `techCount`: số người đang giữ quyền kỹ thuật lúc này. */
export function fromDecision({ id, action, user, decidedBy, createdAt, reason, expiresAt }: RoleDecision, techCount: number): PendingRequest {
  const name = givenName(user.fullName)
  const until = expiresAt ? formatDate(expiresAt) : ''
  const base = { id, url: `/admin/access-control/${id}`, from: decidedBy, about: user, createdAt, reason }
  if (action === 'REVOKE') {
    return {
      ...base,
      verb: 'gỡ quyền kỹ thuật của',
      tail: '',
      effects: [
        { icon: 'visibility_off', text: `${name} sẽ không xem được máy chủ, bản sao lưu và nhật ký nữa` },
        { icon: 'logout', text: `${name} bị đăng xuất ngay để quyền mới có hiệu lực` },
        { icon: 'groups', text: `Sau khi bạn duyệt, sẽ còn ${Math.max(techCount - 1, 0)} người giữ quyền kỹ thuật` },
      ],
      done: `Đã gỡ quyền kỹ thuật của ${shortName(user.fullName)}`,
    }
  }
  if (action === 'EXTEND') {
    return {
      ...base,
      verb: 'đổi hạn quyền kỹ thuật của',
      tail: `tới ${until}`,
      effects: [
        { icon: 'event', text: `Quyền của ${name} sẽ có hạn mới là ngày ${until}` },
        { icon: 'groups', text: `Vẫn có ${techCount} người giữ quyền kỹ thuật như bây giờ` },
      ],
      done: `Đã đổi hạn quyền kỹ thuật của ${shortName(user.fullName)}`,
    }
  }
  return {
    ...base,
    verb: 'giao quyền kỹ thuật cho',
    tail: `tới ${until}`,
    effects: [
      { icon: 'visibility', text: `${name} sẽ xem được máy chủ, bản sao lưu và nhật ký` },
      { icon: 'visibility_off', text: `${name} sẽ không đọc được đơn tuyển` },
      { icon: 'event', text: `Quyền này có hạn tới ngày ${until}` },
      user.twoFactorEnabled
        ? { icon: 'verified_user', text: `${name} đã bật xác minh 2 bước` }
        : { icon: 'gpp_maybe', text: `${name} chưa bật xác minh 2 bước, quyền sẽ có hiệu lực sau khi bạn ấy bật` },
      { icon: 'groups', text: `Sau khi bạn duyệt, sẽ có ${techCount + 1} người giữ quyền kỹ thuật` },
    ],
    done: `Đã giao quyền kỹ thuật cho ${shortName(user.fullName)}`,
  }
}

/** Những ai duyệt được: đang giữ quyền kỹ thuật, không phải người gửi, không phải người được nhắc tới. */
export const approversOf = (request: PendingRequest, holders: readonly RoleHolder[]) =>
  holders.filter(
    (holder) =>
      holder.role === 'TECH_ADMIN' && holder.status === 'ACTIVE' && holder.accountStatus === 'ACTIVE' && holder.userId !== request.from.id && holder.userId !== request.about.id,
  )
