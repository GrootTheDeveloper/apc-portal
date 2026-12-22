import { createBrowserRouter, RouterProvider } from 'react-router-dom'

import { AuthProvider } from './components/AuthProvider'
import { appRoutes, preloadPage } from './routes'

// Route khai báo ở src/routes.tsx (trang công khai) và src/lib/menu.ts (trang portal, quản trị).
const router = createBrowserRouter(appRoutes)

document.addEventListener('pointerover', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a') : null
  if (link?.origin === window.location.origin) preloadPage(link.pathname)
})

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  )
}
