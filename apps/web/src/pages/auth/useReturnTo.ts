import { useLocation } from 'react-router-dom'

import { DEFAULT_AFTER_LOGIN } from '../../lib/returnTo'

/** Trang đang định vào, các bước vào cổng chuyền tay nhau. Nằm trong state của router nên link từ ngoài không đặt được. */
export const useReturnTo = () => (useLocation().state as { returnTo?: string } | null)?.returnTo ?? DEFAULT_AFTER_LOGIN
