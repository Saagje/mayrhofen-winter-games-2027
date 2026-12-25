import { Suspense, useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { House, Trophy, Vote, Camera, Ellipsis } from 'lucide-react'
import { Backdrop } from './Mountains'
import { useApp } from '../lib/app'
import { PageBoundary } from './PageBoundary'
import { Spinner } from './ui'

const items = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/klassement', label: 'Klassement', icon: Trophy },
  { to: '/stemmen', label: 'Stemmen', icon: Vote },
  { to: '/fotos', label: "Foto's", icon: Camera },
  { to: '/meer', label: 'Meer', icon: Ellipsis },
]

const moreRoutes = ['/meer', '/programma', '/paklijst', '/enquete', '/valmeter', '/vingeren', '/mexen', '/ochtend', '/uitspraken', '/domme-dingen', '/bingo', '/opdrachten', '/duels', '/drankjes', '/boetepot', '/wrapped', '/info', '/pistes', '/kaart', '/prestaties', '/rad', '/duos', '/ski', '/voorspellingen', '/uitgaven', '/profiel', '/beheer']

import { applyUpdateIfPending } from '../lib/updater'
import { Intro } from './Intro'
import { FeedbackButton } from './FeedbackButton'
import { OfflineBar } from './OfflineBar'
import { logPageView } from '../lib/telemetry'

export function Layout() {
  const { pathname } = useLocation()
  const { settings } = useApp()
  // Elke pagina begint bovenaan (ook na openen of terug naar Home).
  useEffect(() => {
    window.scrollTo(0, 0)
    applyUpdateIfPending()
    logPageView(pathname)
  }, [pathname])
  return (
    <div className="relative min-h-dvh">
      <Backdrop />
      <Intro />
      <FeedbackButton />
      <OfflineBar />
      {/* Effen balk achter de klok/notch, zodat er niets onleesbaar onder de statusbalk schuift. */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[env(safe-area-inset-top)] bg-navy-900" />
      <main className="mx-auto max-w-2xl px-4 pb-32">
        {settings?.finale_active && pathname !== '/finale' && (
          <NavLink to="/finale" className="mt-[calc(env(safe-area-inset-top)+0.75rem)] block rounded-2xl bg-gradient-to-r from-orange-500 to-gold px-4 py-3 text-center font-bold text-navy-900 shadow-lg">
            🎉 De Finaleavond is begonnen! Tik hier voor de Awardshow
          </NavLink>
        )}
        <PageBoundary key={pathname}>
          <Suspense fallback={<Spinner />}>
            <Outlet />
          </Suspense>
        </PageBoundary>
      </main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-navy-900/85 backdrop-blur-xl">
        <ul className="mx-auto flex max-w-2xl justify-around px-2 pt-2 pb-2">
          {items.map(({ to, label, icon: Icon, end }) => {
            const forceActive = to === '/meer' && moreRoutes.some((r) => pathname.startsWith(r))
            return (
              <li key={to} className="flex-1">
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-semibold transition ${isActive || forceActive ? 'text-orange-400' : 'text-white/60'}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={`grid h-8 w-12 place-items-center rounded-full transition ${isActive || forceActive ? 'bg-orange-500/15' : ''}`}>
                        <Icon size={22} strokeWidth={isActive || forceActive ? 2.5 : 2} />
                      </span>
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
