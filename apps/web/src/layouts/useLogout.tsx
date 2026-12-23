import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { LeaveDialog } from '../components/UnsavedGuard'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { anyUnsaved, discardUnsaved, draftSaver, leaveText, type LeaveText, type SaveDraft } from '../hooks/useUnsaved'

/**
 * Đăng xuất từ khung thành viên hoặc quản trị. Còn phần chưa lưu thì hỏi trước khi kết thúc phiên; không đăng xuất được thì
 * ở lại trang và báo. `leaveDialog` là hộp hỏi, đặt ngoài menu vì menu đóng là gỡ ruột của nó.
 */
export function useLogout() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const busy = useRef(false)
  const [asking, setAsking] = useState<{ save: SaveDraft | undefined; ask: LeaveText | undefined } | null>(null)

  async function run() {
    if (busy.current) return
    busy.current = true
    try {
      // Về trang công khai trước khi quên người dùng (FLOW-10), để route guard của trang đang mở không đẩy sang /login.
      // `flushSync`: trang cũ gỡ hẳn rồi mới quên người dùng.
      await logout(() => {
        discardUnsaved()
        return navigate('/', { flushSync: true })
      })
    } catch {
      toast('Tụi mình chưa đăng xuất được, bạn thử lại nhé.', { label: 'Thử lại', onClick: run })
    } finally {
      busy.current = false
    }
  }

  return {
    logout: () => (anyUnsaved() ? setAsking({ save: draftSaver(), ask: leaveText() }) : void run()),
    leaveDialog: (
      <LeaveDialog
        open={asking !== null}
        onSaveDraft={asking?.save}
        ask={asking?.ask}
        onLeave={() => {
          setAsking(null)
          void run()
        }}
        onStay={() => setAsking(null)}
      />
    ),
  }
}
