// Hình dạng phản hồi GET /public/about (apps/api/src/modules/about/service.ts).

export type OfficialLink = { label: string; url: string }

export type Department = {
  id: string
  name: string
  code: string
  description: string
  /** "Hợp với bạn…", trống thì ẩn. */
  fitFor: string
  memberCount: number
  /** Kênh liên hệ chung của ban (email ban, fanpage, chức danh), KHÔNG phải tên, email, SĐT cá nhân (BR-20, DATA-03). Trống thì ẩn. */
  contact: string
  order: number
}

export type AboutData = {
  name: string
  description: string
  mission: string
  contactEmail: string
  fanpage: string
  officialLinks: OfficialLink[]
  foundedYear: number | null
  office: { name: string; address: string } | null
  /** `name` trống khi người đó chưa đồng ý công khai tên. */
  privacyContacts: { label: string; name: string | null }[]
  memberCount: number
  /** máy chủ gửi được email: quên mật khẩu thì tự xin link, không cần nhắn CLB */
  canSendEmail: boolean
  departments: Department[]
}
