const { Schema, model } = require('mongoose');

const presetSectionsSchema = new Schema({
  moderation: {
    type: new Schema({
      automod: {
        enabled: { type: Boolean, default: false },
        action: { type: String, default: 'warn', maxlength: 20 },
        logChannel: { type: String, default: '', maxlength: 64 },
        filters: {
          badwords: { type: Boolean, default: false },
          links: { type: Boolean, default: false },
          invites: { type: Boolean, default: false },
          spam: { type: Boolean, default: false },
          caps: { type: Boolean, default: false },
          mentions: { type: Boolean, default: false },
        },
        limits: {
          capsPercentage: { type: Number, default: 70 },
          spamCount: { type: Number, default: 5 },
          spamInterval: { type: Number, default: 5000 },
          maxMentions: { type: Number, default: 5 },
        },
      },
    }, { _id: false, versionKey: false }),
    default: undefined,
  },
  welcome: {
    type: new Schema({
      enabled: { type: Boolean, default: false },
      message: { type: String, default: '', maxlength: 500 },
      audience: { type: String, enum: ['every_join', 'first_join'], default: 'every_join' },
      delaySeconds: { type: Number, min: 0, max: 10, default: 0 },
      soundEnabled: { type: Boolean, default: false },
      sound: { type: String, default: 'ORB_PICKUP', maxlength: 32 },
    }, { _id: false, versionKey: false }),
    default: undefined,
  },
  smartActions: { type: [String], default: undefined },
  achievements: {
    type: [{
      title: { type: String, required: true, maxlength: 40 },
      description: { type: String, required: true, maxlength: 140 },
      icon: { type: String, required: true, maxlength: 100 },
      trigger: { type: String, required: true, maxlength: 40 },
      goal: { type: Number, min: 1, max: 100000, default: 1 },
    }],
    default: undefined,
    validate: value => !value || value.length <= 5,
  },
}, { _id: false, versionKey: false });

const schema = new Schema({
  // Discord guild id that owns this saved preset.
  serverId: { type: String, required: true, index: true },
  name: { type: String, required: true, maxlength: 60 },
  description: { type: String, default: '', maxlength: 200 },
  // Built-in preset id this preset was copied from, if any (e.g. 'smp').
  sourcePresetId: { type: String, default: null, maxlength: 40 },
  // Server type hint copied from the source preset (e.g. 'smp').
  serverType: { type: String, default: null, maxlength: 40 },
  sections: { type: presetSectionsSchema, required: true },
  createdBy: { type: String, required: true },
  lastAppliedAt: { type: Date, default: null },
  lastAppliedBy: { type: String, default: null },
}, { timestamps: true, versionKey: false });

schema.index({ serverId: 1, createdAt: -1 });

module.exports = model('SavedServerPreset', schema);
