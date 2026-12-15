import { redirect } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { getStaff } from '@/lib/auth'

export default async function AuditoriaLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff()
  if (!staff) redirect('/login')
  // Solo quien tiene el permiso aparte `can_audit` (ni los admins entran sin él)
  if (!staff.canAudit) redirect('/inicio')

  return (
    <div className="min-h-screen">
      <Navbar displayName={staff.displayName} brand={{ icon: '🔍', name: 'Auditoría' }} items={[]} />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 pb-10">
        {children}
      </main>
    </div>
  )
}
