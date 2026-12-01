export const OPERATIONAL_DAY_CUTOFF_HOUR = 5;

export function formatCalendarDateIso(referenceDate: Date = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, "0");
  const d = String(referenceDate.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatLocalTodayIso(referenceDate: Date = new Date()): string {
  const d = new Date(referenceDate.getTime());
  if (d.getHours() < OPERATIONAL_DAY_CUTOFF_HOUR) {
    d.setDate(d.getDate() - 1);
  }
  return formatCalendarDateIso(d);
}

export function isExtendedNightShiftWindow(
  referenceDate: Date = new Date()
): boolean {
  return referenceDate.getHours() < OPERATIONAL_DAY_CUTOFF_HOUR;
}

export function formatLocalTimeHHMM(referenceDate: Date = new Date()): string {
  const hh = String(referenceDate.getHours()).padStart(2, "0");
  const mm = String(referenceDate.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function getOperationalDayWindow(dateIso: string): {
  start: Date;
  end: Date;
} {
  const cutoff = String(OPERATIONAL_DAY_CUTOFF_HOUR).padStart(2, "0");
  return {
    start: new Date(`${dateIso}T${cutoff}:00:00`),
    end: new Date(`${addDaysIso(dateIso, 1)}T${cutoff}:00:00`),
  };
}

export function addDaysIso(baseIso: string, days: number): string {
  if (!baseIso) return "";
  const parsed = new Date(`${baseIso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return baseIso;
  parsed.setDate(parsed.getDate() + days);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getWeekStartIso(baseIso: string): string {
  if (!baseIso) return "";
  const parsed = new Date(`${baseIso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return baseIso;
  const day = parsed.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  parsed.setDate(parsed.getDate() + diffToMonday);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getWeekDatesIso(weekStartIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysIso(weekStartIso, i));
}

export function timeToMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function detectSpansMidnight(startTime: string, endTime: string): boolean {
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  return endMin <= startMin && startTime.trim() !== endTime.trim();
}

export function computeBlockDurationMinutes(
  startTime: string,
  endTime: string,
  spansMidnight?: boolean
): number {
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  const crosses = spansMidnight ?? detectSpansMidnight(startTime, endTime);
  if (crosses) {
    return 24 * 60 - startMin + endMin;
  }
  return Math.max(0, endMin - startMin);
}

export function formatDurationLabel(minutes: number): string {
  if (minutes <= 0) return "0m";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

const WEEKDAY_SHORT_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTH_SHORT_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

export function formatShortWeekdayEs(iso: string): {
  weekday: string;
  dayNum: string;
  monthLabel: string;
} {
  const parsed = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { weekday: iso, dayNum: "", monthLabel: "" };
  }
  return {
    weekday: WEEKDAY_SHORT_ES[parsed.getDay()] ?? "",
    dayNum: String(parsed.getDate()).padStart(2, "0"),
    monthLabel: MONTH_SHORT_ES[parsed.getMonth()] ?? "",
  };
}

export function formatWeekdayAndDateEs(iso: string): string {
  const { weekday, dayNum, monthLabel } = formatShortWeekdayEs(iso);
  if (!dayNum || !monthLabel) return iso;
  return `${weekday} ${dayNum} ${monthLabel}`;
}
