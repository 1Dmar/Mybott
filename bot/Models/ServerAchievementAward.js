const { Schema, model } = require('mongoose');

const schema = new Schema({
  serverId: { type: String, required: true, index: true },
  uuid: { type: String, required: true, trim: true, lowercase: true },
  username: { type: String, required: true, trim: true, maxlength: 32 },
  achievementId: { type: String, required: true, maxlength: 40 },
  awardedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true, versionKey: false });

schema.index({ serverId: 1, uuid: 1, achievementId: 1 }, { unique: true });
schema.index({ serverId: 1, uuid: 1, awardedAt: -1 });

module.exports = model('ServerAchievementAward', schema);
