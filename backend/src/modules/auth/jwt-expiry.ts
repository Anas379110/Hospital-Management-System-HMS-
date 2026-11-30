import type { JwtModuleOptions } from '@nestjs/jwt';

// @nestjs/jwt 11 types expiresIn as a number of seconds or an `ms` duration
// string. The setting arrives from the environment as a plain string, so it is
// checked against the duration grammar `jsonwebtoken` accepts before it
// crosses that type boundary. An invalid value fails at startup instead of at
// the first login.
export type JwtExpiresIn = NonNullable<
  NonNullable<JwtModuleOptions['signOptions']>['expiresIn']
>;

const DURATION =
  /^-?\d+(\.\d+)?\s*(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i;

export function parseJwtExpiresIn(raw: string): JwtExpiresIn {
  const value = raw.trim();
  if (!DURATION.test(value)) {
    throw new Error(
      'JWT_EXPIRES_IN must be a duration such as 8h, 30m or 3600s',
    );
  }
  return value as JwtExpiresIn;
}
