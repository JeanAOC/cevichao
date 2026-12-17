import { redirect } from 'next/navigation'
import { getStaff } from '@/lib/auth'
import { buildRewind, rewindYear } from '@/lib/rewind'
import RewindStories from './RewindStories'

export const dynamic = 'force-dynamic'

/** «Tu año en Pedidos»: historias con los números de la persona y del equipo. La entrada (en /inicio) solo se muestra en Año Nuevo. */
export default async function RewindPage() {
  const staff = await getStaff()
  if (!staff) redirect('/login')
  const year = rewindYear()
  const slides = await buildRewind(staff.userId, staff.displayName, year)
  return <RewindStories slides={slides} year={year} />
}
