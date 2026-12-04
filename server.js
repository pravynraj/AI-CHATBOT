import 'dotenv/config';
import mongoose from 'mongoose';
import { assertJwtSecret } from './lib/authTokens.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;

async function startServer() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required to start the chatbot server.');
  }
  assertJwtSecret();
  await mongoose.connect(process.env.MONGODB_URI);
  createApp().listen(port, () => {
    console.log(`Chatbot server listening on http://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error('Unable to start the chatbot server. Verify JWT_SECRET, MONGODB_URI, and database availability.');
  console.error(error.message);
  process.exitCode = 1;
});
