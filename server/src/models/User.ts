import { type InferSchemaType, Schema, model } from 'mongoose';

/**
 * One document per Firebase user. Every financial collection references `_id`
 * from here as `userId`; the Firebase UID never appears in financial records.
 */
const userSchema = new Schema(
  {
    firebaseUid: { type: String, required: true, unique: true, immutable: true, maxlength: 128 },
    email: { type: String, default: null, lowercase: true, trim: true, maxlength: 320 },
    displayName: { type: String, default: null, trim: true, maxlength: 120 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    timezone: { type: String, enum: ['Asia/Kolkata'], default: 'Asia/Kolkata' },
    /** Set once the seed profile has been imported, so it never imports twice. */
    seededAt: { type: Date, default: null },
    lastSeenAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema);
