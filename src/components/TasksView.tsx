import { useMemo, useState } from 'react';
import { CalendarPlus, Download, Search } from 'lucide-react';
import {
  buildGoogleCalendarUrl,
  downloadCalendarIcs,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
} from '../types/mes';

interface TasksViewProps {
  tasks: TaskItem[];
  loading: boolean;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const PRIORITY_DISPLAY: Record<TaskPriority, { label: string; cls: string }> = {
  critical: { label: 'Critical', cls: 'text-red-700 font-semibold' },
  high: { label: 'High', cls: 'text-amber-700 font-semibold' },
  medium: { label: 'Medium', cls: 'text-slate-700 font-medium' },
  low: { label: 'Low', cls: 'text-slate-500' },
};

const STATUS_DISPLAY: Record<TaskStatus, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'text-amber-700' },
  in_progress: { label: 'In Progress', cls: 'text-blue-700' },
  blocked: { label: 'Blocked', cls: 'text-red-700 font-semibold' },
  completed: { label: 'Completed', cls: 'text-emerald-700' },
};

export function TasksView({ tasks, loading }: TasksViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | TaskStatus>('active');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (statusFilter === 'active' && t.status === 'completed') return false;
        if (
          statusFilter !== 'active' &&
          statusFilter !== 'all' &&
          t.status !== statusFilter
        ) {
          return false;
        }
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (q) {
          const hay =
            `${t.title} ${t.details} ${t.venueZone} ${t.assignee}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'completed' && b.status !== 'completed') return 1;
        if (a.status !== 'completed' && b.status === 'completed') return -1;
        const prioDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (prioDiff !== 0) return prioDiff;
        return `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`);
      });
  }, [tasks, search, statusFilter, priorityFilter]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              { id: 'active', label: 'Active' },
              { id: 'pending', label: 'Pending' },
              { id: 'in_progress', label: 'In Progress' },
              { id: 'blocked', label: 'Blocked' },
              { id: 'completed', label: 'Completed' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task, zone, assignee..."
              aria-label="Search tasks"
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-200">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div className="h-4 w-1/2 bg-slate-100 rounded animate-pulse" />
                <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
              </div>
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">
              No tasks match the current filter.
            </p>
            <p className="text-xs text-slate-500">
              Drop new messages or action lists into <span className="font-mono">inbox/</span> on GitHub to populate tasks.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Task</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Priority</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Zone / Assignee</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Target</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Calendar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredTasks.map((task) => {
                  const prio = PRIORITY_DISPLAY[task.priority] ?? PRIORITY_DISPLAY.medium;
                  const statusMeta = STATUS_DISPLAY[task.status] ?? STATUS_DISPLAY.pending;
                  const gcalUrl = task.dueDate
                    ? buildGoogleCalendarUrl({
                        title: task.title,
                        dateKey: task.dueDate,
                        startTime: task.dueTime || undefined,
                        details: task.details,
                        location: task.venueZone,
                      })
                    : '';

                  return (
                    <tr
                      key={task.id}
                      className="hover:bg-slate-50/70 transition-colors align-top"
                    >
                      <td className="py-3 px-4 max-w-md">
                        <p className="font-medium text-slate-900">{task.title}</p>
                        {task.details && (
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                            {task.details}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        <span className={prio.cls}>{prio.label}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{task.venueZone || 'Unassigned zone'}</div>
                        <div className="text-slate-400">
                          {task.assignee || 'Unassigned'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-mono tabular-nums text-slate-700">
                        <div>{task.dueDate}</div>
                        {task.dueTime && (
                          <div className="text-slate-400">{task.dueTime}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        <span className={`font-medium ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        {gcalUrl && (
                          <div className="inline-flex items-center justify-end gap-1">
                            <a
                              href={gcalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Add to Google Calendar"
                              aria-label={`Add ${task.title} to Google Calendar`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-white border border-slate-300 rounded hover:bg-blue-50 transition-colors"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" />
                              <span>Cal</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                downloadCalendarIcs({
                                  id: task.id,
                                  title: task.title,
                                  dateKey: task.dueDate,
                                  startTime: task.dueTime || undefined,
                                  details: task.details,
                                  location: task.venueZone,
                                })
                              }
                              title="Download .ics"
                              aria-label={`Download .ics for ${task.title}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>.ics</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
