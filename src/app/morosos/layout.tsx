import { redirect } from 'next/navigation'
import Navbar from '@/components/Navbar'
import AutoRefresh from '@/components/AutoRefresh'
import { getStaff } from '@/lib/auth'

export default async function MorososLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff()
  if (!staff) redirect('/login')

  return (
    <div className="min-h-screen">
      <Navbar displayName={staff.displayName} brand={{ icon: '💸', name: 'Morosos' }} items={[]} />
      <AutoRefresh />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 pb-10">
        {children}
      </main>
    </div>
  )
}
