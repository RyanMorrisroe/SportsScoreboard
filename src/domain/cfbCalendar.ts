export type CfbPostseasonFilter = "all" | "bowls" | "cfp";

export type CfbPostseasonCategory = "bowl" | "cfp" | "other";

export interface CfbCalendarEntry {
  readonly label: string;
  readonly value: number;
  readonly detail?: string;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly entries: readonly CfbCalendarEntry[];
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function getString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function getInteger(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function normalizeCalendarEntry(value: unknown): CfbCalendarEntry | null {
  const entry = asObject(value);
  const label = getString(entry.label);
  const numericValue = getInteger(entry.value);
  if (!label || numericValue === undefined) return null;

  return {
    label,
    value: numericValue,
    ...(getString(entry.detail) ? { detail: getString(entry.detail) } : {}),
    ...(getString(entry.startDate)
      ? { startDate: getString(entry.startDate) }
      : {}),
    ...(getString(entry.endDate) ? { endDate: getString(entry.endDate) } : {}),
    entries: asArray(entry.entries).flatMap((child) => {
      const normalized = normalizeCalendarEntry(child);
      return normalized ? [normalized] : [];
    }),
  };
}

export function getCfbCalendar(payload: unknown): CfbCalendarEntry[] {
  const leagues = asArray(asObject(payload).leagues).map(asObject);
  const league =
    leagues.find((entry) => entry.slug === "college-football") ?? leagues[0];
  return asArray(asObject(league).calendar).flatMap((entry) => {
    const normalized = normalizeCalendarEntry(entry);
    return normalized ? [normalized] : [];
  });
}

export function getCfbSeasonTypeValue(
  calendar: readonly CfbCalendarEntry[],
  phase: "regular" | "postseason",
  fallback: number,
): number {
  const label = phase === "regular" ? "regular season" : "postseason";
  return (
    calendar.find((entry) => entry.label.toLowerCase() === label)?.value ??
    fallback
  );
}

export function getCfbDisplaySeasonType(
  apiSeasonType: unknown,
  calendar: readonly CfbCalendarEntry[],
): number | undefined {
  const apiValue = getInteger(apiSeasonType);
  if (apiValue === undefined) return undefined;

  const phase = calendar.find((entry) => entry.value === apiValue);
  if (phase?.label.toLowerCase() === "regular season") {
    return getCfbSeasonTypeValue(calendar, "regular", 2);
  }
  if (
    phase?.label.toLowerCase() === "postseason" ||
    phase?.label.toLowerCase() === "off season"
  ) {
    return getCfbSeasonTypeValue(calendar, "postseason", 3);
  }
  if (phase?.label.toLowerCase() === "preseason") {
    return getCfbSeasonTypeValue(calendar, "regular", 2);
  }

  const regularSeasonType = getCfbSeasonTypeValue(calendar, "regular", 2);
  const postseasonType = getCfbSeasonTypeValue(calendar, "postseason", 3);
  return apiValue <= regularSeasonType ? regularSeasonType : postseasonType;
}

export function getCfbWeeks(
  calendar: readonly CfbCalendarEntry[],
  seasonType: number,
): CfbCalendarEntry[] {
  return (
    calendar
      .find((entry) => entry.value === seasonType)
      ?.entries.filter((entry) => /^week\s+\d+$/i.test(entry.label))
      .slice()
      .sort((left, right) => left.value - right.value) ?? []
  );
}

export function getAdjacentCfbWeek(
  weeks: readonly CfbCalendarEntry[],
  currentWeek: number,
  direction: number,
): number | undefined {
  if (!Number.isFinite(direction) || direction === 0) return undefined;
  const currentIndex = weeks.findIndex((entry) => entry.value === currentWeek);
  if (currentIndex < 0) return undefined;
  return weeks[currentIndex + Math.sign(direction)]?.value;
}

export function getCfbDefaultWeek(
  calendar: readonly CfbCalendarEntry[],
  seasonType: number,
): number | undefined {
  const season = calendar.find((entry) => entry.value === seasonType);
  return (
    season?.entries.find((entry) => /^week\s+\d+$/i.test(entry.label))?.value ??
    season?.entries[0]?.value
  );
}

export function formatCfbCalendarRange(
  entry: CfbCalendarEntry | undefined,
  locale?: string,
): string {
  if (!entry) return "";
  if (entry.detail) return entry.detail.replace(/\s*-\s*/, " – ");

  if (!entry.startDate || !entry.endDate) return "";
  const start = new Date(entry.startDate);
  const end = new Date(entry.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";

  try {
    const includeYear = start.getUTCFullYear() !== end.getUTCFullYear();
    const options: Intl.DateTimeFormatOptions = {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
      ...(includeYear ? { year: "numeric" } : {}),
    };
    const formatter = new Intl.DateTimeFormat(locale, options);
    return `${formatter.format(start)} – ${formatter.format(end)}`;
  } catch {
    return "";
  }
}

export function getCfbPostseasonCategory(
  eventValue: unknown,
): CfbPostseasonCategory {
  const event = asObject(eventValue);
  const competition = asObject(asArray(event.competitions)[0]);
  const noteValues = [
    ...asArray(competition.notes),
    ...asArray(event.notes),
  ].map(asObject);
  const noteText = noteValues
    .map((note) => getString(note.headline) ?? getString(note.text) ?? "")
    .join(" ");

  if (/college football playoff|\bCFP\b/i.test(noteText)) return "cfp";

  const competitionType = asObject(competition.type);
  if (
    /\bbowl\b/i.test(getString(competitionType.abbreviation) ?? "") ||
    /\bbowl\b/i.test(noteText)
  ) {
    return "bowl";
  }

  return "other";
}

export function getCfbPostseasonGameName(eventValue: unknown): string {
  const event = asObject(eventValue);
  const competition = asObject(asArray(event.competitions)[0]);
  const noteValues = [
    ...asArray(competition.notes),
    ...asArray(event.notes),
  ].map(asObject);
  return (
    noteValues
      .map((note) => getString(note.headline) ?? getString(note.text))
      .find((value): value is string => value !== undefined) ?? ""
  );
}

export function filterCfbPostseasonGames<T>(
  games: readonly T[],
  filter: CfbPostseasonFilter,
): T[] {
  if (filter === "all") return [...games];
  const expectedCategory = filter === "cfp" ? "cfp" : "bowl";
  return games.filter(
    (game) => getCfbPostseasonCategory(game) === expectedCategory,
  );
}

function toValidDate(value: unknown): Date | undefined {
  if (
    !value ||
    !(
      typeof value === "string" ||
      typeof value === "number" ||
      value instanceof Date
    )
  ) {
    return undefined;
  }

  const date =
    value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function getWeekStart(date: Date): number {
  const weekStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  weekStart.setDate(weekStart.getDate() - weekStart.getDay());
  return weekStart.getTime();
}

export function formatCfbGameHeaderTime(
  value: unknown,
  time: string,
  now: Date = new Date(),
): string {
  const date = toValidDate(value);
  if (
    !date ||
    Number.isNaN(now.getTime()) ||
    getWeekStart(date) <= getWeekStart(now)
  ) {
    return time;
  }

  try {
    const weekday = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
    }).format(date);
    const monthAndDay = new Intl.DateTimeFormat("en-US", {
      month: "numeric",
      day: "numeric",
    }).format(date);
    const timeWithoutWeekday = time.startsWith(`${weekday} `)
      ? time.slice(weekday.length + 1)
      : time;

    return [weekday, monthAndDay, timeWithoutWeekday.trim()]
      .filter(Boolean)
      .join(" ");
  } catch {
    return time;
  }
}

export function formatCfbGameDate(value: unknown, locale?: string): string {
  const date = toValidDate(value);
  if (!date) return "Date TBD";

  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return "Date TBD";
  }
}
