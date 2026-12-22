export type DocumentRole = 'MEMBER' | 'DEPARTMENT_MANAGER' | 'BOARD' | 'TECH_ADMIN'
export type ScanStatus = 'PENDING' | 'CLEAN' | 'REJECTED'
export type DocumentItem = {
  id: string
  title: string
  description: string | null
  category: string
  departmentId: string | null
  department: { id: string; name: string; code: string; status: 'ACTIVE' | 'ARCHIVED' } | null
  scope: 'DEPARTMENT' | 'CLUB'
  allowedRoles: DocumentRole[]
  status: 'ACTIVE' | 'ARCHIVED'
  linkUrl: string | null
  eventId: string | null
  projectId: string | null
  createdBy: { fullName: string }
  archivedAt: string | null
  archivedBy: { fullName: string } | null
  /** hạn lấy lại của tài liệu đã cất */
  restoreUntil: string | null
  createdAt: string
  updatedAt: string
  currentVersion: {
    id: string
    versionNumber: number
    originalName: string
    mimeType: string
    size: number
    scanStatus: ScanStatus
    note: string | null
    createdAt: string
    uploadedBy: { id: string; fullName: string }
  } | null
}

export type DocumentVersion = {
  id: string
  versionNumber: number
  createdAt: string
  note: string | null
  isCurrent: boolean
  storedFile: { originalName: string; mimeType: string; size: number; scanStatus: ScanStatus }
  uploadedBy: { id: string; fullName: string }
}

export type DocumentTargets = {
  events: { id: string; title: string; startAt: string }[]
  projects: { id: string; title: string }[]
}

export const downloadUrl = (documentId: string, versionId: string) => `/api/portal/documents/${documentId}/versions/${versionId}/download`
