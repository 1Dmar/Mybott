const { Schema, model } = require('mongoose');

const achievementSchema = new Schema({
  id: { type: String, required: true, maxlength: 40 },
  title: { type: String, required: true, maxlength: 40 },
  description: { type: String, required: true, maxlength: 140 },
  icon: { type: String, required: true, maxlength: 100000 },
  trigger: { type: String, enum: ['first_join', 'joins', 'playtime_minutes', 'active_days', 'long_session_minutes', 'weekend_joins', 'consecutive_days'], required: true },
  goal: { type: Number, min: 1, max: 100000, default: 1 },
}, { _id: false, versionKey: false });

const schema = new Schema({
  serverId: { type: String, required: true, unique: true, index: true },
  achievements: { type: [achievementSchema], default: [], validate: value => value.length <= 5 },
}, { timestamps: true, versionKey: false });

module.exports = model('ServerAchievementConfig', schema);
