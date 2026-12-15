'use client'

import { useRouter } from 'next/navigation'
import { addDays, shortDay } from '@/lib/date'

export interface PendingDay { date: string; count: number }

/**
 * Elegir el día de los cobros: ‹ anterior · fecha · siguiente › · Hoy, y avisos de días anteriores con pedidos sin pagar.
 * Navega con ?fecha=YYYY-MM-DD (sin esa marca = hoy).
 */
export default function DayPicker({ basePath, date, today, pendingDays }: {
  basePath: string
  date: string
  today: string
  pendingDays: PendingDay[]
}) {
  const router = useRouter()
  const go = (d: string) => router.push(d === today ? basePath : `${basePath}?fecha=${d}`, { scroll: false })
  const btn = 'min-h-11 min-w-11 px-3 rounded-xl border text-sm font-bold disabled:opacity-40'
  const bd = { borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button type="button" className={btn} style={bd} onClick={() => go(addDays(date, -1))} aria-label="Día anterior">‹</button>
        <input type="date" value={date} max={today} aria-label="Elegir día"
          onChange={e => e.target.value && go(e.target.value > today ? today : e.target.value)}
          className="flex-1 min-w-0 px-3 min-h-11 rounded-xl text-sm font-semibold" />
        <button type="button" className={btn} style={bd} onClick={() => go(addDays(date, 1))} disabled={date >= today} aria-label="Día siguiente">›</button>
        {date !== today && (
          <button type="button" className={btn} style={{ ...bd, borderColor: 'var(--primary)', color: 'var(--primary)' }} onClick={() => go(today)}>Hoy</button>
        )}
      </div>

      {pendingDays.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold" style={{ color: 'var(--muted)' }}>Sin pagar:</span>
          {pendingDays.map(p => (
            <button key={p.date} type="button" onClick={() => go(p.date)}
              className="chip chip-warn min-h-8 px-2.5"
              style={p.date === date ? { outline: '2px solid var(--accent)' } : undefined}>
              {shortDay(p.date)} · {p.count}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
