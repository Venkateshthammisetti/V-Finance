import { type VerifiedIdentity } from '../lib/firebase.js';
import { User } from '../models/User.js';

export interface AppUser {
  id: string;
  email: string | null;
  displayName: string | null;
  currency: 'INR';
  timezone: 'Asia/Kolkata';
  seeded: boolean;
}

export interface UserService {
  /** Finds the user for a verified Firebase identity, creating it on first sign-in. */
  resolve(identity: VerifiedIdentity): Promise<AppUser>;
}

export const mongoUserService: UserService = {
  async resolve(identity) {
    const doc = await User.findOneAndUpdate(
      { firebaseUid: identity.uid },
      {
        $set: { email: identity.email, lastSeenAt: new Date() },
        $setOnInsert: { firebaseUid: identity.uid },
      },
      { upsert: true, new: true, runValidators: true },
    ).lean();

    return {
      id: String(doc._id),
      email: doc.email ?? null,
      displayName: doc.displayName ?? null,
      currency: doc.currency,
      timezone: doc.timezone,
      seeded: doc.seededAt !== null,
    };
  },
};
