import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './lib/olderSafari.ts'
import { watchIconFont } from './lib/iconFont.ts'
import { watchInstall } from './lib/install.ts'
import { liftSplash } from './lib/splash.ts'
import App from './App.tsx'
import './index.css'

watchInstall()

// Bật các phông early.js chưa kịp xử lý.
for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel=preload][as=style]')) link.rel = 'stylesheet'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
watchIconFont()
liftSplash()
