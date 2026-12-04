import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../app.js';
import { createCsrfToken, SESSION_COOKIE } from '../lib/authTokens.js';
import Conversation from '../models/Conversation.js';
import User from '../models/User.js';

let mongo;
let app;

async function createAccount(email, password = 'correct-horse-battery') {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf');
  const response = await agent
    .post('/api/auth/signup')
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send({ email, password });

  assert.equal(response.status, 201);
  return { agent, user: response.body.user };
}

before(async () => {
  process.env.JWT_SECRET = 'test-secret-with-at-least-32-bytes-long';
  process.env.NODE_ENV = 'test';
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('logged-out users receive 401 for chat list and generation requests', async () => {
  const anonymous = request(app);
  const chatId = new mongoose.Types.ObjectId().toString();
  const list = await anonymous.get('/api/chats');
  const create = await anonymous.post('/api/chats').send({});
  const read = await anonymous.get(`/api/chats/${chatId}`);
  const rename = await anonymous.patch(`/api/chats/${chatId}`).send({ title: 'Nope' });
  const remove = await anonymous.delete(`/api/chats/${chatId}`);
  const generate = await anonymous.post('/chat').send({
    chatId,
    message: 'Should not be accepted',
  });

  assert.equal(list.status, 401);
  assert.equal(create.status, 401);
  assert.equal(read.status, 401);
  assert.equal(rename.status, 401);
  assert.equal(remove.status, 401);
  assert.equal(generate.status, 401);
});

test('signup hashes passwords and sets an HttpOnly SameSite session cookie', async () => {
  const { user } = await createAccount('hash-check@example.test');
  const storedUser = await User.findById(user.id).select('+passwordHash');

  assert.notEqual(storedUser.passwordHash, 'correct-horse-battery');
  assert.equal(await bcrypt.compare('correct-horse-battery', storedUser.passwordHash), true);

  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf');
  const login = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send({ email: 'HASH-CHECK@example.test', password: 'correct-horse-battery' });

  assert.equal(login.status, 200);
  assert.match(login.headers['set-cookie'].join(';'), /chat_session=.*HttpOnly/);
  assert.match(login.headers['set-cookie'].join(';'), /SameSite=Strict/);
  assert.match(login.headers['set-cookie'].join(';'), /Max-Age=43200/);
  assert.ok(login.body.csrfToken);
});

test('requires a valid signed CSRF token for authentication mutations', async () => {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf');
  const response = await agent
    .post('/api/auth/signup')
    .set('X-CSRF-Token', `${csrf.body.csrfToken}forged`)
    .send({ email: 'csrf@example.test', password: 'correct-horse-battery' });

  assert.equal(response.status, 403);
  assert.equal(await User.countDocuments({ email: 'csrf@example.test' }), 0);
});

test('sets the session cookie Secure in production', async () => {
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const csrf = await request(app).get('/api/auth/csrf');
    const csrfCookie = csrf.headers['set-cookie'][0].split(';')[0];
    const response = await request(app)
      .post('/api/auth/signup')
      .set('Cookie', csrfCookie)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: 'secure-cookie@example.test', password: 'correct-horse-battery' });

    assert.equal(response.status, 201);
    assert.match(response.headers['set-cookie'].join(';'), /chat_session=.*Secure/);
  } finally {
    process.env.NODE_ENV = previousEnvironment;
  }
});

test('logout clears the session and prevents further authenticated requests', async () => {
  const account = await createAccount('logout-check@example.test');
  const csrfToken = (await account.agent.get('/api/auth/csrf')).body.csrfToken;
  const logout = await account.agent
    .post('/api/auth/logout')
    .set('X-CSRF-Token', csrfToken);
  const session = await account.agent.get('/api/auth/me');

  assert.equal(logout.status, 204);
  assert.match(logout.headers['set-cookie'].join(';'), /chat_session=;/);
  assert.equal(session.status, 401);
});

test('user B cannot list, read, rename, delete, or generate in user A chat', async () => {
  const accountA = await createAccount('owner-a@example.test');
  const accountB = await createAccount('owner-b@example.test');
  const csrfB = (await accountB.agent.get('/api/auth/csrf')).body.csrfToken;
  const created = await accountA.agent
    .post('/api/chats')
    .set('X-CSRF-Token', (await accountA.agent.get('/api/auth/csrf')).body.csrfToken)
    .send({ ownerId: accountB.user.id, title: 'Forged owner' });

  assert.equal(created.status, 201);
  assert.equal(created.body.title, 'New chat');
  const chatId = created.body.id;
  await Conversation.updateOne(
    { _id: chatId, ownerId: accountA.user.id },
    { $push: { messages: { role: 'user', content: 'Owner A private message' } } },
  );

  const listB = await accountB.agent.get('/api/chats');
  const readB = await accountB.agent.get(`/api/chats/${chatId}`);
  const renameB = await accountB.agent
    .patch(`/api/chats/${chatId}`)
    .set('X-CSRF-Token', csrfB)
    .send({ title: 'Stolen title' });
  const deleteB = await accountB.agent
    .delete(`/api/chats/${chatId}`)
    .set('X-CSRF-Token', csrfB);
  const generateB = await accountB.agent
    .post('/chat')
    .set('X-CSRF-Token', csrfB)
    .send({ chatId, message: 'Try to use someone else’s conversation' });

  assert.equal(listB.status, 200);
  assert.deepEqual(listB.body, []);
  assert.equal(readB.status, 404);
  assert.equal(renameB.status, 404);
  assert.equal(deleteB.status, 404);
  assert.equal(generateB.status, 404);

  const stillOwned = await accountA.agent.get(`/api/chats/${chatId}`);
  assert.equal(stillOwned.status, 200);
  assert.equal(stillOwned.body.title, 'New chat');
  assert.equal(stillOwned.body.messages[0].content, 'Owner A private message');
});

test('legacy conversations without an owner remain stored but hidden', async () => {
  const account = await createAccount('legacy-owner-check@example.test');
  const legacyId = new mongoose.Types.ObjectId();
  await Conversation.collection.insertOne({
    _id: legacyId,
    title: 'Legacy conversation',
    messages: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const list = await account.agent.get('/api/chats');
  const read = await account.agent.get(`/api/chats/${legacyId}`);
  const legacyDocument = await Conversation.collection.findOne({ _id: legacyId });

  assert.equal(list.status, 200);
  assert.equal(list.body.some((chat) => chat.id === legacyId.toString()), false);
  assert.equal(read.status, 404);
  assert.ok(legacyDocument);
});

test('expired session cookies are rejected and cleared', async () => {
  const user = await User.create({
    email: 'expired-session@example.test',
    passwordHash: await bcrypt.hash('correct-horse-battery', 4),
  });
  const csrfToken = createCsrfToken();
  const expiredToken = jwt.sign({ csrfToken }, process.env.JWT_SECRET, {
    subject: user.id,
    expiresIn: -1,
  });
  const response = await request(app)
    .get('/api/auth/me')
    .set('Cookie', `${SESSION_COOKIE}=${expiredToken}`);

  assert.equal(response.status, 401);
  assert.match(response.headers['set-cookie'].join(';'), /chat_session=;/);
});
