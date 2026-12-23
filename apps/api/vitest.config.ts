import path from 'node:path'

import { config } from 'dotenv'
import { defineConfig } from 'vitest/config'

// Test đọc DATABASE_URL từ .env ở gốc repo (CI truyền biến môi trường trực tiếp).
config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true })

const exclude = ['dist/**', 'node_modules/**']
/** Các tệp so số đếm hoặc sửa thiết lập chung của cả CLB, nên chạy sau cùng, khi không còn tệp nào khác đang ghi vào database. */
const wholeClub = ['src/modules/overview/overview.test.ts', 'src/modules/website/settings.test.ts']
/** Thu hồi mọi phiên trong database, nên chạy một mình ở lượt cuối. */
const signOutAll = ['src/modules/accounts/revokeAll.test.ts']
/** Gọi mọi route, dùng chung mã ban Truyền thông với tệp khác, nên cũng chạy một mình. */
const everyRoute = ['test/routes.test.ts']
/** Bàn giao gom việc của mọi ban đang có, nên chạy một mình: tệp khác xóa ban của nó giữa chừng là hỏng. */
const everyDepartment = ['src/modules/handover/handover.test.ts']

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'api', exclude: [...exclude, ...wholeClub, ...signOutAll, ...everyRoute, ...everyDepartment], sequence: { groupOrder: 0 } } },
      { test: { name: 'ca-clb', include: wholeClub, exclude, sequence: { groupOrder: 1 } } },
      { test: { name: 'dang-xuat-ca-clb', include: signOutAll, exclude, sequence: { groupOrder: 2 } } },
      { test: { name: 'moi-route', include: everyRoute, exclude, sequence: { groupOrder: 3 } } },
      { test: { name: 'moi-ban', include: everyDepartment, exclude, sequence: { groupOrder: 4 } } },
    ],
  },
})
