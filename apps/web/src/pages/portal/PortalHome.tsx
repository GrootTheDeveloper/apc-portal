import { Navigate } from 'react-router-dom'

import { useAuth } from '../../hooks/useAuth'
import { portalHome } from '../../lib/auth'

/** /portal: Bảng tin, hoặc trang của cựu thành viên. */
export function PortalHome() {
  return <Navigate to={portalHome(useAuth().user)} replace />
}
