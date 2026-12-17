// Ghi nhật ký OPERATIONS cho triển khai và rollback (O4, docs/02 §11). Chỉ ops/deploy.sh gọi, trong container API:
//   node dist/scripts/recordOperation.js deploy|rollback SUCCESS|FAILURE <tag> <người triển khai>
import { db } from '../db/client.js'
import { audit, AUDIT_ACTIONS, AuditCategory, AuditResult } from '../modules/audit/service.js'

const [operation, result, tag, by] = process.argv.slice(2)
const actions = { deploy: AUDIT_ACTIONS.SYSTEM_DEPLOY, rollback: AUDIT_ACTIONS.SYSTEM_ROLLBACK }

if (!(operation === 'deploy' || operation === 'rollback') || !(result === 'SUCCESS' || result === 'FAILURE') || !tag || !by) {
  console.error('Dùng: recordOperation deploy|rollback SUCCESS|FAILURE <tag> <người triển khai>')
  process.exit(2)
}

try {
  await audit(
    { service: 'deploy' },
    {
      action: actions[operation],
      targetType: 'RELEASE',
      targetId: tag,
      category: AuditCategory.OPERATIONS,
      result: AuditResult[result],
      metadata: { tag, by },
    },
  )
} finally {
  await db.$disconnect()
}
