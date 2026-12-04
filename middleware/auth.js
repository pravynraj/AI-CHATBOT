import mongoose from 'mongoose';
import User from '../models/User.js';
import { isValidCsrfToken, SESSION_COOKIE, verifySessionToken } from '../lib/authTokens.js';

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) {
    return res.status(401).json({ error: 'Please log in to continue.' });
  }

  let claims;
  try {
    claims = verifySessionToken(token);
  } catch {
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
    });
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }

  if (typeof claims === 'string' || typeof claims.sub !== 'string' || !mongoose.isValidObjectId(claims.sub)) {
    return res.status(401).json({ error: 'Your session is invalid. Please log in again.' });
  }

  const user = await User.findById(claims.sub).select('_id email');
  if (!user) {
    return res.status(401).json({ error: 'Your session is no longer valid. Please log in again.' });
  }

  req.user = user;
  req.sessionClaims = claims;
  return next();
}

export function requireCsrf(req, res, next) {
  const cookieToken = req.cookies?.csrf_token;
  const headerToken = req.get('x-csrf-token');
  if (
    typeof cookieToken !== 'string'
    || typeof headerToken !== 'string'
    || cookieToken !== headerToken
    || !isValidCsrfToken(cookieToken)
    || (req.sessionClaims && req.sessionClaims.csrfToken !== cookieToken)
  ) {
    return res.status(403).json({ error: 'Invalid CSRF token. Refresh the page and try again.' });
  }

  return next();
}
