'use client';

import React, { useMemo, useCallback } from 'react';
import { Calendar as BigCalendar, dateFnsLocalizer, View } from 'react-big-calendar';
import { format } from 'date-fns';
import { parse } from 'date-fns/parse';
import { startOfWeek } from 'date-fns/startOfWeek';
import { getDay } from 'date-fns/getDay';
import { enUS } from 'date-fns/locale/en-US';
import { CalendarEvent } from '@/types';
import { formatEventForCalendar } from '@/lib/utils/calendar-utils';
import { FileText, Repeat, CalendarDays } from 'lucide-react';
import './calendar-styles.css';

const locales = {
  'en-US': enUS,
};

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek,
  getDay,
  locales,
});

interface CalendarEventItem {
  id: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  resource: CalendarEvent;
}

const EventComponent = React.memo(({ event }: { event: CalendarEventItem }) => {
  const calEvent = event.resource;
  return (
    <div className="flex items-center gap-1 overflow-hidden" title={event.title}>
      <span className="truncate flex-1 text-[0.6875rem] leading-tight">{event.title}</span>
      <div className="flex items-center gap-0.5 flex-shrink-0">
        {calEvent.is_recurring && (
          <Repeat className="w-3 h-3 text-[var(--text-on-brand)] opacity-70" />
        )}
        {calEvent.meeting_minutes_link && (
          <FileText className="w-3 h-3 text-[var(--text-on-brand)] opacity-70" />
        )}
      </div>
    </div>
  );
});

EventComponent.displayName = 'CalendarEventComponent';

interface CalendarProps {
  events: CalendarEvent[];
  currentDate: Date;
  currentView: View;
  onDateChange: (date: Date) => void;
  onViewChange: (view: View) => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onSelectSlot?: (slotInfo: { start: Date; end: Date }) => void;
  onEventDrop?: (eventId: string, newDate: string) => Promise<void>;
  loading?: boolean;
}

export function Calendar({
  events,
  currentDate,
  currentView,
  onDateChange,
  onViewChange,
  onSelectEvent,
  onSelectSlot,
  onEventDrop,
  loading,
}: CalendarProps) {
  const calendarEvents = useMemo(() => {
    return events.map(formatEventForCalendar);
  }, [events]);

  const handleEventDrop = useCallback(
    async ({ event, start }: { event: CalendarEventItem; start: Date }) => {
      if (!onEventDrop) return;
      const newDate = format(start, 'yyyy-MM-dd');
      await onEventDrop(event.resource.id, newDate);
    },
    [onEventDrop]
  );

  const handleSelectEvent = useCallback(
    (event: CalendarEventItem) => {
      onSelectEvent(event.resource);
    },
    [onSelectEvent]
  );

  if (loading) {
    return (
      <div className="h-[37.5rem] flex items-center justify-center" role="status" aria-label="Memuat kalender">
        <div className="flex flex-col items-center gap-4">
          <div className="relative">
            <div className="w-12 h-12 rounded-full border-2 border-[var(--surface-4)] border-t-[var(--brand-primary)] animate-spin" />
            <CalendarDays className="w-5 h-5 text-[var(--text-muted)] absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          </div>
          <div className="text-center">
            <p className="text-[var(--text-secondary)] text-sm font-medium">Memuat kalender...</p>
            <p className="text-[var(--text-muted)] text-xs mt-0.5">Mengambil data kegiatan</p>
          </div>
        </div>
      </div>
    );
  }

  if (calendarEvents.length === 0 && !loading) {
    return (
      <div className="h-[37.5rem] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center max-w-xs">
          <div className="w-16 h-16 rounded-2xl bg-[var(--surface-3)] flex items-center justify-center">
            <CalendarDays className="w-8 h-8 text-[var(--text-muted)]" />
          </div>
          <div>
            <p className="text-[var(--text-secondary)] text-sm font-semibold">Tidak ada kegiatan</p>
            <p className="text-[var(--text-muted)] text-xs mt-1">
              Belum ada kegiatan untuk periode ini. Klik pada tanggal untuk menambahkan kegiatan baru.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const messages = {
    today: 'Hari ini',
    previous: 'Sebelumnya',
    next: 'Selanjutnya',
    month: 'Bulan',
    week: 'Minggu',
    day: 'Hari',
    agenda: 'Agenda',
    date: 'Tanggal',
    time: 'Waktu',
    event: 'Kegiatan',
    noEventsInRange: 'Tidak ada kegiatan dalam rentang ini.',
    showMore: (total: number) => `+${total} lainnya`,
  };

  return (
    <div className="calendar-container">
      <BigCalendar
        localizer={localizer}
        events={calendarEvents}
        startAccessor="start"
        endAccessor="end"
        views={['month', 'week', 'day', 'agenda']}
        view={currentView}
        date={currentDate}
        onNavigate={onDateChange}
        onView={onViewChange}
        onSelectEvent={handleSelectEvent}
        onSelectSlot={onSelectSlot}
        onEventDrop={onEventDrop ? handleEventDrop : undefined}
        selectable={!!onSelectSlot}
        popup
        draggableAccessor={() => !!onEventDrop}
        resizable={!!onEventDrop}
        components={{
          event: EventComponent,
        }}
        style={{ height: '100%', minHeight: '37.5rem' }}
        step={30}
        timeslots={2}
        min={new Date(0, 0, 0, 0, 0, 0)}
        max={new Date(0, 0, 0, 23, 59, 59)}
        messages={messages}
        rtl={false}
        dayLayoutAlgorithm="no-overlap"
      />
    </div>
  );
}
