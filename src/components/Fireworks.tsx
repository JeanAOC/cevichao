'use client'

import { useEffect, useRef } from 'react'
import { newYearNumber } from '@/lib/newyear'

/**
 * Fuegos artificiales y confeti con física real, dibujados en un canvas (sin librerías):
 *  - un cohete sale de abajo, sube frenando y estalla en un punto del cielo;
 *  - el estallido tiene una forma: cada chispa sale disparada hacia su lugar de la forma, la fricción la frena
 *    y la gravedad la hace caer mientras se apaga, dejando una estela. El brillo es aditivo ('lighter');
 *  - de vez en cuando dos cañones disparan confeti desde los costados: papelitos que giran y se voltean al caer.
 * Solo se ve en modo Año Nuevo (`.ny-fw` en globals.css), sin «reducir movimiento». Se usa solo en el login:
 * va dentro de un contenedor `relative overflow-hidden` y el contenido encima con `relative z-10`.
 */

// ───────── Ajustes (para subir o bajar la intensidad) ─────────
const CONFETTI_EVERY = [9, 15]      // segundos entre un disparo de los cañones y el siguiente (mín, máx)
const CONFETTI_SECONDS = 0.8        // cuánto dura cada disparo
const CONFETTI_PER_SIDE = 1.4       // papelitos por cuadro y por cañón (computadora); en celular, la mitad
const YEAR_CHANCE = 0.1             // probabilidad de que los demás estallidos también escriban el año («2027»); el primero siempre lo hace

type Shape =
  | 'peony' | 'ring' | 'heart' | 'star' | 'willow' | 'spiral' | 'saturn'
  | 'flower' | 'butterfly' | 'infinity' | 'moon' | 'sun' | 'sparkle' | 'year'
type Spark = { x: number; y: number; small?: boolean }

const rad = (deg: number) => (deg * Math.PI) / 180
const rand = (a: number, b: number) => a + Math.random() * (b - a)

/** Puntos del año («2027») sacados de un texto dibujado fuera de pantalla; se calcula una vez. */
let yearPoints: { x: number; y: number; w: number }[] | null = null
function yearShape(): { x: number; y: number; w: number }[] {
  if (yearPoints) return yearPoints
  const c = document.createElement('canvas')
  c.width = 300; c.height = 100
  const g = c.getContext('2d')!
  g.font = '900 84px system-ui, sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillStyle = '#000'
  const text = String(newYearNumber())
  g.fillText(text, 150, 52)
  const width = Math.max(g.measureText(text).width, 1)
  const { data } = g.getImageData(0, 0, 300, 100)
  const pts: { x: number; y: number; w: number }[] = []
  for (let y = 0; y < 100; y += 5) for (let x = 0; x < 300; x += 5) if (data[(y * 300 + x) * 4 + 3] > 128) pts.push({ x: x - 150, y: y - 50, w: width })
  yearPoints = pts
  return pts
}

