import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './lib/olderSafari.ts'
import { liftSplash } from './lib/splash.ts'
import App from './App.tsx'
import './index.css'

// Bật phông đã tải trước trong index.html.
for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel=preload][as=style]')) link.rel = 'stylesheet'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
liftSplash()
