export const MAX_REPORTS_PER_DAY = 10;
export const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface ReportCheck {
  reporterId: string;
  targetId: string;
  targetExists: boolean;
  /** Reporter already reported this target inside DUPLICATE_WINDOW_MS. */
  hasRecentDuplicate: boolean;
  /** Reports the reporter filed in the last 24h. */
  reportsToday: number;
}

export interface PolicyError { status: number; message: string }

/** Pure rules deciding whether a report may be filed. */
export function checkReportAllowed(c: ReportCheck): PolicyError | null {
  if (c.reporterId === c.targetId) return { status: 400, message: 'You cannot report yourself' };
  if (!c.targetExists) return { status: 404, message: 'Player not found' };
  if (c.hasRecentDuplicate) return { status: 409, message: 'You already reported this player recently' };
  if (c.reportsToday >= MAX_REPORTS_PER_DAY) return { status: 429, message: 'Daily report limit reached' };
  return null;
}
