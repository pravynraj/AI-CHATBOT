import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
  },
  { timestamps: true },
);

const conversationSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, required: true, maxlength: 80, default: 'New chat' },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true },
);

conversationSchema.index({ ownerId: 1, updatedAt: -1 });

export default mongoose.model('Conversation', conversationSchema);
