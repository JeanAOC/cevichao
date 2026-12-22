/**
 * Fondo del login: ingredientes del ceviche que caen una sola vez alrededor de la entrada y se quedan quietos.
 * Solo decorativo (no recibe clics ni lo leen los lectores de pantalla). La caída está en globals.css (`.ingredient`).
 */

const lime = (
  <svg viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="46" fill="#4d7c0f" />
    <circle cx="50" cy="50" r="41" fill="#f7fee7" />
    {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
      <path key={a} d="M50 46 L38 17 Q50 10 62 17 Z" fill="#a3d13a" transform={`rotate(${a} 50 50)`} />
    ))}
    <circle cx="50" cy="50" r="4" fill="#f7fee7" />
  </svg>
)

const shrimp = (
  <svg viewBox="0 0 100 100" fill="none" strokeLinecap="round">
    <path d="M72 28 C45 8 12 30 18 58 C23 82 52 90 68 74" stroke="#f97354" strokeWidth="22" />
    <path d="M52 20 L46 40 M30 30 L40 46 M20 52 L38 56 M27 72 L42 62 M48 84 L50 66" stroke="#fed7c3" strokeWidth="3.5" />
    <path d="M68 74 L90 66 M68 74 L86 86" stroke="#e4532f" strokeWidth="9" />
    <circle cx="70" cy="26" r="3.5" fill="#2b1103" />
    <path d="M76 26 Q94 30 92 48" stroke="#e4532f" strokeWidth="2.5" />
  </svg>
)

const onion = (
  <svg viewBox="0 0 100 100" fill="none" strokeLinecap="round">
    <path d="M14 62 C8 28 40 8 68 18 C92 27 96 56 82 76" stroke="#9d2463" strokeWidth="11" />
    <path d="M27 66 C24 42 44 28 62 33 C76 38 81 55 72 70" stroke="#c74a86" strokeWidth="7" />
  </svg>
)

const chifle = (
  <svg viewBox="0 0 100 100">
    <ellipse cx="50" cy="50" rx="46" ry="30" fill="#e0a526" />
    <ellipse cx="50" cy="50" rx="39" ry="24" fill="#f6cd5b" />
    <path d="M30 50 H70 M40 40 L60 60 M60 40 L40 60" stroke="#d99a1c" strokeWidth="3" strokeLinecap="round" />
  </svg>
)

const cilantro = (
  <svg viewBox="0 0 100 100">
    <path d="M50 96 C48 70 50 52 52 36 M50 66 C40 58 32 56 24 52 M51 58 C60 50 68 46 76 44" stroke="#2f7d4a" strokeWidth="4" fill="none" strokeLinecap="round" />
    <g fill="#3f9b5c">
      <path d="M52 38 C38 34 36 18 46 16 C46 6 62 6 62 16 C74 16 70 34 52 38 Z" />
      <path d="M24 53 C12 56 6 44 14 40 C10 30 24 26 28 36 C40 34 36 52 24 53 Z" />
      <path d="M76 45 C66 36 72 24 80 28 C86 18 98 28 90 36 C98 46 84 54 76 45 Z" />
    </g>
  </svg>
)

// Posiciones pegadas a los bordes para no chocar con el contenido; las de en medio solo aparecen en pantallas anchas
const PIECES = [
  { art: lime, className: 'left-[5%] top-[9%] w-20 sm:w-32', turn: -18 },
  { art: shrimp, className: 'right-[5%] top-[11%] w-20 sm:w-32', turn: 14 },
  { art: onion, className: 'hidden sm:block left-[13%] top-[46%] w-28', turn: -30 },
  { art: chifle, className: 'hidden sm:block right-[12%] top-[50%] w-28', turn: 24 },
  { art: cilantro, className: 'left-[7%] bottom-[5%] w-16 sm:w-28', turn: -22 },
  { art: lime, className: 'right-[6%] bottom-[6%] w-14 sm:w-24', turn: 26 },
]

export default function CevicheBackdrop() {
  return (
    <div className="ceviche-backdrop absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
      {PIECES.map((p, i) => (
        <div key={i} className={`ingredient absolute ${p.className}`}
          style={{ '--turn': `${p.turn}deg`, animationDelay: `${i * 110}ms` } as React.CSSProperties}>
          {p.art}
        </div>
      ))}
    </div>
  )
}
