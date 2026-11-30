import { parseJwtExpiresIn } from '../../src/modules/auth/jwt-expiry';

describe('parseJwtExpiresIn', () => {
  it.each(['8h', '30m', '3600s', '1d', '2 hours', '7d'])('accepts %s', (v) => {
    expect(parseJwtExpiresIn(v)).toBe(v);
  });
  it.each(['', 'soon', '8 parsecs', 'h8', '8h; drop'])('rejects %p', (v) => {
    expect(() => parseJwtExpiresIn(v)).toThrow(/JWT_EXPIRES_IN/);
  });
});

describe('issued token lifetime keeps jsonwebtoken semantics', () => {
  // A unit-less digit string is milliseconds, as before the upgrade (jsonwebtoken/ms).
  // The default when JWT_EXPIRES_IN is unset is 8h. Public demo mode issues no exp.
  const { JwtService } = require('@nestjs/jwt');
  it.each([
    ['8h', 28800],
    ['15m', 900],
    ['1h', 3600],
    ['1d', 86400],
    ['3600s', 3600],
    ['3600', 3],
    ['0', 0],
    ['-1h', -3600],
  ])('%s gives exp - iat = %d seconds', (raw, seconds) => {
    const jwt = new JwtService({ secret: 'unit-test-only' });
    const token = jwt.sign({ sub: 'u' }, { expiresIn: parseJwtExpiresIn(raw as string) });
    const claims = jwt.decode(token) as { exp: number; iat: number };
    expect(claims.exp - claims.iat).toBe(seconds);
  });
  it('rejects an empty value at startup; before, signing threw at the first login', () => {
    expect(() => parseJwtExpiresIn('')).toThrow(/JWT_EXPIRES_IN/);
  });
});
