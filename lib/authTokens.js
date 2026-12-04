import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';

export const SESSION_COOKIE = 'chat_session';
export const CSRF_COOKIE = 'csrf_token';
export const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;

export function assertJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }
  return secret;
}

function signCsrfNonce(nonce) {
  return createHmac('sha256', assertJwtSecret()).update(nonce).digest('base64url');
}

export function createCsrfToken() {
  const nonce = randomBytes(32).toString('base64url');
  return `${nonce}.${signCsrfNonce(nonce)}`;
}

export function isValidCsrfToken(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/.test(token)) {
    return false;
  }
  const [nonce, signature, extra] = token.split('.');
  if (!nonce || !signature || extra !== undefined) return false;

  const expected = Buffer.from(signCsrfNonce(nonce));
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function signSessionToken(userId, csrfToken) {
  return jwt.sign({ csrfToken }, assertJwtSecret(), {
    algorithm: 'HS256',
    subject: String(userId),
    expiresIn: SESSION_DURATION_MS / 1000,
  });
}

export function verifySessionToken(token) {
  return jwt.verify(token, assertJwtSecret(), { algorithms: ['HS256'] });
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_DURATION_MS,
  };
}

export function csrfCookieOptions() {
  return sessionCookieOptions();
}
