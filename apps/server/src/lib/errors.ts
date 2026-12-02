/**
 * Error-code catalogue. Every API error response is `{ error: <human message>, code: <stable machine code> }` so clients,
 * dashboards and alerts can rely on the code while the message stays free to change.
 * A route may pass a specific code; otherwise one is derived from the HTTP status.
 */
export const ERROR_CODES = {
  BAD_REQUEST: 400,
  INVALID_JSON: 400,
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  INVALID_CREDENTIALS: 401,
  CSRF_REJECTED: 403,
  ACCOUNT_LOCKED: 429,
  TOTP_REQUIRED: 401,
  INVALID_TOTP: 401,
  INVALID_LINK: 400,
  ACCOUNT_BANNED: 403,
  STAFF_2FA_REQUIRED: 403,
  PERMISSION_DENIED: 403,
  INTERNAL: 500,
  UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

const BY_STATUS: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE', 429: 'RATE_LIMITED', 503: 'UNAVAILABLE',
};

export const codeForStatus = (status: number): ErrorCode => BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL' : 'BAD_REQUEST');

export class HttpError extends Error {
  public code: ErrorCode;
  constructor(public status: number, message: string, code?: ErrorCode) {
    super(message);
    this.name = 'HttpError';
    this.code = code ?? codeForStatus(status);
  }
}
