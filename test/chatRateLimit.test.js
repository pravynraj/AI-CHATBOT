import assert from 'node:assert/strict';
import express from 'express';
import test from 'node:test';
import chatRateLimit from '../lib/chatRateLimit.js';

test('allows 20 messages and returns a clear 429 for the next request', async (context) => {
  const app = express();
  app.post('/chat', chatRateLimit, (req, res) => res.sendStatus(204));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const url = `http://127.0.0.1:${server.address().port}/chat`;
  for (let request = 0; request < 20; request += 1) {
    const response = await fetch(url, { method: 'POST' });
    assert.equal(response.status, 204);
  }

  const limitedResponse = await fetch(url, { method: 'POST' });
  assert.equal(limitedResponse.status, 429);
  assert.match((await limitedResponse.json()).error, /Too many messages/);
});
