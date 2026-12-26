const { Schema, model } = require('mongoose');

const schema = new Schema({
  discordUserId: { type: String, required: true, index: true },
  serverId: { type: String, required: true, index: true },
  expectedUsername: { type: String, trim: true, maxlength: 32, default: null },
  codeHash: { type: String, required: true, index: true },
  status: { type: String, enum: ['pending', 'processing', 'consumed', 'expired', 'rejected', 'cancelled'], default: 'pending', index: true },
  processingAttempts: { type: Number, min: 0, default: 0 },
  rejectionReason: { type: String, enum: ['wrong_server', 'username_mismatch', 'identity_conflict', null], default: null },
  codeExpiresAt: { type: Date, default: null, index: true },
  expiresAt: { type: Date, required: true },
  consumedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });

schema.index({ serverId: 1, codeHash: 1, status: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = model('PlayerLinkClaim', schema);
