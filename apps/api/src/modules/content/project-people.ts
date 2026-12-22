import { db } from '../../db/client.js'
import { PUBLIC_PURPOSES } from '../consent/service.js'

/** Người đang làm một dự án; web chỉ hiện tên, ảnh, phần việc của người còn đồng ý từng thứ. */
export type ProjectPerson = {
  projectId: string
  userId: string
  fullName: string
  avatarUrl: string | null
  /** mã trang Gương mặt; null khi chưa cấp */
  shareCode: string | null
  departmentCode: string | null
  part: string | null
  showsName: boolean
  showsPhoto: boolean
  /** phần việc là thông tin hồ sơ, như ở trang Gương mặt */
  showsPart: boolean
  /** đồng ý hiện tên chung thì mới có trang riêng ở Gương mặt */
  hasPage: boolean
}

/**
 * Người đang làm các dự án này kèm đồng ý hiện tên, ảnh, phần việc: đồng ý chung hoặc đồng ý riêng cho dự án (MEM-12). Người đã
 * rời CLB hoặc ngừng tài khoản không còn tính. Hỏi lại mỗi lần tải, không lưu đệm: thu hồi là mất tên và ảnh ngay (BR-20).
 */
export async function projectPeople(projectIds: string[]): Promise<ProjectPerson[]> {
  const rows = await db.projectMember.findMany({
    where: { projectId: { in: projectIds }, leftAt: null, user: { memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } } },
    orderBy: [{ isMentor: 'asc' }, { since: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { userId: 'asc' }],
    select: {
      projectId: true,
      userId: true,
      part: true,
      isMentor: true,
      user: { select: { fullName: true, avatarUrl: true, shareCode: true, department: { select: { code: true } } } },
    },
  })
  const consents = await db.consentRecord.findMany({
    where: {
      subjectType: 'USER',
      subjectId: { in: rows.map((row) => row.userId) },
      purpose: { in: [...PUBLIC_PURPOSES] },
      revokedAt: null,
      OR: [{ targetType: null, targetId: null }, { targetType: 'PROJECT', targetId: { in: projectIds } }],
    },
    select: { subjectId: true, purpose: true, targetId: true },
  })
  const granted = new Set(consents.map((row) => `${row.purpose} ${row.subjectId} ${row.targetId ?? ''}`))
  return rows.map(({ projectId, userId, part, isMentor, user: { department, ...user } }) => {
    const agreed = (purpose: (typeof PUBLIC_PURPOSES)[number]) => granted.has(`${purpose} ${userId} `) || granted.has(`${purpose} ${userId} ${projectId}`)
    return {
      projectId,
      userId,
      ...user,
      departmentCode: department?.code ?? null,
      part: part ?? (isMentor ? 'Người hướng dẫn' : null),
      showsName: agreed('PUBLIC_NAME'),
      showsPhoto: agreed('PUBLIC_PHOTO'),
      showsPart: agreed('PUBLIC_PROFILE'),
      hasPage: granted.has(`PUBLIC_NAME ${userId} `),
    }
  })
}
