import pino from 'pino';

/** Level comes from LOG_LEVEL (default info); silent under tests. */
export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : (process.env.LOG_LEVEL || 'info'),
  // Never write credentials that might appear in logged objects.
  redact: { paths: ['req.headers.authorization', 'headers.authorization', 'password', '*.password', 'token', '*.token', 'idToken', '*.idToken'], censor: '[redacted]' },
});
