import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
  },
  ownerId: {
    type: String,
    required: true,
  },
  clientMessageId: {
    type: String,
    required: true,
    maxlength: 64,
  },
  role: {
    type: String,
    enum: ['user', 'assistant'],
    required: true,
  },
  content: {
    type: String,
    required: true,
    maxlength: 500_000,
  },
}, {
  timestamps: { createdAt: true, updatedAt: false },
});

messageSchema.index({ ownerId: 1, clientMessageId: 1 }, { unique: true });
messageSchema.index({ ownerId: 1, conversationId: 1, createdAt: 1 });

export const Message = mongoose.models.Message
  ?? mongoose.model('Message', messageSchema);
