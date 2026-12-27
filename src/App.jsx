import React, { Suspense, lazy } from 'react'
import { Routes, Route, Outlet, useParams, useLocation, Link } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext.jsx'
import { LibraryProvider } from './contexts/LibraryContext.jsx'
import { ToastProvider }   from './components/ui/Toast.jsx'
import ErrorBoundary       from './components/ui/ErrorBoundary.jsx'
import Loading             from './components/ui/Loading.jsx'
import SessionBanner       from './components/ui/SessionBanner.jsx'
import AppShellV6          from './components/editor/AppShellV6.jsx'
import LoginScreen         from './components/layout/LoginScreen.jsx'
import LibraryGrid         from './components/layout/LibraryGrid.jsx'
import LibraryView         from './components/layout/LibraryView.jsx'

const PageEditor    = lazy(() => import('./components/editor/PageEditor.jsx'))
const DatabaseRoute = lazy(() => import('./components/database/DatabaseRoute.jsx'))

/**
 * Moldura de uma biblioteca: carrega os dados uma vez e mantém barra
 * lateral, busca, comentários e presença entre as telas.
 */
function LibraryLayout() {
  const { libId }    = useParams()
  const { pathname } = useLocation()
  return (
    <LibraryProvider key={libId} libId={libId}>
      <AppShellV6>
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<Loading icon="📖" />}><Outlet /></Suspense>
        </ErrorBoundary>
      </AppShellV6>
    </LibraryProvider>
  )
}

function NotFound() {
  return (
    <div className="min-h-dvh bg-fundo flex flex-col items-center justify-center gap-4">
      <span className="text-5xl">🔍</span>
      <p className="font-serif text-card text-xl">Página não encontrada</p>
      <Link to="/" className="btn-secundario">← Suas bibliotecas</Link>
    </div>
  )
}

function AppRoutes() {
  const { isAuthenticated } = useAuth()
  if (!isAuthenticated) return <LoginScreen />

  return (
    <>
      <SessionBanner />
      <Routes>
        <Route path="/" element={<LibraryGrid />} />
        <Route path="/biblioteca/:libId" element={<LibraryLayout />}>
          <Route index element={<LibraryView />} />
          <Route path="pagina/:pageId" element={<PageEditor />} />
          <Route path="database/:dbId" element={<DatabaseRoute />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}
