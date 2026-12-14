import {
  todayDateKey,
  type CalendarEvent,
  type KnowledgeBaseStore,
  type ReminderItem,
} from '../types/mes';

export function createDemoCalendarEvents(): CalendarEvent[] {
  const today = todayDateKey(0);
  const tomorrow = todayDateKey(1);

  return [
    {
      id: 'demo_ev_1',
      title: 'Pre-Doors Sector Lead Briefing',
      dateKey: today,
      startTime: '09:00',
      endTime: '09:45',
      isAllDay: false,
      location: 'Command Post B',
      description: 'Review VIP arrival window, freight curfew, and radio channel fallback plan.',
      attendees: ['Alex Mercer', 'Gate Leads', 'Medical Lead'],
      htmlLink: '',
      addedByMes: false,
    },
    {
      id: 'demo_ev_2',
      title: 'VIP Motorcade Rehearsal',
      dateKey: today,
      startTime: '14:30',
      endTime: '15:15',
      isAllDay: false,
      location: 'North Perimeter · Gate B',
      description: 'Magnetometer screening timing & motorcade staging verification.',
      attendees: ['Alex Mercer', 'Shift Lead Bravo'],
      htmlLink: '',
      addedByMes: true,
    },
    {
      id: 'demo_ev_3',
      title: 'East Plaza Perimeter Walkthrough',
      dateKey: tomorrow,
      startTime: '14:00',
      endTime: '14:45',
      isAllDay: false,
      location: 'East Plaza Gate',
      description: 'Inspect crowd barrier line and emergency egress signage.',
      attendees: ['Operations Director', 'Apex Event Security Corp'],
      htmlLink: '',
      addedByMes: false,
    },
  ];
}

export function createDemoReminders(): ReminderItem[] {
  const today = todayDateKey(0);
  const tomorrow = todayDateKey(1);

  return [
    {
      id: 'demo_rem_1',
      title: 'Verify K9 sweep contractor credentials with Apex Security',
      notes: 'Cross-check badge serials against accreditation roster before Loading Dock opening.',
      dueDate: today,
      dueTime: '10:30',
      urgency: 'urgent',
      status: 'needsAction',
      completedAt: '',
      source: 'local',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'demo_rem_2',
      title: 'Confirm Gate B magnetometer backup battery placement',
      notes: 'Check spare power packs before VIP motorcade rehearsal.',
      dueDate: today,
      dueTime: '13:30',
      urgency: 'high',
      status: 'needsAction',
      completedAt: '',
      source: 'local',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'demo_rem_3',
      title: 'Send updated freight curfew cutoff to Production Ops',
      notes: 'AV rigging trucks must clear Loading Dock East by 11:00 sharp.',
      dueDate: tomorrow,
      dueTime: '09:00',
      urgency: 'normal',
      status: 'needsAction',
      completedAt: '',
      source: 'local',
      createdAt: new Date().toISOString(),
    },
  ];
}

export function createDemoKnowledgeBase(): KnowledgeBaseStore {
  const now = new Date().toISOString();

  return {
    version: 2,
    updatedAt: now,
    briefs: [
      {
        id: 'brief_radio_fallback',
        title: 'Gate B Radio Channels & Dead-Spot Fallback',
        summary:
          '- Primary screening channel: Ops Ch 2 (Encrypted)\n- Backup repeater: Ops Ch 4 near lower concourse stairwell during peak entry',
        category: 'perimeter',
        pinned: true,
        sourceLabel: 'Comms Tech Note',
        createdAt: now,
      },
      {
        id: 'brief_freight_curfew',
        title: 'Loading Dock East Freight Curfew Moved to 11:00',
        summary:
          '- All AV rigging trucks must clear Loading Dock East by 11:00 sharp\n- Curfew enforced before pedestrian screening opens',
        category: 'vendor',
        pinned: true,
        sourceLabel: 'Production Ops Memo',
        createdAt: now,
      },
    ],
    keptFiles: [
      {
        id: 'file_demo_protocol',
        kind: 'file',
        title: 'North Gate VIP Arrival Protocol (Sample)',
        summary:
          '- Gate B magnetometer screening lanes & badge checks\n- Encrypted Ops Ch 2 radio protocol\n- East Plaza press hold perimeter rules',
        url: '',
        driveFileId: '',
        fileName: 'sample-gate-protocol.txt',
        mimeType: 'text/plain',
        fileSize: 225,
        contentExcerpt:
          'NORTH GATE VIP ARRIVAL PROTOCOL (SAMPLE)\n- Primary Screening Lane: Gate B (Badge check + magnetometer sweep)\n- Radio Channel: Ops Ch 2 (Encrypted)\n- Escalation Contact: Alex Mercer, Apex Event Security Corp',
        category: 'vip_access',
        pinned: true,
        createdAt: now,
      },
    ],
    entities: [
      {
        id: 'ent_alex_mercer',
        kind: 'person',
        name: 'Alex Mercer',
        roleOrSector: 'Director of Perimeter Operations',
        notes: '- Primary escalation lead for Gate B screening\n- Coordinates VIP motorcade handoff',
        externalUrl: '',
        createdAt: now,
      },
      {
        id: 'ent_apex_security',
        kind: 'corporation',
        name: 'Apex Event Security Corp',
        roleOrSector: 'Contracted K9 & Screening Vendor',
        notes: '- Supplies licensed K9 sweep teams\n- Provides credentialed perimeter supervisors',
        externalUrl: '',
        createdAt: now,
      },
    ],
    entityRelations: [
      {
        id: 'rel_alex_apex',
        sourceId: 'ent_alex_mercer',
        targetId: 'ent_apex_security',
        relationLabel: 'Works for',
        notes: 'Leads on-site deployment and credential sign-off',
        createdAt: now,
      },
    ],
    messages: [
      {
        id: 'msg_welcome',
        role: 'mes',
        text: 'Welcome to Mes. Text me notes, schedule changes, reminders, or attach files to keep — I will clean them into your Knowledge Base, propose Google Calendar updates, and sync your Reminders. Connect your Google account & Gemini key in Settings whenever you are ready to go live.',
        createdAt: now,
      },
    ],
  };
}
