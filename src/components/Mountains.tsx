import { useMemo } from 'react'

/** Besneeuwde bergen + zachte sneeuwval als vaste achtergrond. */
export function Backdrop({ snow = true }: { snow?: boolean }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        left: (i * 37) % 100,
        size: 2 + ((i * 7) % 4),
        dur: 9 + ((i * 13) % 12),
        delay: -((i * 17) % 20),
        op: 0.25 + ((i * 11) % 5) / 10,
      })),
    [],
  )
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#21437f_0%,#0e2147_35%,#040b1c_80%)]" />
      <div className="absolute -top-20 left-1/2 h-72 w-[140%] -translate-x-1/2 rounded-full bg-ice-400/10 blur-3xl" />
      <svg className="absolute bottom-0 left-0 w-full" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3b5f9b" /><stop offset="1" stopColor="#0e2147" /></linearGradient>
          <linearGradient id="m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#21437f" /><stop offset="1" stopColor="#08142e" /></linearGradient>
          <linearGradient id="m3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0e2147" /><stop offset="1" stopColor="#040b1c" /></linearGradient>
        </defs>
        <path fill="url(#m1)" opacity=".55" d="M0 300 L140 170 L230 240 L380 80 L520 230 L640 150 L760 250 L900 60 L1040 220 L1150 140 L1290 240 L1440 120 L1440 420 L0 420Z" />
        <path fill="#e1f3fc" opacity=".55" d="M380 80 L425 128 L400 122 L385 140 L365 118 L345 128Z M900 60 L950 112 L925 104 L905 124 L885 100 L860 108Z M1440 120 L1410 150 L1395 142 L1380 160 L1360 146Z" />
        <path fill="url(#m2)" opacity=".85" d="M0 340 L120 260 L260 330 L420 200 L560 320 L700 240 L860 330 L1000 210 L1160 320 L1300 250 L1440 300 L1440 420 L0 420Z" />
        <path fill="#e1f3fc" opacity=".35" d="M420 200 L452 228 L436 226 L424 240 L410 226 L392 230Z M1000 210 L1036 240 L1018 236 L1004 252 L990 236 L970 240Z" />
        <path fill="url(#m3)" d="M0 380 L180 320 L340 370 L520 300 L700 372 L900 310 L1080 376 L1260 320 L1440 360 L1440 420 L0 420Z" />
      </svg>
      {snow &&
        flakes.map((f, i) => (
          <span
            key={i}
            className="absolute top-0 rounded-full bg-white"
            style={{ left: `${f.left}%`, width: f.size, height: f.size, opacity: f.op, animation: `snow ${f.dur}s linear ${f.delay}s infinite` }}
          />
        ))}
    </div>
  )
}