/** Puntos de la forma, como desplazamiento (px) desde el centro del estallido. */
function shapeOf(shape: Shape, r: number): Spark[] {
  const pts: Spark[] = []
  switch (shape) {
    case 'peony': // esfera: anillo grande + anillo chico adentro
      for (let i = 0; i < 20; i++) pts.push({ x: r * Math.sin(rad(i * 18)), y: -r * Math.cos(rad(i * 18)) })
      for (let i = 0; i < 10; i++) pts.push({ x: r * 0.5 * Math.sin(rad(i * 36 + 18)), y: -r * 0.5 * Math.cos(rad(i * 36 + 18)), small: true })
      break
    case 'ring':
      for (let i = 0; i < 28; i++) pts.push({ x: r * Math.cos(rad(i * (360 / 28))), y: r * Math.sin(rad(i * (360 / 28))) })
      break
    case 'heart': // corazón (curva paramétrica clásica)
      for (let i = 0; i < 32; i++) {
        const t = rad(i * (360 / 32)), k = r / 17
        pts.push({
          x: k * 16 * Math.sin(t) ** 3,
          y: -k * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
        })
      }
      break
    case 'star': { // estrella de 5 puntas: vértices y puntos intermedios de cada lado
      const v = Array.from({ length: 10 }, (_, i) => {
        const rr = i % 2 === 0 ? r : r * 0.42
        return { x: rr * Math.sin(rad(i * 36)), y: -rr * Math.cos(rad(i * 36)) }
      })
      v.forEach((p, i) => {
        const q = v[(i + 1) % 10]
        pts.push(p, { x: p.x * 0.67 + q.x * 0.33, y: p.y * 0.67 + q.y * 0.33 }, { x: p.x * 0.33 + q.x * 0.67, y: p.y * 0.33 + q.y * 0.67 })
      })
      break
    }
    case 'willow': // sauce llorón: abanico que luego cuelga
      for (let i = 0; i < 28; i++) {
        const rr = r * (0.7 + 0.3 * ((i * 7) % 5) / 4)
        pts.push({ x: rr * Math.sin(rad(i * (360 / 28))), y: -rr * Math.cos(rad(i * (360 / 28))) * 0.85 })
      }
      break
    case 'spiral': // espiral de dos brazos
      for (let i = 0; i < 30; i++) {
        const arm = i % 2, k = Math.floor(i / 2) / 15
        const a = rad(k * 300 + arm * 180)
        pts.push({ x: r * (0.15 + 0.85 * k) * Math.cos(a), y: r * (0.15 + 0.85 * k) * Math.sin(a) })
      }
      break
    case 'saturn': { // esfera pequeña + anillo inclinado
      for (let i = 0; i < 8; i++) pts.push({ x: r * 0.3 * Math.cos(rad(i * 45)), y: r * 0.3 * Math.sin(rad(i * 45)), small: true })
      const tilt = rad(-25)
      for (let i = 0; i < 26; i++) {
        const ex = r * 1.1 * Math.cos(rad(i * (360 / 26))), ey = r * 0.32 * Math.sin(rad(i * (360 / 26)))
        pts.push({ x: ex * Math.cos(tilt) - ey * Math.sin(tilt), y: ex * Math.sin(tilt) + ey * Math.cos(tilt) })
      }
      break
    }
    case 'flower': // flor de 5 pétalos (curva «rosa»)
      for (let i = 0; i < 40; i++) {
        const t = rad(i * (180 / 40)), rr = r * Math.cos(5 * t)
        pts.push({ x: rr * Math.cos(t), y: rr * Math.sin(t) })
      }
      for (let i = 0; i < 6; i++) pts.push({ x: r * 0.12 * Math.cos(rad(i * 60)), y: r * 0.12 * Math.sin(rad(i * 60)), small: true })
      break
    case 'butterfly': { // mariposa (curva de Temple Fay)
      const k = r / 4.2
      for (let i = 0; i < 84; i++) {
        const t = (i / 84) * 12 * Math.PI
        const m = Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) - Math.sin(t / 12) ** 5
        pts.push({ x: k * Math.sin(t) * m, y: -k * Math.cos(t) * m })
      }
      break
    }
    case 'infinity': // lemniscata (∞)
      for (let i = 0; i < 34; i++) {
        const t = rad(i * (360 / 34)), d = 1 + Math.sin(t) ** 2
        pts.push({ x: (r * 1.25 * Math.cos(t)) / d, y: (r * 1.25 * Math.sin(t) * Math.cos(t)) / d })
      }
      break
    case 'moon': { // luna creciente: arco grande por fuera y arco chico por dentro
      const d = r * 0.5, rho = r * 0.8
      for (let i = 0; i < 26; i++) { const t = rad(52 + (256 * i) / 25); pts.push({ x: r * Math.cos(t), y: r * Math.sin(t) }) }
      for (let i = 0; i < 16; i++) { const s = rad(83 + (194 * i) / 15); pts.push({ x: d + rho * Math.cos(s), y: rho * Math.sin(s) }) }
      break
    }
    case 'sun': // sol: centro y rayos largos y cortos
      for (let i = 0; i < 8; i++) pts.push({ x: r * 0.22 * Math.cos(rad(i * 45)), y: r * 0.22 * Math.sin(rad(i * 45)), small: true })
      for (let i = 0; i < 14; i++) {
        const a = rad(i * (360 / 14)), long = i % 2 === 0
        for (const f of long ? [0.5, 0.78, 1.05] : [0.5, 0.72]) pts.push({ x: r * f * Math.cos(a), y: r * f * Math.sin(a) })
      }
      break
    case 'sparkle': // destello de 4 puntas (astroide)
      for (let i = 0; i < 32; i++) {
        const t = rad(i * (360 / 32))
        pts.push({ x: r * Math.cos(t) ** 3, y: r * Math.sin(t) ** 3 })
      }
      break
    case 'year': { // el año, escrito con chispas
      const yp = yearShape()
      const s = (r * 2.5) / yp[0].w
      for (const p of yp) pts.push({ x: p.x * s, y: p.y * s })
      break
    }
  }
  return pts
}

