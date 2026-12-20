const { Schema, model } = require("mongoose");

module.exports = model(
  "bot",
  new Schema({
    guildId: { type: String, required: true, unique: true },

    nickname: { type: String, default: "" },
    description: { type: String, default: "" },
    premiumTier: { type: Number, default: 0 }, // 0 = free, 1 = Tier1, 2 = Tier2
    assignedRoles: [{ type: String }],
    avatarURL: { type: String, default: "" },
    status: { type: String, default: "online" }, // "online" | "idle" | "dnd" | "invisible"

    // Per-guild module toggles
    modules: {
      autoResponder:    { type: Boolean, default: false },
      welcomeMessages:  { type: Boolean, default: false },
      moderation:       { type: Boolean, default: false },
      logs:             { type: Boolean, default: false },
      serverStatus:     { type: Boolean, default: false },
    },

    // Welcome message configuration
    welcome: {
      minecraftEnabled: { type: Boolean, default: false },
      minecraftMessage: { type: String, default: "Welcome {player} to {server}!" },
      minecraftAudience: { type: String, enum: ["every_join", "first_join"], default: "every_join" },
      minecraftDelaySeconds: { type: Number, min: 0, max: 10, default: 0 },
      minecraftSoundEnabled: { type: Boolean, default: false },
      minecraftSound: { type: String, default: "ORB_PICKUP" },
      embedColor: { type: String, default: "#4070f4" },
      enabled:    { type: Boolean, default: false },
    },

    // Log channel
    logChannelId: { type: String, default: null },

  })
);
