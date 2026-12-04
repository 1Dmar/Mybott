const mongoose = require('mongoose');

const SUPPORTED_LANGUAGES = Object.freeze(['en', 'ar', 'es', 'zh']);

const langsSchema = new mongoose.Schema({
  guildIds: { type: String, required: true, unique: true, index: true, trim: true },
  language: { type: String, enum: SUPPORTED_LANGUAGES, default: 'en', lowercase: true, trim: true },
}, { timestamps: true });

langsSchema.statics.supportedLanguages = () => SUPPORTED_LANGUAGES.slice();
langsSchema.statics.normalizeLanguage = (value) => {
  const normalized = String(value || '').toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LANGUAGES.includes(normalized) ? normalized : 'en';
};

const Langs = mongoose.models['serveroptions-languagess'] || mongoose.model('serveroptions-languagess', langsSchema);
Langs.SUPPORTED_LANGUAGES = SUPPORTED_LANGUAGES;
module.exports = Langs;