const SHAPES: Shape[] = [
  'peony', 'ring', 'heart', 'star', 'willow', 'spiral', 'saturn',
  'flower', 'butterfly', 'infinity', 'moon', 'sun', 'sparkle',
]
const COLORS = ['#f4c95d', '#ff6fa5', '#4fd6c4', '#8aa2ff', '#ffa45c', '#c58bff']
const CONFETTI_COLORS = ['#f4c95d', '#ff6fa5', '#4fd6c4', '#6f8cff', '#ffffff', '#ffa45c', '#c58bff', '#e8508a']
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/** Puntito con brillo (centro blanco, color, desvanecido), dibujado una vez por color. */
const sprites = new Map<string, HTMLCanvasElement>()
function spriteOf(color: string): HTMLCanvasElement {
  let s = sprites.get(color)
  if (!s) {
    s = document.createElement('canvas')
    s.width = s.height = 48
    const g = s.getContext('2d')!
    const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(0.18, '#ffffff')
    grad.addColorStop(0.45, color)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 48, 48)
    sprites.set(color, s)
  }
  return s
}

interface Particle {
  x: number; y: number; vx: number; vy: number
  drag: number; grav: number
  age: number; life: number
  size: number; sprite: HTMLCanvasElement; color: string
  /** Brillo máximo (el destello del estallido va más fuerte) */
  peak: number
}
interface Rocket {
  x0: number; y0: number; tx: number; ty: number; drift: number
  age: number; dur: number
  color: string; shape: Shape; r: number
  px: number; py: number
}
/** Papelito de confeti: gira, se voltea (tilt) y cae despacio */
interface Paper {
  x: number; y: number; vx: number; vy: number
  rot: number; spin: number; tilt: number; tiltSpeed: number; phase: number
  w: number; h: number; round: boolean; color: string
  age: number; life: number
}

