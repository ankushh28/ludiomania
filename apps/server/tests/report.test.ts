import { describe, expect, it } from 'vitest';
import { checkReportAllowed, MAX_REPORTS_PER_DAY, ReportCheck } from '../src/reportPolicy';

const base: ReportCheck = { reporterId: 'a', targetId: 'b', targetExists: true, hasRecentDuplicate: false, reportsToday: 0 };

describe('report policy', () => {
  it('allows a normal report', () => expect(checkReportAllowed(base)).toBeNull());
  it('rejects self reports', () => expect(checkReportAllowed({ ...base, targetId: 'a' })?.status).toBe(400));
  it('rejects unknown targets', () => expect(checkReportAllowed({ ...base, targetExists: false })?.status).toBe(404));
  it('rejects duplicates inside the window', () => expect(checkReportAllowed({ ...base, hasRecentDuplicate: true })?.status).toBe(409));
  it('enforces the daily cap', () => {
    expect(checkReportAllowed({ ...base, reportsToday: MAX_REPORTS_PER_DAY - 1 })).toBeNull();
    expect(checkReportAllowed({ ...base, reportsToday: MAX_REPORTS_PER_DAY })?.status).toBe(429);
  });
});
