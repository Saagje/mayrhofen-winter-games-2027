import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider, useApp } from './lib/app'
import { isConfigured } from './lib/supabase'
import { Layout } from './components/Layout'
import { Spinner, Toaster } from './components/ui'
import { Backdrop } from './components/Mountains'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'

const Standings = lazy(() => import('./pages/Standings'))
const Votes = lazy(() => import('./pages/Votes'))
const Photos = lazy(() => import('./pages/Photos'))
const Ski = lazy(() => import('./pages/Ski'))
const Predictions = lazy(() => import('./pages/Predictions'))
const Expenses = lazy(() => import('./pages/Expenses'))
const Profile = lazy(() => import('./pages/Profile'))
const More = lazy(() => import('./pages/More'))
const Finale = lazy(() => import('./pages/Finale'))
const Admin = lazy(() => import('./pages/admin/Admin'))
const Morning = lazy(() => import('./pages/Morning'))
const Quotes = lazy(() => import('./pages/Quotes'))
const DumbThings = lazy(() => import('./pages/DumbThings'))
const Bingo = lazy(() => import('./pages/Bingo'))
const Challenges = lazy(() => import('./pages/Challenges'))
const Duels = lazy(() => import('./pages/Duels'))
const Drinks = lazy(() => import('./pages/Drinks'))
const Fines = lazy(() => import('./pages/Fines'))
const Wrapped = lazy(() => import('./pages/Wrapped'))
const Info = lazy(() => import('./pages/Info'))
const Conditions = lazy(() => import('./pages/Conditions'))
const MapPage = lazy(() => import('./pages/MapPage'))
const Badges = lazy(() => import('./pages/Badges'))
const Wheel = lazy(() => import('./pages/Wheel'))
const Duos = lazy(() => import('./pages/Duos'))
const Schedule = lazy(() => import('./pages/Schedule'))
const Packing = lazy(() => import('./pages/Packing'))
const Survey = lazy(() => import('./pages/Survey'))
const Falls = lazy(() => import('./pages/Falls'))
const Fingers = lazy(() => import('./pages/Fingers'))
const Dice = lazy(() => import('./pages/Dice'))

function Gate() {
  const { ready, meId, me, loadError, logout } = useApp()
  if (loadError)
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <Backdrop />
        <div className="card max-w-md p-6 text-center">
          <p className="mb-2 text-4xl">🌨️</p>
          <p className="mb-1 font-bold">Kan de gegevens niet laden</p>
          <p className="mb-4 text-sm text-white/60">{loadError}</p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={() => location.reload()}>Opnieuw proberen</button>
            <button className="btn-ghost flex-1" onClick={logout}>Uitloggen</button>
          </div>
        </div>
      </div>
    )
  if (!ready)
    return (
      <div className="grid min-h-dvh place-items-center">
        <Backdrop />
        <div className="text-center">
          <div className="mb-2 text-5xl">🏔️</div>
          <Spinner label="Winter Games laden…" />
        </div>
      </div>
    )
  if (!meId || !me) return <Login />
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/finale" element={<Finale />} />
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="klassement" element={<Standings />} />
          <Route path="stemmen" element={<Votes />} />
          <Route path="fotos" element={<Photos />} />
          <Route path="ski" element={<Ski />} />
          <Route path="voorspellingen" element={<Predictions />} />
          <Route path="uitgaven" element={<Expenses />} />
          <Route path="profiel/:id?" element={<Profile />} />
          <Route path="meer" element={<More />} />
          <Route path="ochtend" element={<Morning />} />
          <Route path="uitspraken" element={<Quotes />} />
          <Route path="domme-dingen" element={<DumbThings />} />
          <Route path="bingo" element={<Bingo />} />
          <Route path="opdrachten" element={<Challenges />} />
          <Route path="duels" element={<Duels />} />
          <Route path="drankjes" element={<Drinks />} />
          <Route path="boetepot" element={<Fines />} />
          <Route path="wrapped/:id?" element={<Wrapped />} />
          <Route path="info" element={<Info />} />
          <Route path="pistes" element={<Conditions />} />
          <Route path="kaart" element={<MapPage />} />
          <Route path="prestaties" element={<Badges />} />
          <Route path="rad" element={<Wheel />} />
          <Route path="duos" element={<Duos />} />
          <Route path="programma" element={<Schedule />} />
          <Route path="paklijst" element={<Packing />} />
          <Route path="enquete" element={<Survey />} />
          <Route path="valmeter" element={<Falls />} />
          <Route path="vingeren" element={<Fingers />} />
          <Route path="mexen" element={<Dice />} />
          <Route path="beheer" element={<Admin />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

function NotConfigured() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <Backdrop />
      <div className="card max-w-md p-6">
        <h1 className="h-display mb-2 text-2xl">Bijna klaar ⚙️</h1>
        <p className="text-white/70">
          De app is nog niet gekoppeld aan de database. Stel de omgevingsvariabelen <code className="text-orange-300">VITE_SUPABASE_URL</code> en <code className="text-orange-300">VITE_SUPABASE_ANON_KEY</code> in bij je hostingpartij en publiceer opnieuw. Zie <b>HANDLEIDING.md</b>.
        </p>
      </div>
    </div>
  )
}

export default function App() {
  if (!isConfigured) return <NotConfigured />
  return (
    <BrowserRouter>
      <AppProvider>
        <Toaster />
        <Gate />
      </AppProvider>
    </BrowserRouter>
  )
}
