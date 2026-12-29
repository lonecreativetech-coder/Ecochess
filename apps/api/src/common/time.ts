const WAT_OFFSET_MS = 60 * 60 * 1000;

export function watDayKey(date: Date): string {
  return new Date(date.getTime() + WAT_OFFSET_MS).toISOString().slice(0, 10);
}

export function watYesterdayKey(date: Date): string {
  return new Date(date.getTime() + WAT_OFFSET_MS - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export function watTwoDaysAgoKey(date: Date): string {
  return new Date(date.getTime() + WAT_OFFSET_MS - 2 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export function watMonthKey(date: Date = new Date()): string {
  return new Date(date.getTime() + WAT_OFFSET_MS).toISOString().slice(0, 7);
}
