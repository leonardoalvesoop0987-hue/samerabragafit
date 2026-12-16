export const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export function trainingDayAt(date: Date, timezone = 'America/Sao_Paulo') {
  const names: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  try { return names[new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: timezone }).format(date)] ?? 1; }
  catch { return names[new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).format(date)] ?? 1; }
}

export function trainingDayLabels(days: number[] = []) {
  return days.length ? [...days].sort((a,b) => a-b).map((day) => WEEKDAYS[day-1]).filter(Boolean).join(', ') : 'Sem dia marcado';
}

export function routinesForToday<T extends { routineId: string; title: string; days?: number[]; timezone?: string }>(routines: T[], now = new Date()) {
  return routines.filter((r) => r.days?.includes(trainingDayAt(now, r.timezone)))
    .sort((a,b) => a.title.localeCompare(b.title, 'pt-BR') || a.routineId.localeCompare(b.routineId));
}
