import { useMemo, useState } from 'react';
import { CalendarPlus, Download, Search } from 'lucide-react';
import {
  buildGoogleCalendarUrl,
  downloadCalendarIcs,
  todayDateKey,
  type MeetingItem,
  type MeetingStatus,
} from '../types/mes';

interface MeetingsViewProps {
  meetings: MeetingItem[];
  loading: boolean;
}

const STATUS_STYLE: Record<MeetingStatus, { label: string; cls: string }> = {
  scheduled: { label: 'Scheduled', cls: 'text-blue-700 font-medium' },
  completed: { label: 'Completed', cls: 'text-emerald-700 font-medium' },
  cancelled: { label: 'Cancelled', cls: 'text-slate-400 line-through' },
};

export function MeetingsView({ meetings, loading }: MeetingsViewProps) {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'upcoming' | 'today' | 'completed' | 'all'>(
    'upcoming'
  );

  const today = todayDateKey();

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return meetings
      .filter((m) => {
        if (scope === 'today' && m.dateKey !== today) return false;
        if (scope === 'upcoming' && (m.dateKey < today || m.status !== 'scheduled')) {
          return false;
        }
        if (scope === 'completed' && m.status !== 'completed') return false;
        if (q) {
          const hay =
            `${m.title} ${m.location} ${m.participants} ${m.agenda}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        `${a.dateKey} ${a.startTime}`.localeCompare(`${b.dateKey} ${b.startTime}`)
      );
  }, [meetings, search, scope, today]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              { id: 'upcoming', label: 'Upcoming' },
              { id: 'today', label: 'Today' },
              { id: 'completed', label: 'Completed' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                scope === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:flex-initial sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search briefings, attendees..."
            aria-label="Search meetings"
            className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-200">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="px-5 py-4 space-y-2">
                <div className="h-4 w-1/3 bg-slate-100 rounded animate-pulse" />
                <div className="h-3 w-2/3 bg-slate-100 rounded animate-pulse" />
              </div>
            ))}
          </div>
        ) : filteredMeetings.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">
              No briefings or meetings match this view.
            </p>
            <p className="text-xs text-slate-500">
              Drop meeting invites or schedule notes into <span className="font-mono">inbox/</span> on GitHub to populate your calendar.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredMeetings.map((meeting) => {
              const statusMeta = STATUS_STYLE[meeting.status] ?? STATUS_STYLE.scheduled;
              const gcalUrl = buildGoogleCalendarUrl({
                title: meeting.title,
                dateKey: meeting.dateKey,
                startTime: meeting.startTime,
                endTime: meeting.endTime,
                details: [
                  meeting.agenda,
                  meeting.participants ? `Participants: ${meeting.participants}` : '',
                ]
                  .filter(Boolean)
                  .join('\n'),
                location: meeting.location,
              });

              return (
                <div
                  key={meeting.id}
                  className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-start justify-between gap-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0">
                    <div className="sm:w-36 shrink-0 font-mono tabular-nums text-xs text-slate-700 pt-0.5">
                      <div className="font-medium text-slate-900">
                        {meeting.dateKey}
                      </div>
                      <div className="text-slate-500">
                        {meeting.startTime}–{meeting.endTime}
                      </div>
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {meeting.title}
                        </h3>
                        <span className={`text-xs ${statusMeta.cls}`}>
                          · {statusMeta.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span>{meeting.location || 'Location TBD'}</span>
                        {meeting.participants && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{meeting.participants}</span>
                          </>
                        )}
                      </div>
                      {meeting.agenda && (
                        <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                          {meeting.agenda}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-wrap items-center gap-2 self-end md:self-start">
                    <a
                      href={gcalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-300 rounded hover:bg-blue-50 transition-colors whitespace-nowrap"
                    >
                      <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                      <span>Add to Google Calendar</span>
                    </a>

                    <button
                      type="button"
                      onClick={() =>
                        downloadCalendarIcs({
                          id: meeting.id,
                          title: meeting.title,
                          dateKey: meeting.dateKey,
                          startTime: meeting.startTime,
                          endTime: meeting.endTime,
                          details: meeting.agenda,
                          location: meeting.location,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>.ics</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
