import { PORTAL_MENU, PORTAL_RAIL } from '../lib/menu'
import { AreaLayout } from './AreaLayout'

/** Khung các trang /portal/* (Sitemap mục 7). Menu sửa ở `PORTAL_MENU`, `PORTAL_RAIL` trong src/lib/menu.ts. */
export function PortalLayout() {
  return <AreaLayout title="Portal" root="/portal" menu={PORTAL_MENU} rail={PORTAL_RAIL} />
}
