'use strict';

const mongoose = require('mongoose');

const pluginDownloadCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  downloads: { type: Number, default: 0, min: 0 },
  lastDownloadedAt: { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.models.ProMcBotPluginDownloadCounter
  || mongoose.model('ProMcBotPluginDownloadCounter', pluginDownloadCounterSchema);
