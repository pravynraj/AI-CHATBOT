import { Router } from 'express';
import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import { requireAuth, requireCsrf } from '../middleware/auth.js';

const router = Router();

function isValidChatId(chatId) {
  return mongoose.isValidObjectId(chatId);
}

router.use(requireAuth);

router.get('/', async (req, res) => {
  const conversations = await Conversation.find({ ownerId: req.user._id }, 'title updatedAt')
    .sort({ updatedAt: -1 });
  res.json(
    conversations.map((conversation) => ({
      id: conversation.id,
      title: conversation.title,
      updatedAt: conversation.updatedAt,
    })),
  );
});

router.post('/', requireCsrf, async (req, res) => {
  const conversation = await Conversation.create({
    title: 'New chat',
    ownerId: req.user._id,
  });
  res.status(201).json({
    id: conversation.id,
    title: conversation.title,
    updatedAt: conversation.updatedAt,
  });
});

router.get('/:chatId', async (req, res) => {
  if (!isValidChatId(req.params.chatId)) {
    return res.status(400).json({ error: 'A valid chat ID is required.' });
  }

  const conversation = await Conversation.findOne({
    _id: req.params.chatId,
    ownerId: req.user._id,
  });
  if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });

  res.json({
    id: conversation.id,
    title: conversation.title,
    messages: conversation.messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
    })),
  });
});

router.patch('/:chatId', requireCsrf, async (req, res) => {
  if (!isValidChatId(req.params.chatId)) {
    return res.status(400).json({ error: 'A valid chat ID is required.' });
  }

  const title = req.body?.title;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 80) {
    return res.status(400).json({ error: 'A title between 1 and 80 characters is required.' });
  }

  const conversation = await Conversation.findOneAndUpdate(
    { _id: req.params.chatId, ownerId: req.user._id },
    { title: title.trim() },
    { returnDocument: 'after', runValidators: true },
  );
  if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });

  res.json({
    id: conversation.id,
    title: conversation.title,
    updatedAt: conversation.updatedAt,
  });
});

router.delete('/:chatId', requireCsrf, async (req, res) => {
  if (!isValidChatId(req.params.chatId)) {
    return res.status(400).json({ error: 'A valid chat ID is required.' });
  }

  const conversation = await Conversation.findOneAndDelete({
    _id: req.params.chatId,
    ownerId: req.user._id,
  });
  if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });
  res.status(204).end();
});

export default router;
