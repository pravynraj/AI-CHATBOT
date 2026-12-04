import assert from 'node:assert/strict';
import cookieParser from 'cookie-parser';
import express from 'express';
import test from 'node:test';
import authRouter from '../routes/auth.js';

test('limits repeated signup and login attempts', async (context) => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', authRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const route = attempt % 2 === 0 ? 'login' : 'signup';
    const response = await fetch(`${baseUrl}/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 403);
  }

  const limited = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(limited.status, 429);
  assert.match((await limited.json()).error, /authentication attempts/i);
});
