import type { FastifyInstance } from 'fastify'

import { currentUser, requireRole } from '../auth/rbac.js'
import { getAuditLog, getAuditLogAsIncident, listAuditLogs, searchAuditLogsAsIncident } from './logs.service.js'

/** Xem nhật ký (B4). Chỉ đọc: không có API sửa, xóa. */
export async function auditRoutes(app: FastifyInstance) {
  const viewers = { preHandler: requireRole('BOARD', 'TECH_ADMIN') }
  app.get('/admin/audit-logs', viewers, (request) => listAuditLogs(currentUser(request), request.query))
  app.get('/admin/audit-logs/:id', viewers, getAuditLog)
  // Quyền INCIDENT: mã sự cố và lý do nằm trong body, không đặt trên URL vì URL bị ghi log (cùng cách với O3).
  app.post('/admin/audit-logs/search', viewers, searchAuditLogsAsIncident)
  app.post('/admin/audit-logs/:id/metadata', viewers, getAuditLogAsIncident)
}
