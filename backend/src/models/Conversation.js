import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema({
  ownerId: {
    type: String,
    required: true,
    index: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  isPinned: {
    type: Boolean,
    default: false,
  },
  isFavorite: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
});

conversationSchema.index({ ownerId: 1, isPinned: -1, updatedAt: -1 });
conversationSchema.virtual('messages', {
  ref: 'Message',
  localField: '_id',
  foreignField: 'conversationId',
});

export const Conversation = mongoose.models.Conversation
  ?? mongoose.model('Conversation', conversationSchema);
