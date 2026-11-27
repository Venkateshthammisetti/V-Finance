import { Schema } from 'mongoose';

const wholePaise = {
  validator: (value: number | null) => value === null || Number.isSafeInteger(value),
  message: '{PATH} must be a whole number of paise',
};

/** Required integer paise. Rejects floats, NaN and unsafe integers at the database layer too. */
export function paise(options: { min?: number } = {}) {
  return { type: Number, required: true as const, min: options.min, validate: wholePaise };
}

/** Optional integer paise, null when unknown (e.g. a card's credit limit not yet entered). */
export function paiseOrNull(options: { min?: number } = {}) {
  return { type: Number, default: null, min: options.min, validate: wholePaise };
}

/** Owner of every financial record. Immutable so a record can never move between users. */
export const userIdField = {
  type: Schema.Types.ObjectId,
  ref: 'User',
  required: true as const,
  immutable: true,
  index: true,
};

export const dateKeyField = {
  type: String,
  required: true as const,
  match: /^\d{4}-\d{2}-\d{2}$/,
};

export const softDeleteField = { type: Date, default: null };

export const schemaOptions = { timestamps: true, versionKey: false } as const;
