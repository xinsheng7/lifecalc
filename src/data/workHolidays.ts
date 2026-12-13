import type { WorkHoliday } from '@/src/types/work';

export const WORK_HOLIDAY_2027_REGION_LABEL = 'Penang, Malaysia / US Eastern date reference';

export const WORK_HOLIDAY_2027_NOTES = [
  {
    label: 'Notes',
    text: 'Sunday is assumed to be the statutory rest day; Saturday is an off day. Replacement dates: 8 February, 8 June and 16 August. Religious holiday dates and additional government-declared holidays are subject to official confirmation.',
  },
  {
    label: 'Chinese New Year',
    text: 'Company holiday from 8 to 12 February; work resumes Monday, 15 February 2027.',
  },
  {
    label: 'US Eastern reference',
    text: 'Each full Malaysia calendar day overlaps two US Eastern dates (EST or EDT, as applicable). Dates shown are the overlap, not separate US holidays. All dates are in 2027 unless indicated otherwise.',
  },
] as const;

export const DEFAULT_WORK_HOLIDAYS_2027: WorkHoliday[] = [
  {
    id: 'holiday-2027-01-01-new-years-day',
    date: '2027-01-01',
    name: "New Year's Day",
    usEasternDates: 'Thu 31 Dec 2026 - Fri 01 Jan',
    remarks: '',
  },
  {
    id: 'holiday-2027-01-22-thaipusam',
    date: '2027-01-22',
    name: 'Thaipusam',
    usEasternDates: 'Thu 21 Jan - Fri 22 Jan',
    remarks: '',
  },
  {
    id: 'holiday-2027-02-06-chinese-new-year',
    date: '2027-02-06',
    name: 'Chinese New Year',
    usEasternDates: 'Fri 05 Feb - Sat 06 Feb',
    remarks: 'Weekend',
  },
  {
    id: 'holiday-2027-02-07-chinese-new-year-day-2',
    date: '2027-02-07',
    name: 'Chinese New Year (Day 2)',
    usEasternDates: 'Sat 06 Feb - Sun 07 Feb',
    remarks: 'Weekend',
  },
  {
    id: 'holiday-2027-02-08-chinese-new-year-replacement',
    date: '2027-02-08',
    name: 'Chinese New Year',
    usEasternDates: 'Sun 07 Feb - Mon 08 Feb',
    remarks: 'Replacement',
    highlight: true,
  },
  {
    id: 'holiday-2027-02-09-chinese-new-year-company',
    date: '2027-02-09',
    name: 'Chinese New Year',
    usEasternDates: 'Mon 08 Feb - Tue 09 Feb',
    remarks: 'Additional company holiday',
    highlight: true,
  },
  {
    id: 'holiday-2027-02-10-chinese-new-year-company',
    date: '2027-02-10',
    name: 'Chinese New Year',
    usEasternDates: 'Tue 09 Feb - Wed 10 Feb',
    remarks: 'Additional company holiday',
    highlight: true,
  },
  {
    id: 'holiday-2027-02-11-chinese-new-year-company',
    date: '2027-02-11',
    name: 'Chinese New Year',
    usEasternDates: 'Wed 10 Feb - Thu 11 Feb',
    remarks: 'Additional company holiday',
    highlight: true,
  },
  {
    id: 'holiday-2027-02-12-chinese-new-year-company',
    date: '2027-02-12',
    name: 'Chinese New Year',
    usEasternDates: 'Thu 11 Feb - Fri 12 Feb',
    remarks: 'Additional company holiday',
    highlight: true,
  },
  {
    id: 'holiday-2027-02-24-nuzul-al-quran',
    date: '2027-02-24',
    name: 'Nuzul Al-Quran',
    usEasternDates: 'Tue 23 Feb - Wed 24 Feb',
    remarks: 'to reschedule meeting day',
  },
  {
    id: 'holiday-2027-03-10-hari-raya-aidilfitri',
    date: '2027-03-10',
    name: 'Hari Raya Aidilfitri',
    usEasternDates: 'Tue 09 Mar - Wed 10 Mar',
    remarks: 'to reschedule meeting day',
  },
  {
    id: 'holiday-2027-03-11-hari-raya-aidilfitri-day-2',
    date: '2027-03-11',
    name: 'Hari Raya Aidilfitri (Day 2)',
    usEasternDates: 'Wed 10 Mar - Thu 11 Mar',
    remarks: '',
  },
  {
    id: 'holiday-2027-05-01-labour-day',
    date: '2027-05-01',
    name: 'Labour Day',
    usEasternDates: 'Fri 30 Apr - Sat 01 May',
    remarks: 'Mandatory / weekend',
  },
  {
    id: 'holiday-2027-05-17-hari-raya-haji',
    date: '2027-05-17',
    name: 'Hari Raya Haji',
    usEasternDates: 'Sun 16 May - Mon 17 May',
    remarks: '',
  },
  {
    id: 'holiday-2027-05-20-wesak-day',
    date: '2027-05-20',
    name: 'Wesak Day',
    usEasternDates: 'Wed 19 May - Thu 20 May',
    remarks: '',
  },
  {
    id: 'holiday-2027-06-06-awal-muharram',
    date: '2027-06-06',
    name: 'Awal Muharram (Maal Hijrah)',
    usEasternDates: 'Sat 05 Jun - Sun 06 Jun',
    remarks: 'Weekend',
  },
  {
    id: 'holiday-2027-06-07-agongs-birthday',
    date: '2027-06-07',
    name: "Agong's Birthday",
    usEasternDates: 'Sun 06 Jun - Mon 07 Jun',
    remarks: 'Mandatory',
  },
  {
    id: 'holiday-2027-06-08-awal-muharram-replacement',
    date: '2027-06-08',
    name: 'Awal Muharram',
    usEasternDates: 'Mon 07 Jun - Tue 08 Jun',
    remarks: 'Replacement',
    highlight: true,
  },
  {
    id: 'holiday-2027-07-07-george-town-world-heritage-city-day',
    date: '2027-07-07',
    name: 'George Town World Heritage City Day',
    usEasternDates: 'Tue 06 Jul - Wed 07 Jul',
    remarks: 'to reschedule meeting day',
  },
  {
    id: 'holiday-2027-07-10-penang-governors-birthday',
    date: '2027-07-10',
    name: "Penang Governor's Birthday",
    usEasternDates: 'Fri 09 Jul - Sat 10 Jul',
    remarks: 'Mandatory / weekend',
  },
  {
    id: 'holiday-2027-08-15-maulidur-rasul',
    date: '2027-08-15',
    name: 'Maulidur Rasul',
    usEasternDates: 'Sat 14 Aug - Sun 15 Aug',
    remarks: 'Weekend',
  },
  {
    id: 'holiday-2027-08-16-maulidur-rasul-replacement',
    date: '2027-08-16',
    name: 'Maulidur Rasul',
    usEasternDates: 'Sun 15 Aug - Mon 16 Aug',
    remarks: 'Replacement',
    highlight: true,
  },
  {
    id: 'holiday-2027-08-31-national-day-merdeka',
    date: '2027-08-31',
    name: 'National Day (Merdeka)',
    usEasternDates: 'Mon 30 Aug - Tue 31 Aug',
    remarks: 'Mandatory',
  },
  {
    id: 'holiday-2027-09-16-malaysia-day',
    date: '2027-09-16',
    name: 'Malaysia Day',
    usEasternDates: 'Wed 15 Sep - Thu 16 Sep',
    remarks: 'Mandatory',
  },
  {
    id: 'holiday-2027-10-28-deepavali',
    date: '2027-10-28',
    name: 'Deepavali',
    usEasternDates: 'Wed 27 Oct - Thu 28 Oct',
    remarks: '',
  },
];

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function parseIsoParts(dateIso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isFinite(utc.getTime())
    || utc.getUTCFullYear() !== year
    || utc.getUTCMonth() !== month - 1
    || utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatHolidayDate(dateIso: string): string {
  const parts = parseIsoParts(dateIso);
  if (!parts) return dateIso;
  const day = String(parts.day).padStart(2, '0');
  const month = SHORT_MONTHS[parts.month - 1];
  return `${day} ${month} ${parts.year}`;
}

export function getHolidayWeekday(dateIso: string): string {
  const parts = parseIsoParts(dateIso);
  if (!parts) return '';
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return SHORT_WEEKDAYS[utc.getUTCDay()];
}

export function isWeekendHoliday(holiday: Pick<WorkHoliday, 'date' | 'remarks'>): boolean {
  const weekday = getHolidayWeekday(holiday.date);
  return weekday === 'Sat' || weekday === 'Sun' || /\bweekend\b/i.test(holiday.remarks);
}

export function isCompanyOrReplacementHoliday(holiday: Pick<WorkHoliday, 'remarks' | 'highlight'>): boolean {
  return Boolean(holiday.highlight) || /replacement|company/i.test(holiday.remarks);
}

export function isMeetingRescheduleHoliday(holiday: Pick<WorkHoliday, 'remarks'>): boolean {
  return /reschedule|meeting/i.test(holiday.remarks);
}

export function suggestUsEasternDates(dateIso: string): string {
  const parts = parseIsoParts(dateIso);
  if (!parts) return '';
  const current = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const previous = new Date(current.getTime() - 86_400_000);
  const prevWeekday = SHORT_WEEKDAYS[previous.getUTCDay()];
  const prevDay = String(previous.getUTCDate()).padStart(2, '0');
  const prevMonth = SHORT_MONTHS[previous.getUTCMonth()];
  const prevYearSuffix = previous.getUTCFullYear() !== current.getUTCFullYear()
    ? ` ${previous.getUTCFullYear()}`
    : '';
  const currWeekday = SHORT_WEEKDAYS[current.getUTCDay()];
  const currDay = String(current.getUTCDate()).padStart(2, '0');
  const currMonth = SHORT_MONTHS[current.getUTCMonth()];
  return `${prevWeekday} ${prevDay} ${prevMonth}${prevYearSuffix} - ${currWeekday} ${currDay} ${currMonth}`;
}

export interface HolidayCountdown {
  status: 'upcoming' | 'today' | 'past' | 'invalid';
  text: string;
  ariaLabel: string;
}

const MALAYSIA_DAY_MS = 86_400_000;

export function formatHolidayCountdown(dateIso: string, nowMs: number): HolidayCountdown {
  if (!parseIsoParts(dateIso)) {
    return { status: 'invalid', text: '—', ariaLabel: 'Date unavailable' };
  }

  const startMs = Date.parse(`${dateIso}T00:00:00+08:00`);
  if (!Number.isFinite(startMs)) {
    return { status: 'invalid', text: '—', ariaLabel: 'Date unavailable' };
  }

  const endMs = startMs + MALAYSIA_DAY_MS;
  if (nowMs >= endMs) {
    return { status: 'past', text: 'Passed', ariaLabel: 'Holiday has passed' };
  }
  if (nowMs >= startMs) {
    return { status: 'today', text: 'Today', ariaLabel: 'Holiday is today' };
  }

  const remainingSeconds = Math.max(1, Math.ceil((startMs - nowMs) / 1000));
  const days = Math.floor(remainingSeconds / 86_400);
  const hours = Math.floor((remainingSeconds % 86_400) / 3_600);
  const minutes = Math.floor((remainingSeconds % 3_600) / 60);
  const seconds = remainingSeconds % 60;
  const clock = [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
  const text = days > 0 ? `${days}d ${clock}` : clock;
  const ariaLabel = days > 0
    ? `${days} ${days === 1 ? 'day' : 'days'}, ${hours} hours, ${minutes} minutes, ${seconds} seconds remaining`
    : `${hours} hours, ${minutes} minutes, ${seconds} seconds remaining`;

  return { status: 'upcoming', text, ariaLabel };
}
