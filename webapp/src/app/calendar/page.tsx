'use client';

import { useRouter } from 'next/navigation';
import CalendarView from '@/components/CalendarView';

export default function CalendarPage() {
  const router = useRouter();

  return (
    <div className="flex-1 flex flex-col h-screen overflow-hidden font-sans relative">
      <CalendarView onBack={() => router.push('/dashboard')} />
    </div>
  );
}
