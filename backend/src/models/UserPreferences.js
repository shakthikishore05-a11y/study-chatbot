import mongoose from 'mongoose';

const userPreferencesSchema = new mongoose.Schema({
  ownerId: {
    type: String,
    required: true,
    unique: true,
  },
  theme: {
    type: String,
    enum: ['dark', 'light'],
    default: 'dark',
  },
  memoryEnabled: {
    type: Boolean,
    default: false,
  },
  customInstructions: {
    type: String,
    trim: true,
    maxlength: 2_000,
    default: '',
  },
}, { timestamps: true });

export const UserPreferences = mongoose.models.UserPreferences
  ?? mongoose.model('UserPreferences', userPreferencesSchema);