/** `always`: también fuera de temporada (por ejemplo en «Tu año en Pedidos»). `yearFirst`: el primer fuego escribe el año. */
export default function Fireworks({ always = false, yearFirst = true }: { always?: boolean; yearFirst?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    // Solo en modo Año Nuevo (o si se pide siempre) y si la persona no pidió «reducir movimiento»
    if (!always && !document.documentElement.hasAttribute('data-newyear')) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = wrap.current, cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!el || !cv || !ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const phone = window.innerWidth < 640
    let W = 0, H = 0
    const resize = () => {
      W = el.clientWidth; H = el.clientHeight
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)

    const rockets: Rocket[] = []
    const parts: Particle[] = []
    const papers: Paper[] = []
    const maxParts = phone ? 380 : 700
    const maxPapers = phone ? 140 : 280
    const maxRockets = phone ? 2 : 3
    let spawnIn = 0.3
    let volleyIn = 2.2 // primer disparo de confeti
    let volley = 0     // segundos que le quedan al disparo en curso
    let emit = 0       // papelitos pendientes de lanzar (fracción)
    let last = performance.now()
    let raf = 0

    let first = yearFirst // el primer fuego de cada carga o recarga escribe el año
    const launch = () => {
      const shape: Shape = first || Math.random() < YEAR_CHANCE ? 'year' : pick(SHAPES)
      first = false
      // En el celular el login ocupa casi todo: ahí explotan arriba, donde hay espacio libre
      const ty = H * (phone ? 0.05 + Math.random() * 0.2 : 0.08 + Math.random() * 0.54)
      const unit = phone ? W * 0.2 : Math.min(W, H) * 0.15
      let x = W * (0.08 + Math.random() * 0.84)
      // El año es ancho: en computadora se escribe a un lado para que el formulario no lo tape
      if (shape === 'year' && !phone) x = W * (Math.random() < 0.5 ? rand(0.14, 0.22) : rand(0.78, 0.86))
      rockets.push({
        x0: x, y0: H + 10, tx: x, ty, drift: (Math.random() - 0.5) * 70,
        age: 0, dur: 0.75 + ((H - ty) / H) * 0.6,
        color: pick(COLORS), shape, r: unit * (0.8 + Math.random() * 0.5) * (shape === 'year' ? 1.25 : 1),
        px: x, py: H + 10,
      })
    }

    const explode = (rk: Rocket) => {
      const willow = rk.shape === 'willow'
      const year = rk.shape === 'year'
      const drag = willow ? 0.955 : 0.93 // fricción por cuadro (a 60 fps)
      // Gravedad: px por cuadro². El año cae poco para que se alcance a leer
      const grav = (willow ? 0.075 : year ? 0.018 : 0.05) * (rk.r / 110)
      const sprite = spriteOf(rk.color), white = spriteOf('#ffe9b0')
      // Destello del estallido
      parts.push({ x: rk.tx, y: rk.ty, vx: 0, vy: 0, drag: 1, grav: 0, age: 0, life: 0.35, size: rk.r * 0.9, sprite: white, color: '#ffe9b0', peak: 0.9 })
      for (const p of shapeOf(rk.shape, rk.r)) {
        const jitter = year ? 1 : 0.94 + Math.random() * 0.12
        // La velocidad inicial hace que, frenada por la fricción, la chispa llegue justo a su lugar de la forma
        parts.push({
          x: rk.tx, y: rk.ty,
          vx: p.x * (1 - drag) * jitter, vy: p.y * (1 - drag) * jitter,
          drag, grav,
          age: 0, life: (willow ? 3 : year ? 2.6 : 1.7) + Math.random() * 0.9,
          size: (p.small ? 8 : year ? 9 : 13) * (0.9 + Math.random() * 0.3) * (phone ? 0.9 : 1),
          sprite: p.small ? white : sprite, color: p.small ? '#ffe9b0' : rk.color, peak: 1,
        })
      }
    }

    /** Un papelito disparado desde un costado (side 0 = izquierda, 1 = derecha), con abanico de unos 55° */
    const shoot = (side: 0 | 1) => {
      const sc = Math.min(Math.max(Math.min(W, H) / 800, 0.6), 1.2)
      const a = rad(60 + (Math.random() - 0.5) * 55)
      const sp = rand(11, 21) * sc
      const round = Math.random() < 0.3
      const w = (round ? rand(5, 8) : rand(8, 13)) * (phone ? 0.85 : 1)
      papers.push({
        x: side === 0 ? -6 : W + 6, y: H * rand(0.55, 0.95),
        vx: (side === 0 ? 1 : -1) * Math.cos(a) * sp, vy: -Math.sin(a) * sp,
        rot: rand(0, 6.28), spin: rand(-0.25, 0.25), tilt: rand(0, 6.28), tiltSpeed: rand(0.08, 0.25), phase: rand(0, 6.28),
        w, h: round ? w : w * rand(0.4, 0.6), round, color: pick(CONFETTI_COLORS),
        age: 0, life: rand(3.5, 5),
      })
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const k = dt * 60 // cuadros "de 60 fps" que pasaron: así la física va igual a cualquier velocidad

      spawnIn -= dt
      if (spawnIn <= 0) {
        if (rockets.length < maxRockets && parts.length < maxParts * 0.6) launch()
        spawnIn = (phone ? 0.8 : 0.5) + Math.random() * 1.0
      }

      // Cañones de confeti: de vez en cuando disparan unos instantes desde los dos costados
      volleyIn -= dt
      if (volleyIn <= 0) { volley = CONFETTI_SECONDS; volleyIn = rand(CONFETTI_EVERY[0], CONFETTI_EVERY[1]) }
      if (volley > 0) {
        volley -= dt
        emit += (phone ? CONFETTI_PER_SIDE / 2 : CONFETTI_PER_SIDE) * k
        while (emit >= 1) {
          emit -= 1
          if (papers.length + 2 > maxPapers) break
          shoot(0); shoot(1)
        }
      }

      // Se borra todo y se redibuja: las estelas son rayitas calculadas con la velocidad (sin rastros fantasma)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.clearRect(0, 0, W, H)

      // Confeti (se dibuja normal, con su color; los fuegos van encima con brillo)
      for (let i = papers.length - 1; i >= 0; i--) {
        const c = papers[i]
        c.age += dt
        if (c.age >= c.life || c.y > H + 20) { papers.splice(i, 1); continue }
        c.vx *= Math.pow(0.975, k)
        c.vy = Math.min(c.vy + 0.2 * k, 2.6) // cae con "velocidad límite": flota como papel
        c.x += (c.vx + Math.sin(c.age * 5 + c.phase) * 0.5) * k
        c.y += c.vy * k
        c.rot += c.spin * k
        c.tilt += c.tiltSpeed * k
        const fade = c.age > c.life * 0.75 ? 1 - (c.age - c.life * 0.75) / (c.life * 0.25) : 1
        const cs = Math.cos(c.rot), sn = Math.sin(c.rot), sy = Math.cos(c.tilt) // sy: se "voltea" al girar
        ctx.setTransform(dpr * cs, dpr * sn, -dpr * sn * sy, dpr * cs * sy, dpr * c.x, dpr * c.y)
        ctx.globalAlpha = Math.max(fade, 0) * 0.95
        ctx.fillStyle = c.color
        if (c.round) { ctx.beginPath(); ctx.arc(0, 0, c.w / 2, 0, Math.PI * 2); ctx.fill() }
        else ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'

      // Cohetes: suben frenando y dejan un hilo de brillo
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i]
        rk.age += dt
        const p = Math.min(rk.age / rk.dur, 1)
        const e = 1 - Math.pow(1 - p, 2.2)
        const x = rk.tx + rk.drift * (1 - e), y = rk.y0 + (rk.ty - rk.y0) * e
        const vx = (x - rk.px) / Math.max(k, 0.001), vy = (y - rk.py) / Math.max(k, 0.001) // px por cuadro
        const grad = ctx.createLinearGradient(x, y, x - vx * 14, y - vy * 14)
        grad.addColorStop(0, '#ffffff')
        grad.addColorStop(0.3, rk.color)
        grad.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.globalAlpha = 0.95
        ctx.strokeStyle = grad
        ctx.lineWidth = 3
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - vx * 14, y - vy * 14); ctx.stroke()
        ctx.drawImage(spriteOf(rk.color), x - 7, y - 7, 14, 14)
        rk.px = x; rk.py = y
        if (p >= 1) { explode(rk); rockets.splice(i, 1) }
      }

      // Chispas
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i]
        q.age += dt
        if (q.age >= q.life) { parts.splice(i, 1); continue }
        const f = Math.pow(q.drag, k)
        q.vx *= f
        q.vy = q.vy * f + q.grav * k
        q.x += q.vx * k
        q.y += q.vy * k
        const t = q.age / q.life
        let a = q.peak * Math.pow(1 - t, 1.2)
        if (t > 0.55) a *= 0.55 + Math.random() * 0.45 // titilan al apagarse
        const sz = q.size * (1 - t * 0.55)
        ctx.globalAlpha = a
        // Estela: una rayita hacia atrás, tan larga como la velocidad (las que caen rápido dejan más rastro)
        const tail = 6
        if (q.drag < 1 && Math.abs(q.vx) + Math.abs(q.vy) > 0.4) {
          ctx.globalAlpha = a * 0.55
          ctx.strokeStyle = q.color
          ctx.lineWidth = Math.max(1.2, sz * 0.2)
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * tail, q.y - q.vy * tail); ctx.stroke()
          ctx.globalAlpha = a
        }
        ctx.drawImage(q.sprite, q.x - sz / 2, q.y - sz / 2, sz, sz)
      }
      ctx.globalAlpha = 1
    }
    raf = requestAnimationFrame(frame)

    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [always, yearFirst])

  return (
    <div ref={wrap} className={`ny-fw${always ? ' ny-fw-always' : ''} absolute inset-0 overflow-hidden pointer-events-none`} aria-hidden>
      <canvas ref={canvas} className="absolute inset-0 w-full h-full" />
    </div>
  )
}
