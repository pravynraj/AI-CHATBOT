import { Router } from 'express';
import bcrypt from 'bcrypt';
import { rateLimit } from 'express-rate-limit';
import User from '../models/User.js';
import {
  createCsrfToken,
  csrfCookieOptions,
  SESSION_COOKIE,
  sessionCookieOptions,
  signSessionToken,
  verifySessionToken,
  isValidCsrfToken,
  CSRF_COOKIE,
} from '../lib/authTokens.js';
import { requireAuth, requireCsrf } from '../middleware/auth.js';

const router = Router();
const passwordRounds = 12;

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

function validateCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body?.password;

  if (
    email.length > 254
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return { error: 'Enter a valid email address.' };
  }

  if (typeof password !== 'string') {
    return { error: 'Password is required.' };
  }

  const passwordBytes = Buffer.byteLength(password, 'utf8');
  if (passwordBytes < 8 || passwordBytes > 72) {
    return { error: 'Password must be between 8 and 72 UTF-8 bytes.' };
  }

  return { email, password };
}

function setCsrfCookie(res, token) {
  res.cookie(CSRF_COOKIE, token, csrfCookieOptions());
}

function issueSession(res, user) {
  const csrfToken = createCsrfToken();
  const sessionToken = signSessionToken(user.id, csrfToken);
  res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions());
  setCsrfCookie(res, csrfToken);
  return csrfToken;
}

function publicUser(user) {
  return { id: user.id, email: user.email };
}

router.get('/csrf', (req, res) => {
  const existing = req.cookies?.[CSRF_COOKIE];
  let sessionCsrfToken = '';
  try {
    const claims = verifySessionToken(req.cookies?.[SESSION_COOKIE] || '');
    if (typeof claims !== 'string' && isValidCsrfToken(claims.csrfToken)) {
      sessionCsrfToken = claims.csrfToken;
    }
  } catch {
    // An expired or missing session still gets an anonymous CSRF token for login/signup.
  }

  const csrfToken = sessionCsrfToken || (isValidCsrfToken(existing) ? existing : createCsrfToken());
  if (existing !== csrfToken) {
    setCsrfCookie(res, csrfToken);
  }

  res.json({ csrfToken });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post('/signup', authRateLimit, requireCsrf, async (req, res) => {
  const credentials = validateCredentials(req.body);
  if (credentials.error) return res.status(400).json({ error: credentials.error });

  const passwordHash = await bcrypt.hash(credentials.password, passwordRounds);
  try {
    const user = await User.create({ email: credentials.email, passwordHash });
    const csrfToken = issueSession(res, user);
    return res.status(201).json({ user: publicUser(user), csrfToken });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }
    throw error;
  }
});

router.post('/login', authRateLimit, requireCsrf, async (req, res) => {
  const credentials = validateCredentials(req.body);
  if (credentials.error) return res.status(400).json({ error: credentials.error });

  const user = await User.findOne({ email: credentials.email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(credentials.password, user.passwordHash))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }

  const csrfToken = issueSession(res, user);
  return res.json({ user: publicUser(user), csrfToken });
});

router.post('/logout', requireCsrf, (req, res) => {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  };
  res.clearCookie(SESSION_COOKIE, options);
  res.clearCookie(CSRF_COOKIE, options);
  res.status(204).end();
});

export default router;
