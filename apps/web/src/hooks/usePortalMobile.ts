import { useSyncExternalStore } from 'react'

const WIDE = '(min-width: 640px)'

function subscribe(onChange: () => void) {
  const media = window.matchMedia(WIDE)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

export function usePortalMobile() {
  return useSyncExternalStore(subscribe, () => !window.matchMedia(WIDE).matches, () => false)
}
