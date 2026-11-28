'use client';

import { useRouter } from 'next/navigation';
import CalendarView from '@/components/CalendarView';

export default function CalendarPage() {
  const router = useRouter();

  return (
    <div className="flex-1 flex flex-col lg:flex-row h-full w-full overflow-hidden font-sans relative min-w-0">
      <CalendarView onBack={() => router.push('/dashboard')} />
    </div>
  );
}
