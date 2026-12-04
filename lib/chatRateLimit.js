import { rateLimit } from 'express-rate-limit';

const chatRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many messages. Please wait before trying again.' },
});

export default chatRateLimit;
