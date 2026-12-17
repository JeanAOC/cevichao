'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Fireworks from '@/components/Fireworks'
import type { Slide } from '@/lib/rewind'

/** Color de brillo de cada historia (se mezcla con la noche) */
const GLOW: Record<Slide['tone'], string> = {
  gold: '#f4c95d', pink: '#ff6fa5', teal: '#4fd6c4', blue: '#6f8cff', violet: '#c58bff',
}

/** Cuánto se queda cada historia antes de pasar sola (más tiempo si trae más texto), en milisegundos. */
const readTime = (s: Slide) => Math.min(9000, 5500 + (s.text?.length ?? 0) * 25 + (s.list?.length ?? 0) * 600)

/**
 * Historias a pantalla completa, estilo Wrapped: la barra de arriba se llena y pasa sola a la siguiente (la última se queda).
 * Toca la derecha (o →) para seguir y la izquierda (o ←) para volver; mantén presionado para pausar.
 * Con «reducir movimiento» no avanza sola. Siempre de noche (`.rw-night`); la última historia lanza fuegos artificiales.
 */
export default function RewindStories({ slides, year }: { slides: Slide[]; year: number }) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)  // pausa con el botón ⏸ / ▶
  const [hold, setHold] = useState(false)      // el dedo está presionando: pausa
  const [hidden, setHidden] = useState(false)  // la pestaña está en segundo plano: pausa
  const [localFailed, setLocalFailed] = useState(false) // no hay archivo de video propio: se usa YouTube
  const [muted, setMuted] = useState(false)             // el navegador no dejó sonar solo: botón para activar el sonido
  const videoRef = useRef<HTMLVideoElement>(null)
  const pressedAt = useRef(0)
  const lockUntil = useRef(0) // hasta cuándo se ignoran nuevas órdenes de pasar de historia
  const iRef = useRef(0)      // la historia actual, para leerla dentro de `go` sin depender de cuándo se renderizó
  const last = slides.length - 1
  const slide = slides[Math.min(i, last)]
  useEffect(() => { iRef.current = i }, [i])

  /**
   * Pasar de historia (d = 1 siguiente, -1 anterior). Nunca avanza dos seguidas: tras cada cambio se ignoran las órdenes
   * que lleguen enseguida (un toque justo cuando termina la barra, espacio + botón, un doble toque). Si la que llega es
   * el cierre con fuegos artificiales, se le da casi un segundo para que se vea y no se pueda saltar de un toque doble.
   * `from` = la historia que la pidió: si ya se cambió de historia, el aviso atrasado de una barra vieja no hace nada.
   */
  const go = useCallback((d: 1 | -1, from?: number) => {
    const now = Date.now()
    if (now < lockUntil.current) return
    const target = Math.max(0, Math.min(iRef.current + d, last))
    lockUntil.current = now + (slides[target]?.final ? 900 : 250)
    setI(n => (from !== undefined && n !== from ? n : Math.max(0, Math.min(n + d, last))))
  }, [last, slides])
  const next = useCallback(() => go(1), [go])
  const prev = useCallback(() => go(-1), [go])

  // Video propio: si el navegador no deja sonar solo, arranca sin sonido y se ofrece el botón «Activar sonido»
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.volume = 1 // volumen al máximo
    v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}) })
  }, [slide.id, localFailed])

  useEffect(() => {
    const onVis = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Si el foco está en un botón o enlace, el espacio y Enter ya los activan ellos: no se cuentan dos veces
      if ((document.activeElement as HTMLElement | null)?.closest('a,button')) return
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next() }
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev])

  const glow = GLOW[slide.tone]

  return (
    <div className="rw-night relative overflow-hidden h-dvh flex flex-col select-none"
      onPointerDown={e => { if (!(e.target as HTMLElement).closest('a,button')) { pressedAt.current = Date.now(); setHold(true) } }}
      onPointerUp={() => setHold(false)}
      onPointerCancel={() => setHold(false)}
      onPointerLeave={() => setHold(false)}
      onClick={e => {
        // Toque en el tercio izquierdo = atrás; en el resto = adelante (los botones y enlaces no cuentan)
        if ((e.target as HTMLElement).closest('a,button')) return
        if (Date.now() - pressedAt.current > 300) return // fue una pausa (mantener presionado), no un toque
        const x = e.clientX / window.innerWidth
        if (x < 0.33) prev(); else next()
      }}>
      {/* Brillo del color de la historia */}
      <div aria-hidden className="absolute inset-0 pointer-events-none transition-colors duration-500"
        style={{ background: `radial-gradient(ellipse 80% 55% at 50% 38%, color-mix(in srgb, ${glow} 26%, transparent), transparent 70%)` }} />

      {slide.final && <Fireworks always yearFirst={false} />}

      {/* Barras de avance + cerrar */}
      <div className="relative z-10 px-4 pt-4">
        <div className="flex gap-1.5" aria-hidden>
          {slides.map((s, n) => (
            <div key={s.id} className="h-1 flex-1 rounded-full overflow-hidden" style={{ background: 'rgb(255 255 255 / 0.18)' }}>
              {n === i && n < last && !s.final
                // La barra de la historia actual se va llenando; al terminar pasa a la siguiente (el cierre se queda hasta que se toque)
                ? <div key={`fill-${s.id}`} className="rw-fill h-full w-full origin-left rounded-full"
                    onAnimationEnd={() => go(1, n)}
                    style={{ background: glow, animation: `rw-bar ${readTime(s)}ms linear forwards`, animationPlayState: paused || hold || hidden ? 'paused' : 'running' }} />
                : <div className="h-full w-full origin-left rounded-full"
                    style={{ background: glow, transform: `scaleX(${n <= i ? 1 : 0})`, transition: 'transform 0.35s ease' }} />}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between mt-3">
          <p className="text-sm font-bold" style={{ color: 'var(--muted)' }}>Tu {year} en Pedidos</p>
          <div className="flex items-center -mr-2">
            {/* Pausa / reanudar el avance automático (no tiene sentido en la última ni con «reducir movimiento») */}
            {i < last && !slide.final && (
              <button type="button" onClick={() => setPaused(p => !p)} aria-pressed={paused}
                aria-label={paused ? 'Reanudar' : 'Pausar'}
                className="w-11 h-11 flex items-center justify-center rounded-full text-base [@media(prefers-reduced-motion:reduce)]:hidden"
                style={{ color: paused ? glow : 'var(--muted)' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  {paused ? <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" />
                    : <><rect x="6" y="4" width="4.5" height="16" rx="1.2" /><rect x="13.5" y="4" width="4.5" height="16" rx="1.2" /></>}
                </svg>
              </button>
            )}
            <Link href="/inicio" aria-label="Cerrar" className="w-11 h-11 flex items-center justify-center rounded-full text-lg"
              style={{ color: 'var(--muted)' }}>✕</Link>
          </div>
        </div>
      </div>

      {/* Historia. Todo se escala con la altura de la pantalla (dvh) para que quepa sin deslizar; solo en pantallas
          muy bajas (celular de lado) se desliza, y los botones de abajo siempre quedan a la vista.
          La `key` reinicia la animación de entrada en cada historia. */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto flex">
        <div key={slide.id} className="rw-slide m-auto flex flex-col items-center text-center px-7 py-3 max-w-xl w-full"
          style={{ gap: 'clamp(0.4rem, 1.7dvh, 0.9rem)' }}>
          {slide.emoji && <div className={`leading-none [@media(max-height:430px)]:hidden${slide.video ? ' [@media(max-height:760px)]:hidden' : ''}`} style={{ fontSize: 'clamp(2.75rem, 11dvh, 6rem)' }} aria-hidden>{slide.emoji}</div>}
          {slide.kicker && <p className="font-semibold" style={{ color: 'var(--muted)', fontSize: 'clamp(0.875rem, 2.4dvh, 1.125rem)' }}>{slide.kicker}</p>}
          {slide.big && (
            <h1 className="font-display font-extrabold leading-[1.05] text-balance"
              style={{
                color: glow,
                fontSize: slide.big.length > 18 ? 'clamp(1.6rem, min(9vw, 7.5dvh), 3rem)' : 'clamp(2.1rem, min(13vw, 12dvh), 4.75rem)',
              }}>
              {slide.big}
            </h1>
          )}
          {slide.text && <p className="max-w-sm" style={{ color: 'var(--text)', fontSize: 'clamp(0.95rem, 2.8dvh, 1.25rem)' }}>{slide.text}</p>}
          {slide.list && slide.list.length > 0 && (
            <ul className="w-full max-w-sm rounded-2xl border divide-y text-left"
              style={{ background: 'rgb(255 255 255 / 0.05)', borderColor: 'rgb(255 255 255 / 0.14)', marginTop: 'clamp(0.1rem, 1dvh, 0.6rem)' }}>
              {slide.list.map(row => (
                <li key={row.label} className="flex items-center justify-between gap-4 px-4"
                  style={{ borderColor: 'rgb(255 255 255 / 0.1)', paddingBlock: 'clamp(0.35rem, 1.5dvh, 0.75rem)' }}>
                  <span className="text-sm sm:text-base">{row.label}</span>
                  {row.value && <b className="font-display text-lg shrink-0" style={{ color: glow }}>{row.value}</b>}
                </li>
              ))}
            </ul>
          )}
          {/* Video de YouTube: arranca solo al llegar a la historia (el toque para llegar permite el sonido).
              Al salir de la historia se quita, así que el sonido se corta. */}
          {(slide.video || slide.videoSrc) && (
            <div className="relative rounded-2xl overflow-hidden border" style={{ width: 'min(100%, 34rem, calc(28dvh * 1.7778))', aspectRatio: '16 / 9', borderColor: 'rgb(255 255 255 / 0.14)', background: '#000' }}>
              {slide.videoSrc && !localFailed ? (
                <>
                  <video ref={videoRef} src={slide.videoSrc} autoPlay loop playsInline preload="auto"
                    className="w-full h-full block object-contain"
                    onError={() => setLocalFailed(true)} // no existe el archivo: se usa YouTube
                    onPlay={e => setMuted(e.currentTarget.muted)} />
                  {muted && (
                    <button type="button" onClick={() => { const v = videoRef.current; if (v) { v.muted = false; setMuted(false); void v.play() } }}
                      className="absolute bottom-2 right-2 px-3 min-h-9 rounded-full text-sm font-bold"
                      style={{ background: 'rgb(0 0 0 / 0.65)', color: '#fff' }}>🔊 Activar sonido</button>
                  )}
                </>
              ) : slide.video ? (
                <iframe
                  src={`https://www.youtube.com/embed/${slide.video}?autoplay=1&loop=1&playlist=${slide.video}&rel=0&playsinline=1`}
                  title="El baile del troleo"
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="w-full h-full block" />
              ) : null}
            </div>
          )}
          {(slide.final || slide.video) && (
            <Link href="/inicio" className="px-6 min-h-12 inline-flex items-center rounded-xl font-bold"
              style={{ background: 'var(--primary)', color: 'var(--primary-fg)', marginTop: 'clamp(0.2rem, 1.5dvh, 1rem)' }}>
              Volver al inicio
            </Link>
          )}
        </div>
      </div>

      {/* Ayuda para pasar */}
      <div className="relative z-10 flex items-center justify-between px-4 pb-5">
        <button type="button" onClick={prev} disabled={i === 0} aria-label="Anterior"
          className="w-12 h-12 rounded-full text-xl disabled:opacity-25" style={{ background: 'rgb(255 255 255 / 0.08)', color: 'var(--text)' }}>‹</button>
        <p className="text-xs" style={{ color: 'var(--muted)' }}>{i < last ? 'Toca para seguir' : 'Fin'} · {i + 1} de {slides.length}</p>
        <button type="button" onClick={next} disabled={i === last} aria-label="Siguiente"
          className="w-12 h-12 rounded-full text-xl disabled:opacity-25" style={{ background: 'rgb(255 255 255 / 0.08)', color: 'var(--text)' }}>›</button>
      </div>
    </div>
  )
}
