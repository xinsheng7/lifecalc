import type { SubscriptionItem } from '@/src/types/finance';

function escapeIcsText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function formatIcsDate(dateIso: string) {
  return dateIso.replaceAll('-', '');
}

export function advanceAnnualRenewal(dateIso: string) {
  const [year, month, day] = dateIso.split('-').map(Number);
  const finalDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
  return `${String(year + 1).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(day, finalDay)).padStart(2, '0')}`;
}

export function createRenewalCalendar(items: SubscriptionItem[]) {
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const events = items.filter((item) => item.renewalDate).map((item) => [
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(item.id)}@lifecalc.local`,
    `DTSTAMP:${timestamp}`,
    `DTSTART;VALUE=DATE:${formatIcsDate(item.renewalDate as string)}`,
    `SUMMARY:${escapeIcsText(`${item.name} renewal`)}`,
    `DESCRIPTION:${escapeIcsText(`Expected amount: RM${item.amount.toFixed(2)}${item.notes ? `\n${item.notes}` : ''}`)}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ].join('\r\n')).join('\r\n');

  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LifeCalc//Renewals//EN', 'CALSCALE:GREGORIAN', events, 'END:VCALENDAR', ''].join('\r\n');
}

export function downloadRenewalCalendar(items: SubscriptionItem[], filename = 'lifecalc-renewals.ics') {
  const blob = new Blob([createRenewalCalendar(items)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
