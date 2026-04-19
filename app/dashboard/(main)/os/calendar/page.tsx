import { Suspense } from 'react';
import { getCalendarUserOptions, getInitialCalendarEvents } from '@/lib/server/calendar-events';
import { CalendarPageLoader } from '@/components/calendar/CalendarPageLoader';

async function CalendarData() {
  const initialEvents = await getInitialCalendarEvents('event');
  const initialUsers = getCalendarUserOptions(initialEvents);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:min-w-[260px]">
        <div className="rounded-2xl bg-[var(--surface-0)] p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Initial Events</p>
          <p className="mt-2 text-2xl font-black text-[var(--text-primary)]">{initialEvents.length}</p>
        </div>
        <div className="rounded-2xl bg-[var(--surface-0)] p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Contributors</p>
          <p className="mt-2 text-2xl font-black text-[var(--text-primary)]">{initialUsers.length}</p>
        </div>
      </div>
      <CalendarPageLoader
        calendarType="event"
        title="Event Calendar"
        description="Shared schedule for events and coordination"
        canEdit={false}
        initialEvents={initialEvents}
        initialUsers={initialUsers}
      />
    </>
  );
}

function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:min-w-[260px]">
      <div className="rounded-2xl bg-[var(--surface-0)] p-4 animate-pulse">
        <div className="h-3 w-20 rounded-full bg-[var(--surface-2)]" />
        <div className="mt-3 h-7 w-12 rounded-xl bg-[var(--surface-2)]" />
      </div>
      <div className="rounded-2xl bg-[var(--surface-0)] p-4 animate-pulse">
        <div className="h-3 w-20 rounded-full bg-[var(--surface-2)]" />
        <div className="mt-3 h-7 w-12 rounded-xl bg-[var(--surface-2)]" />
      </div>
    </div>
  );
}

export default async function OSCalendarPage() {
  return (
    <div className="space-y-6">
      {/* Header — renders instantly without waiting for data */}
      <section className="rounded-[28px] border border-[var(--surface-3)] bg-[var(--surface-1)] p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-[var(--text-muted)]">
              OS Calendar
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-[var(--text-primary)]">
              Event Calendar
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--text-secondary)]">
              Ringkasan event awal dipreload di server agar header dan konteks halaman tampil penuh sebelum board kalender interaktif dipakai.
            </p>
          </div>
          <Suspense fallback={<StatsSkeleton />}>
            <CalendarData />
          </Suspense>
        </div>
      </section>
    </div>
  );
}
