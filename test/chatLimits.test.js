import assert from 'node:assert/strict';
import test from 'node:test';
import { selectModelHistory, validateMessage } from '../lib/chatLimits.js';

test('validates text messages and enforces the length boundary', () => {
  assert.deepEqual(validateMessage('  hello  '), { message: 'hello' });
  assert.ok(validateMessage(' \n ').error);
  assert.ok(validateMessage(null).error);
  assert.equal(validateMessage('x'.repeat(8000)).message.length, 8000);
  assert.ok(validateMessage('x'.repeat(8001)).error);
});

test('keeps recent history within the message cap and begins on a user turn', () => {
  const messages = Array.from({ length: 30 }, (_, index) => ({
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `message ${index}`,
  }));
  const selected = selectModelHistory(messages);

  assert.equal(selected.length, 20);
  assert.equal(selected[0].role, 'user');
  assert.equal(selected.at(-1).content, 'message 29');
});

test('keeps model history within the character cap', () => {
  const messages = [
    { role: 'user', content: 'u'.repeat(8000) },
    { role: 'assistant', content: 'a'.repeat(8000) },
    { role: 'user', content: 'u'.repeat(8000) },
    { role: 'assistant', content: 'a'.repeat(8000) },
  ];
  const selected = selectModelHistory(messages);

  assert.ok(selected.reduce((total, message) => total + message.content.length, 0) <= 24000);
  assert.equal(selected[0].role, 'user');
});
