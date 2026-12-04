import express from 'express';
import cookieParser from 'cookie-parser';
import { GoogleGenAI } from '@google/genai';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import chatRateLimit from './lib/chatRateLimit.js';
import { requireAuth, requireCsrf } from './middleware/auth.js';
import { selectModelHistory, validateMessage } from './lib/chatLimits.js';
import Conversation from './models/Conversation.js';
import authRouter from './routes/auth.js';
import conversationsRouter from './routes/conversations.js';

const clientBuildDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), 'client', 'dist');

async function saveAssistantMessage(conversation, content) {
  if (!content) return;
  conversation.messages.push({ role: 'assistant', content });
  await conversation.save();
}

export function createApp() {
  const app = express();
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.use(express.static(clientBuildDirectory));
  app.use('/api/auth', authRouter);
  app.use('/api/chats', conversationsRouter);

  app.post('/chat', requireAuth, requireCsrf, chatRateLimit, async (req, res) => {
    const { message, chatId } = req.body ?? {};
    const validation = validateMessage(message);
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    if (!mongoose.isValidObjectId(chatId)) {
      return res.status(400).json({ error: 'A valid chatId is required.' });
    }

    const conversation = await Conversation.findOne({
      _id: chatId,
      ownerId: req.user._id,
    });
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'The chatbot is not configured. Set GEMINI_API_KEY on the server.' });
    }

    conversation.messages.push({ role: 'user', content: validation.message });
    if (conversation.messages.filter((item) => item.role === 'user').length === 1) {
      conversation.title = validation.message.slice(0, 40);
    }
    await conversation.save();

    const contents = selectModelHistory(conversation.messages).map((item) => ({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: item.content }],
    }));
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const generationController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) generationController.abort();
    });
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    let responseText = '';

    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: { abortSignal: generationController.signal },
      });
      for await (const chunk of stream) {
        if (res.destroyed) return;
        if (chunk.text) {
          responseText += chunk.text;
          res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
        }
      }
      await saveAssistantMessage(conversation, responseText);
      res.write('event: done\ndata: {}\n\n');
      res.end();
    } catch (error) {
      if (generationController.signal.aborted) {
        await saveAssistantMessage(conversation, responseText);
        return;
      }
      console.error('Gemini streaming request failed:', error);
      if (!res.destroyed) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: 'The response could not be generated. Please try again.' })}\n\n`);
        res.end();
      }
    }
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error('Request failed:', error);
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
    res.status(status).json({
      error: status === 413
        ? 'Request body is too large.'
        : status < 500
          ? 'Invalid request body.'
          : 'An unexpected server error occurred.',
    });
  });

  return app;
}
