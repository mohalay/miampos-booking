export interface BeautyIcsParams {
  bookingNumber: string;
  salonName: string;
  salonAddress?: string;
  salonPhone?: string;
  date: string;
  startTime: string;
  totalDurationMinutes: number;
  staffName: string;
  serviceNames: string[];
  totalPrice: number;
  cancelUrl?: string;
}

function escapeIcsText(raw: string): string {
  return (raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function addMinutesToWallClock(
  dateStr: string,
  timeStr: string,
  deltaMinutes: number
): { dateCompact: string; timeCompact: string } {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const [hh, mm] = timeStr.split(':').map((n) => parseInt(n, 10) || 0);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, hh, mm + deltaMinutes, 0));
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    dateCompact: `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}`,
    timeCompact: `${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`,
  };
}

function formatUtcStamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

export function downloadBeautyAppointmentIcs(params: BeautyIcsParams): void {
  const start = addMinutesToWallClock(params.date, params.startTime, 0);
  const end = addMinutesToWallClock(
    params.date,
    params.startTime,
    Math.max(5, params.totalDurationMinutes)
  );

  const descLines = [
    `Référence : ${params.bookingNumber}`,
    `Prestations : ${params.serviceNames.join(', ')}`,
    `Praticien : ${params.staffName}`,
    `Montant à régler sur place : ${params.totalPrice.toFixed(2)} €`,
  ];
  if (params.salonPhone) descLines.push(`Téléphone salon : ${params.salonPhone}`);
  if (params.cancelUrl) descLines.push(`Consulter ou annuler mon RDV : ${params.cancelUrl}`);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MiamPOS Salon & Institut//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE',
    'TZID:Europe/Paris',
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'TZNAME:CEST',
    'DTSTART:19700329T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'TZNAME:CET',
    'DTSTART:19701025T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:rdv-${params.bookingNumber}-${start.dateCompact}@miampos.com`,
    `DTSTAMP:${formatUtcStamp(new Date())}`,
    `DTSTART;TZID=Europe/Paris:${start.dateCompact}T${start.timeCompact}`,
    `DTEND;TZID=Europe/Paris:${end.dateCompact}T${end.timeCompact}`,
    `SUMMARY:${escapeIcsText(`RDV ${params.salonName}`)}`,
    `DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`,
    `LOCATION:${escapeIcsText(params.salonAddress || params.salonName)}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `rdv-${params.bookingNumber}.ics`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}
