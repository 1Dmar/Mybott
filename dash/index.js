// dash/index.js — Full Dashboard Backend
// Handles all web routes, Discord OAuth, and page serving

// Load env in dev
if (process.env.NODE_ENV !== 'production') {
  try { require('dotenv-flow').config(); } catch (e) {}
}

const express    = require('express');
const multer     = require('multer');
const passport   = require('passport');
const mongoose   = require('mongoose');
const path       = require('path');
const fs         = require('fs');
const session    = require('express-session');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const cors       = require('cors');
const DiscordStrategy = require('passport-discord').Strategy;
const { MongoStore } = require('connect-mongo');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const TelemetryEvent = require('../bot/Models/TelemetryEvent');
const PluginInstance = require('../bot/Models/PluginInstance');
const PluginCredential = require('../bot/Models/PluginCredential');
const { authenticatePluginRequest, encryptSecret, hashToken } = require('../bot/utils/pluginSecurity');
const AutomationRule = require('../bot/Models/AutomationRule');
const AutomationExecution = require('../bot/Models/AutomationExecution');
const ChangelogEntry = require('../bot/Models/ChangelogEntry');
const AdminMember = require('../bot/Models/AdminMember');
const PartnerApplication = require('../bot/Models/PartnerApplication');
const Partner = require('../bot/Models/Partner');
const { normalizeApplicationInput, validateApplication, approveApplication, renewPartner, endPartner, getActivePartnerDiscount, PARTNER_DISCOUNT_PERCENTAGE, PARTNER_PRODUCT } = require('../bot/utils/partnerService');
const { DEFAULT_CHANGELOG_ENTRIES } = require('../bot/utils/changelogData');
const { summarizeTelemetry, WINDOW_MS } = require('../bot/utils/intelligenceEngine');
const { analyzePlayers } = require('../bot/utils/playerIntelligenceEngine');
const { summarizeNetwork } = require('../bot/utils/networkIntelligenceEngine');
const { interpretEvidence, available: aiAvailable } = require('../bot/utils/aiInterpretationEngine');
const { runEnabledRules } = require('../bot/utils/automationEngine');
const { PLANS, getPlan, getEntitlement, hasFeature, requiredPlanFor, PLAN_ORDER } = require('../bot/utils/entitlements');
const Subscription = require('../bot/Models/Subscription');
const Payment = require('../bot/Models/Payment');
const Invoice = require('../bot/Models/Invoice');
const BillingEvent = require('../bot/Models/BillingEvent');
const Report = require('../bot/Models/Report');
const Notification = require('../bot/Models/Notification');
const SecurityEvent = require('../bot/Models/SecurityEvent');
const AuditLog = require('../bot/Models/AuditLog');
const TestLabSession = require('../bot/Models/TestLabSession');
const { normalizeConfig, startSession, stopSession, sendChat, touchTestPlugin } = require('../bot/utils/testLabService');
const PlayerIdentity = require('../bot/Models/PlayerIdentity');
const PlayerLinkClaim = require('../bot/Models/PlayerLinkClaim');
const PlayerAccount = require('../bot/Models/PlayerAccount');
const MinecraftIdentity = require('../bot/Models/MinecraftIdentity');
const PlayerServerLink = require('../bot/Models/PlayerServerLink');
const PlayerCardSettings = require('../bot/Models/PlayerCardSettings');
const ServerAchievementConfig = require('../bot/Models/ServerAchievementConfig');
const ServerAchievementAward = require('../bot/Models/ServerAchievementAward');
const { normalizeServerAchievementDefinitions, normalizeServerAchievementIcon, getServerAchievementProgress, SERVER_ACHIEVEMENT_LIMIT, SERVER_ACHIEVEMENT_ICON_SIZE, SERVER_ACHIEVEMENT_TRIGGERS, SERVER_ACHIEVEMENT_ICONS } = require('../bot/utils/serverAchievements');
const { getForGuild, ensureFreeSubscription, consumeUsage, releaseUsage } = require('../bot/utils/entitlementService');
const { verifyPayPalWebhook, providerConfigured, processVerifiedEvent, getPaymentCatalog, getPublicPlans, inspectPayPalConfiguration, createCheckout, cancelSubscription, formatPayPalError, getPayPalErrorDetails } = require('../bot/utils/billingService');
const { generateWeeklyReport } = require('../bot/utils/weeklyReportEngine');
const { createNotification, listNotifications, markRead, resolveNotification, resolveOpenByDedupeKey } = require('../bot/utils/notificationService');
const { recordSecurityEvent } = require('../bot/utils/securityEventService');
const { recordAudit } = require('../bot/utils/auditLogService');
const { latestOnlinePlayers } = require('../bot/utils/telemetryProjection');
const { getWorkspaceGuilds, resolveWorkspaceGuildReference } = require('./guildAccess');
const { botAccessDecision, botAccessPayload, buildBotInviteUrl, getBotMembership, resolveBotMembership } = require('./botAccess');
const { getGuildVisual } = require('./serverVisuals');
const { buildServerInfoUpdate, normalizeMinecraftSettings } = require('./settingsValidation');
const { getConfigurationStatus } = require('./configurationStatus');
const { DEFAULT_AUTOMOD, normalizeAutomod } = require('./moderationConfig');
const { buildPublicStats } = require('./publicStats');
const { validatePublicUsername, normalizePublicUsername } = require('./publicProfile');
const { renderPublicProfileCard } = require('./publicProfileCard');
const { generatePlayerCard, rendererAvailable: playerCardRendererAvailable } = require('../bot/utils/playerCardGenerator');
const { buildTelemetryDocuments, buildTelemetryBulkOperations, summarizeTelemetryWrite, MAX_EVENTS } = require('./telemetryIngest');
const { isAllowedCorsOrigin, isSameOriginMutation } = require('./securityPolicy');
const { buildPublicBaseUrl } = require('./urlPolicy');
const { getSessionSecret, sanitizeDiscordProfile } = require('./authPolicy');
const { operationIdForRequest } = require('./observability');
const { mapWithConcurrency } = require('./asyncPool');
const { getTrustpilotStats } = require('./trustpilotStats');
const { getSmartActionPreset, getSmartActionState, validateSmartActionChannel } = require('../bot/utils/smartActions');
const { sendSupportEmail, DEFAULT_FROM_EMAIL } = require('../bot/utils/emailService');
const SavedServerPreset = require('../bot/Models/SavedServerPreset');
const {
  PRESET_SECTIONS,
  MAX_SAVED_PRESETS_PER_SERVER,
  MAX_ENABLED_SMART_ACTIONS,
  MAX_PRESET_NAME_LENGTH,
  MAX_PRESET_DESCRIPTION_LENGTH,
  BUILTIN_SERVER_PRESETS,
  getBuiltinPreset,
  validatePresetSections,
  normalizePresetName,
  collectCurrentPresetSections,
  presetMatchesCurrent,
  buildApplyPlan,
  summarizePresetSections,
  isModerationLocked,
  lockedSmartActionKeys,
  hasLockedPremiumSection,
  stripLockedPresetSections,
  presetLockReport,
  redactLockedPresetSections,
} = require('../bot/utils/serverPresets');
const { tokenMatches, parseInbound, storeInbound, restoreMailgunAttachments, replyToConversation } = require('../bot/utils/supportInboxService');

// Plugin heartbeats are sent every 15s (bounded to 30s by the plugin). Three
// missed beats are enough to show a reliable offline state without waiting minutes.
const PLUGIN_FRESHNESS_MS = 90 * 1000;
const OFFLINE_CHART_GRACE_MS = 30 * 60 * 1000;
function isPluginFresh(plugin, now = Date.now()) {
  return Boolean(plugin?.status === 'online' && plugin?.lastSeenAt && new Date(plugin.lastSeenAt).getTime() >= now - PLUGIN_FRESHNESS_MS);
}

// ── Models ──────────────────────────────────────────────────────
const ServerInfo     = require('../bot/Models/Server');
const GuildSettings  = require('../bot/Models/GuildSettings');
const BotConfig       = require('../bot/Models/BotConfig');
const UserProfile      = require('../bot/Models/UserProfile');
const ProfileFollow    = require('../bot/Models/ProfileFollow');
const ProfileLike      = require('../bot/Models/ProfileLike');
const Review           = require('../bot/Models/Review');
const NetworkRole      = require('../bot/Models/NetworkRole');
const SupportConversation = require('../bot/Models/SupportConversation');
const SupportMessage = require('../bot/Models/SupportMessage');
const SupportAttachment = require('../bot/Models/SupportAttachment');
const ProductEvent = require('../bot/Models/ProductEvent');
const PluginDownloadCounter = require('../bot/Models/PluginDownloadCounter');
const { isCompletedGetDownload, recordCompletedDownload } = require('./pluginDownloads');
const { createDemoPlayerProfile } = require('./demoPlayerCard');

// ── Express App ──────────────────────────────────────────────────
const app = express();
const dashboardApiLimiter = rateLimit({ windowMs: 60 * 1000, max: 180, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'dashboard_api_rate_limited' } });
const emailSendLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'email_send_rate_limited' } });
const inboundUpload = multer({ storage: multer.memoryStorage(), limits: { files: 8, fileSize: 15 * 1024 * 1024, fields: 40, fieldSize: 256 * 1024 } });
// Rich dashboard forms and image metadata can exceed the old parser ceiling.
// Keep the limit bounded while allowing normal image-related payloads.
const REQUEST_BODY_LIMIT = '5mb';
const REQUEST_PARAMETER_LIMIT = 1000;

app.use((req, res, next) => {
  req.operationId = operationIdForRequest(req.get('x-request-id'));
  res.set('X-Request-Id', req.operationId);
  next();
});

app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedCorsOrigin(origin)),
  credentials: true,
  exposedHeaders: ['X-Request-Id'],
  methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
}));
app.use(express.json({
  limit: REQUEST_BODY_LIMIT,
  verify: (req, res, buffer) => {
    if (req.path === '/api/v1/telemetry/events' || req.path === '/api/v1/plugin/capabilities' || req.path.startsWith('/api/billing/webhook/') || req.path === '/api/inbound/support') req.rawBody = Buffer.from(buffer);
  }
}));
app.use(bodyParser.urlencoded({ extended: true, limit: REQUEST_BODY_LIMIT, parameterLimit: REQUEST_PARAMETER_LIMIT }));
app.use((req, res, next) => {
  const isExternalProtocol = req.path.startsWith('/api/v1/') || req.path.startsWith('/api/billing/webhook/') || req.path === '/api/inbound/support';
  if (!isExternalProtocol && !isSameOriginMutation(req)) return res.status(403).json({ success: false, error: 'cross_origin_request_blocked' });
  next();
});
app.use(cookieParser());
app.use('/api/guilds', dashboardApiLimiter);

// Return a stable API response for oversized requests instead of leaking an
// Express parser stack trace to Railway logs and the browser.
app.use((error, req, res, next) => {
  if (error?.type === 'entity.too.large' || error?.status === 413) {
    return res.status(413).json({
      success: false,
      error: 'request_entity_too_large',
      message: `Request body must be ${REQUEST_BODY_LIMIT} or smaller.`,
    });
  }
  return next(error);
});

// Trust proxy for Railway/Cloudflare
app.set('trust proxy', 1);

// ── DB ───────────────────────────────────────────────────────────
const { initDB } = require("../bot/utils/dbManager");
const dbInit = initDB()
  .then(() => console.log('✅ Dashboard DB initialized'))
  .catch(err => {
    console.error("Dashboard DB Init Error:", err);
    return null;
  });

const requireDatabaseReady = (req, res, next) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ success: false, error: 'database_unavailable', message: 'MongoDB is not connected; this data-backed operation is temporarily unavailable.' });
  next();
};

app.use((req, res, next) => {
  // Database initialization runs once in the background. Do not block static pages,
  // auth checks, or server context while MongoDB is connecting or unavailable.
  void dbInit;
  next();
});

// Provider webhooks are verified from the exact raw body before changing subscription state.
app.post('/api/billing/webhook/:provider', rateLimit({ windowMs: 60 * 1000, max: 60 }), requireDatabaseReady, async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (provider !== 'paypal') return res.status(501).json({ success: false, error: 'billing_provider_not_implemented' });
  if (!providerConfigured(provider)) return res.status(503).json({ success: false, error: 'billing_provider_not_configured' });
  try {
    const verification = await verifyPayPalWebhook(req.rawBody, {
      'paypal-transmission-time': req.get('paypal-transmission-time'),
      'paypal-transmission-id': req.get('paypal-transmission-id'),
      'paypal-transmission-sig': req.get('paypal-transmission-sig'),
      'paypal-cert-url': req.get('paypal-cert-url'),
      'paypal-auth-algo': req.get('paypal-auth-algo'),
    });
    if (!verification.valid) return res.status(400).json({ success: false, error: verification.reason });
    const result = await processVerifiedEvent(provider, req.body);
    res.status(200).json({ received: true, ...result });
  } catch (error) {
    await BillingEvent.updateOne({ provider, eventId: req.body?.id }, { $set: { status: 'failed', error: String(error.message).slice(0, 500) } }).catch(() => null);
    console.error('[billing webhook] error:', error.message);
    res.status(400).json({ success: false, error: 'billing_event_rejected' });
  }
});

app.post('/api/inbound/support', rateLimit({ windowMs: 60 * 1000, max: 120 }), inboundUpload.any(), requireDatabaseReady, async (req, res) => {
  if (!tokenMatches(req)) return res.status(401).json({ success: false, error: 'invalid_inbound_token' });
  try {
    const result = await storeInbound(await parseInbound({ ...(req.body || {}), multipartFiles: req.files || [] }));
    res.status(202).json({ success: true, ...result, attachmentCount: result.attachmentCount || 0 });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'inbound_message_rejected' });
  }
});

// First-party Minecraft plugin telemetry. Signature verification uses the exact raw body.
app.get('/api/v1/plugin/capabilities', rateLimit({ windowMs: 60 * 1000, max: 120 }), requireDatabaseReady, async (req, res) => {
  try {
    const auth = await authenticatePluginRequest(req, req.rawBody || Buffer.from(''));
    if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });
    const entitlement = await getForGuild(auth.serverId);
    const body = JSON.stringify({ success: true, protocolVersion: auth.protocolVersion, serverId: auth.serverId, instanceId: auth.instanceId, plan: entitlement.plan, features: entitlement.features, limits: entitlement.limits, expiresAt: entitlement.currentPeriodEnd || null });
    const response = res.status(200).json(JSON.parse(body));
    void response;
  } catch (error) { console.error('[plugin capabilities] error:', error.message); res.status(500).json({ success: false, error: 'capabilities_failed' }); }
});

app.get('/api/v1/minecraft/welcome', rateLimit({ windowMs: 60 * 1000, max: 120 }), requireDatabaseReady, async (req, res) => {
  try {
    const auth = await authenticatePluginRequest(req, Buffer.from(''));
    if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });
    const [botConfig, serverInfo] = await Promise.all([BotConfig.findOne({ guildId: auth.serverId }).lean(), ServerInfo.findOne({ serverId: auth.serverId }).lean()]);
    const welcome = botConfig?.welcome || {};
    const message = welcome.minecraftMessage || '';
    res.json({ success: true, enabled: welcome.minecraftEnabled === true && Boolean(message), message, audience: welcome.minecraftAudience || 'every_join', delaySeconds: Number(welcome.minecraftDelaySeconds) || 0, soundEnabled: welcome.minecraftSoundEnabled === true, sound: welcome.minecraftSound || 'ORB_PICKUP', server: serverInfo?.serverName || botConfig?.nickname || auth.serverId });
  } catch (error) {
    console.error('[plugin welcome] error:', error.message);
    res.status(500).json({ success: false, error: 'minecraft_welcome_failed' });
  }
});

app.post('/api/v1/telemetry/events', rateLimit({ windowMs: 60 * 1000, max: 120 }), requireDatabaseReady, async (req, res) => {
  try {
    const auth = await authenticatePluginRequest(req, req.rawBody || Buffer.from(''));
    if (!auth.ok) {
      if (['invalid_signature', 'replayed_request', 'plugin_not_provisioned'].includes(auth.error)) await recordSecurityEvent({ guildId: req.get('x-promcbot-server') || 'unknown', instanceId: req.get('x-promcbot-instance') || null, event: auth.error, severity: auth.error === 'invalid_signature' ? 'high' : 'medium', evidence: { source: 'plugin_protocol', timestamp: req.get('x-promcbot-timestamp') || null }, action: 'review_or_revoke' }).catch(() => null);
      return res.status(auth.status).json({ success: false, error: auth.error });
    }
    const incoming = Array.isArray(req.body?.events) ? req.body.events.slice(0, MAX_EVENTS) : [];
    if (!incoming.length) return res.status(400).json({ success: false, error: 'events_required' });
    const documents = buildTelemetryDocuments(incoming, {
      serverId: auth.serverId,
      instanceId: auth.instanceId,
      nonce: req.get('x-promcbot-nonce'),
    });
    const writeResult = await TelemetryEvent.bulkWrite(buildTelemetryBulkOperations(documents), { ordered: false });
    const { accepted: acceptedCount, duplicates: duplicateCount } = summarizeTelemetryWrite(writeResult, documents.length);
    await processPlayerLinkEvents(documents);
    await processServerAchievementEvents(documents);
    const latestCount = latestOnlinePlayers(documents);
    const headerValue = name => String(req.get(name) || '').trim().slice(0, 120) || null;
    await PluginInstance.findOneAndUpdate({ serverId: auth.serverId, instanceId: auth.instanceId }, { $set: { protocolVersion: auth.protocolVersion, lastSeenAt: new Date(), status: 'online', ...(latestCount === null ? {} : { lastOnlinePlayers: latestCount }), ...(headerValue('x-promcbot-network') ? { networkId: headerValue('x-promcbot-network') } : {}), ...(headerValue('x-promcbot-minecraft-server') ? { minecraftServerId: headerValue('x-promcbot-minecraft-server') } : {}), ...(headerValue('x-promcbot-server-name') ? { serverName: headerValue('x-promcbot-server-name') } : {}) }, $setOnInsert: { firstSeenAt: new Date() } }, { upsert: true });
    res.status(202).json({ success: true, accepted: acceptedCount, duplicate: duplicateCount > 0, duplicates: duplicateCount, serverId: auth.serverId, instanceId: auth.instanceId });
  } catch (error) {
    if (error?.code === 11000) return res.status(202).json({ success: true, accepted: 0, duplicate: true, duplicates: 1 });
    if (error?.message === 'invalid_occurredAt') return res.status(400).json({ success: false, error: error.message });
    console.error('[plugin telemetry] error:', error.message);
    res.status(500).json({ success: false, error: 'telemetry_ingest_failed' });
  }
});

// ── Session ───────────────────────────────────────────────────────
const sessionMongoUrl = String(process.env.MONGO_URL || process.env.MONGO_URI || '').trim();
const sessionStore = sessionMongoUrl
  ? MongoStore.create({ mongoUrl: sessionMongoUrl, collectionName: 'sessions', ttl: 7 * 24 * 60 * 60 })
  : null;
if (!sessionStore) {
  console.warn('⚠️ MONGO_URL is not configured; dashboard sessions use non-persistent memory storage until MongoDB is configured.');
}
const sessionOptions = {
  secret: getSessionSecret(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax'
  }
};
if (sessionStore) sessionOptions.store = sessionStore;
app.use(session(sessionOptions));

app.use(passport.initialize());
app.use(passport.session());

// The dashboard uses the single Discord client created by bot/index.js.
// `global.__botClient` is assigned during bot startup; resolving it lazily
// prevents dashboard module load order from creating a second login session.
const getBotClient = () => global.__botClient || null;

function normalizeMinecraftUuid(value) {
  const normalized = String(value || '').trim().toLowerCase().replace(/-/g, '');
  return /^[0-9a-f]{32}$/.test(normalized)
    ? `${normalized.slice(0, 8)}-${normalized.slice(8, 12)}-${normalized.slice(12, 16)}-${normalized.slice(16, 20)}-${normalized.slice(20)}`
    : null;
}

function normalizePlayerUsername(value) {
  const username = String(value || '').trim();
  return /^[A-Za-z0-9_]{1,32}$/.test(username) ? username : null;
}

async function processPlayerLinkEvents(documents) {
  for (const document of documents || []) {
    if (document.type === 'player_join' && document.data?.onlineMode === true) {
      const uuid = normalizeMinecraftUuid(document.data?.uuid);
      const username = normalizePlayerUsername(document.data?.username);
      if (!uuid || !username) continue;
      const identity = await MinecraftIdentity.findOne({ uuid, accountType: 'online', active: true });
      if (!identity) continue;
      await createAuthenticatedServerLink(identity, document, uuid, username);
      continue;
    }
    if (document.type !== 'player_link') continue;
    const uuid = normalizeMinecraftUuid(document.data?.uuid);
    const username = normalizePlayerUsername(document.data?.username);
    const code = String(document.data?.linkCode || '').trim().toUpperCase();
    if (!uuid || !username || !/^[A-Z0-9]{6,12}$/.test(code)) continue;
    const codeHash = hashToken(code);
    const now = new Date();
    const codeExpiresAt = new Date(now.getTime() + 2 * 60 * 1000);
    const claim = await PlayerLinkClaim.findOneAndUpdate(
      { serverId: document.serverId, codeHash, status: 'pending', $or: [{ codeExpiresAt: { $gt: now } }, { codeExpiresAt: null, expiresAt: { $gt: now } }] },
      { $set: { status: 'processing', codeExpiresAt }, $inc: { processingAttempts: 1 } },
      { new: true },
    );
    if (!claim) {
      const otherServerClaim = await PlayerLinkClaim.findOne({ codeHash, status: 'pending', $or: [{ codeExpiresAt: { $gt: now } }, { codeExpiresAt: null, expiresAt: { $gt: now } }] }).select('_id serverId').lean();
      if (otherServerClaim && String(otherServerClaim.serverId) !== String(document.serverId)) {
        await PlayerLinkClaim.updateOne({ _id: otherServerClaim._id, status: 'pending' }, { $set: { status: 'rejected', rejectionReason: 'wrong_server' } });
      }
      continue;
    }
    // Username observations are display hints only. A fresh, server-scoped
    // one-time code event is the proof, and must support renamed or distinct
    // offline-mode identities on different Minecraft servers.
    const existing = await PlayerIdentity.findOne({ serverId: document.serverId, uuid });
    if (existing && String(existing.discordUserId) !== String(claim.discordUserId)) {
      await PlayerLinkClaim.updateOne({ _id: claim._id }, { $set: { status: 'rejected', rejectionReason: 'identity_conflict' } });
      continue;
    }
    let account = await PlayerAccount.findOne({ discordUserId: String(claim.discordUserId) });
    if (account?.linkingDisabled) {
      await PlayerLinkClaim.updateOne({ _id: claim._id, status: 'processing' }, { $set: { status: 'cancelled' } });
      continue;
    }
    if (!account) {
      account = await PlayerAccount.findOneAndUpdate(
        { discordUserId: String(claim.discordUserId) },
        { $setOnInsert: { discordUserId: String(claim.discordUserId) } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
    }
    const accountType = document.data?.onlineMode === true ? 'online' : document.data?.onlineMode === false ? 'offline' : 'unknown';
    if (accountType === 'online') {
      const owner = await MinecraftIdentity.findOne({ uuid, accountType: 'online', accountId: { $ne: account._id }, active: true }).select('_id').lean();
      if (owner) {
        await PlayerLinkClaim.updateOne({ _id: claim._id }, { $set: { status: 'rejected', rejectionReason: 'identity_conflict' } });
        continue;
      }
    }
    const linkingStillAllowed = await PlayerAccount.exists({ _id: account._id, linkingDisabled: { $ne: true } });
    const claimStillProcessing = await PlayerLinkClaim.exists({ _id: claim._id, status: 'processing' });
    if (!linkingStillAllowed || !claimStillProcessing) {
      await PlayerLinkClaim.updateOne({ _id: claim._id, status: 'processing' }, { $set: { status: 'cancelled' } });
      continue;
    }
    const identityUpdate = { $set: { username, lastSeenAt: document.occurredAt || new Date(), active: true }, $setOnInsert: { accountId: account._id, uuid, verificationLevel: 'plugin_proof', verifiedAt: document.occurredAt || new Date() } };
    if (accountType === 'online') identityUpdate.$set.accountType = 'online';
    else identityUpdate.$setOnInsert.accountType = accountType;
    const minecraftIdentity = await MinecraftIdentity.findOneAndUpdate(
      { accountId: account._id, uuid },
      identityUpdate,
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    await PlayerServerLink.findOneAndUpdate(
      { accountId: account._id, identityId: minecraftIdentity._id, serverId: document.serverId },
      { $set: { instanceId: document.instanceId, lastSeenAt: document.occurredAt || new Date() }, $setOnInsert: { accountId: account._id, identityId: minecraftIdentity._id, serverId: document.serverId, firstSeenAt: document.occurredAt || new Date(), linkSource: 'plugin_claim' } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    const accountWasUnlinked = !await PlayerAccount.exists({ _id: account._id, linkingDisabled: { $ne: true } });
    const claimWasCancelled = !await PlayerLinkClaim.exists({ _id: claim._id, status: 'processing' });
    if (accountWasUnlinked || claimWasCancelled) {
      await PlayerServerLink.deleteOne({ accountId: account._id, identityId: minecraftIdentity._id, serverId: document.serverId });
      await PlayerIdentity.deleteOne({ serverId: document.serverId, uuid, discordUserId: String(claim.discordUserId) });
      if (accountWasUnlinked) await MinecraftIdentity.deleteOne({ _id: minecraftIdentity._id, accountId: account._id });
      await PlayerLinkClaim.updateOne({ _id: claim._id, status: 'processing' }, { $set: { status: 'cancelled' } });
      continue;
    }
    await PlayerAccount.updateOne({ _id: account._id }, { $pull: { excludedServerIds: String(document.serverId) } });
    await PlayerAccount.updateOne({ _id: account._id, primaryIdentityId: null }, { $set: { primaryIdentityId: minecraftIdentity._id } });
    await PlayerCardSettings.updateOne({ accountId: account._id }, { $setOnInsert: { accountId: account._id } }, { upsert: true });
    await PlayerIdentity.findOneAndUpdate(
      { serverId: document.serverId, uuid },
      { $set: { discordUserId: claim.discordUserId, username, lastSeenAt: document.occurredAt || new Date() }, $setOnInsert: { linkedAt: document.occurredAt || new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    await PlayerLinkClaim.updateOne({ _id: claim._id, status: 'processing' }, { $set: { status: 'consumed', consumedAt: new Date() } });
    if (accountType === 'online') {
      const activeInstances = await PluginInstance.find({ revokedAt: null }).select('serverId').lean();
      const serverIds = [...new Set(activeInstances.map(instance => String(instance.serverId)))];
      const priorJoins = serverIds.length ? await TelemetryEvent.find({ type: 'player_join', serverId: { $in: serverIds }, 'data.uuid': uuid, 'data.onlineMode': true }).sort({ occurredAt: -1 }).limit(500).lean() : [];
      for (const priorJoin of priorJoins) await createAuthenticatedServerLink(minecraftIdentity, priorJoin, uuid, normalizePlayerUsername(priorJoin.data?.username) || username);
    }
  }
}

async function createAuthenticatedServerLink(identity, document, uuid, username) {
  if (!identity?.accountId || !document?.serverId || !document?.instanceId || !uuid || !username) return false;
  const account = await PlayerAccount.findOne({ _id: identity.accountId, linkingDisabled: { $ne: true }, excludedServerIds: { $ne: String(document.serverId) } }).select('discordUserId').lean();
  if (!account?.discordUserId) return false;
  const existingServerIdentity = await PlayerIdentity.findOne({ serverId: document.serverId, uuid }).select('discordUserId').lean();
  if (existingServerIdentity && String(existingServerIdentity.discordUserId) !== String(account.discordUserId)) return false;
  const occurredAt = document.occurredAt || new Date();
  await MinecraftIdentity.updateOne({ _id: identity._id }, { $set: { username, lastSeenAt: occurredAt } });
  await PlayerServerLink.findOneAndUpdate(
    { accountId: identity.accountId, identityId: identity._id, serverId: document.serverId },
    { $set: { instanceId: document.instanceId, lastSeenAt: occurredAt }, $setOnInsert: { accountId: identity.accountId, identityId: identity._id, serverId: document.serverId, firstSeenAt: occurredAt, linkSource: 'online_uuid_match' } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  await PlayerIdentity.findOneAndUpdate(
    { serverId: document.serverId, uuid },
    { $set: { discordUserId: String(account.discordUserId), username, lastSeenAt: occurredAt }, $setOnInsert: { linkedAt: occurredAt } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const stillAllowed = await PlayerAccount.exists({ _id: identity.accountId, linkingDisabled: { $ne: true }, excludedServerIds: { $ne: String(document.serverId) } });
  if (!stillAllowed) {
    await PlayerServerLink.deleteOne({ accountId: identity.accountId, identityId: identity._id, serverId: document.serverId });
    await PlayerIdentity.deleteOne({ serverId: document.serverId, uuid, discordUserId: String(account.discordUserId) });
    const disabled = await PlayerAccount.exists({ _id: identity.accountId, linkingDisabled: true });
    if (disabled) await MinecraftIdentity.deleteOne({ _id: identity._id, accountId: identity.accountId });
    return false;
  }
  return true;
}

function getLongestConsecutiveDays(values) {
  const dates = [...new Set((values || []).map(value => String(value)))].sort();
  let longest = 0;
  let current = 0;
  let previous = null;
  for (const value of dates) {
    const timestamp = Date.parse(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(timestamp)) continue;
    current = previous !== null && timestamp - previous === 24 * 60 * 60 * 1000 ? current + 1 : 1;
    previous = timestamp;
    longest = Math.max(longest, current);
  }
  return longest;
}

async function processServerAchievementEvents(documents) {
  const playersByServer = new Map();
  for (const document of documents || []) {
    if (!['player_join', 'player_leave'].includes(document.type)) continue;
    const uuid = normalizeMinecraftUuid(document.data?.uuid);
    const username = normalizePlayerUsername(document.data?.username);
    if (!uuid || !username) continue;
    const serverId = String(document.serverId);
    if (!playersByServer.has(serverId)) playersByServer.set(serverId, new Map());
    playersByServer.get(serverId).set(uuid, { serverId, uuid, username, occurredAt: document.occurredAt || new Date() });
  }

  for (const [serverId, players] of playersByServer) {
    const config = await ServerAchievementConfig.findOne({ serverId }).lean();
    if (!config?.achievements?.length) continue;
    const summaries = await TelemetryEvent.aggregate([
      { $match: { serverId, 'data.uuid': { $in: [...players.keys()] }, type: { $in: ['player_join', 'player_leave'] } } },
      { $group: {
        _id: '$data.uuid',
        joins: { $sum: { $cond: [{ $eq: ['$type', 'player_join'] }, 1, 0] } },
        sessionSeconds: { $sum: { $cond: [{ $eq: ['$type', 'player_leave'] }, { $convert: { input: '$data.sessionSeconds', to: 'double', onError: 0, onNull: 0 } }, 0] } },
        longestSessionSeconds: { $max: { $cond: [{ $eq: ['$type', 'player_leave'] }, { $convert: { input: '$data.sessionSeconds', to: 'double', onError: 0, onNull: 0 } }, 0] } },
        activeDates: { $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt', timezone: 'UTC' } } },
        weekendJoins: { $sum: { $cond: [{ $and: [{ $eq: ['$type', 'player_join'] }, { $in: [{ $dayOfWeek: '$occurredAt' }, [1, 7]] }] }, 1, 0] } },
      } },
      { $project: { joins: 1, sessionSeconds: 1, longestSessionSeconds: 1, weekendJoins: 1, activeDates: 1, activeDays: { $size: '$activeDates' } } },
    ]);
    const summaryByUuid = new Map(summaries.map(summary => [String(summary._id).toLowerCase(), summary]));
    for (const player of players.values()) {
      const summary = summaryByUuid.get(player.uuid);
      if (!summary) continue;
      const stats = {
        joins: Number(summary.joins) || 0,
        sessionSeconds: Number(summary.sessionSeconds) || 0,
        longestSessionSeconds: Number(summary.longestSessionSeconds) || 0,
        activeDays: Number(summary.activeDays) || 0,
        weekendJoins: Number(summary.weekendJoins) || 0,
        consecutiveDays: getLongestConsecutiveDays(summary.activeDates || []),
      };
      for (const achievement of config.achievements) {
        if (getServerAchievementProgress(achievement.trigger, stats) < achievement.goal) continue;
        try {
          await ServerAchievementAward.updateOne(
            { serverId: player.serverId, uuid: player.uuid, achievementId: achievement.id },
            { $setOnInsert: { serverId: player.serverId, uuid: player.uuid, username: player.username, achievementId: achievement.id, awardedAt: player.occurredAt } },
            { upsert: true },
          );
        } catch (error) {
          if (error?.code !== 11000) throw error;
        }
      }
    }
  }
}

function getOAuthLoginWebhookUrl() {
  const directUrl = String(process.env.DISCORD_OAUTH_LOGIN_WEBHOOK_URL || process.env.WEBHOOK_URL || '').trim();
  if (directUrl) return directUrl;
  const webhookId = String(process.env.WEBHOOK_ID || '').trim();
  const webhookToken = String(process.env.WEBHOOK_TOKEN || '').trim();
  return webhookId && webhookToken ? `https://discord.com/api/webhooks/${encodeURIComponent(webhookId)}/${encodeURIComponent(webhookToken)}` : '';
}

async function notifyDiscordOAuthLogin(profile) {
  const webhookUrl = getOAuthLoginWebhookUrl();
  if (!webhookUrl || !/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(webhookUrl)) return;
  const now = Date.now();
  const displayName = String(profile?.global_name || profile?.globalName || profile?.username || 'Unknown user').slice(0, 100);
  const username = String(profile?.username || 'unknown').slice(0, 100);
  const userId = String(profile?.id || 'unknown').slice(0, 32);
  const avatarUrl = profile?.avatar && /^\d+$/.test(userId)
    ? `https://cdn.discordapp.com/avatars/${userId}/${encodeURIComponent(String(profile.avatar))}.png?size=256`
    : null;
  const embed = {
    color: 0x4070f4,
    title: '🔹 تسجيل دخول جديد',
    fields: [
      { name: '👤 الاسم', value: `${displayName} (${username})`.slice(0, 1024), inline: true },
      { name: '🆔 المعرف', value: userId, inline: true },
      { name: '⏳ التاريخ', value: new Date(now).toLocaleString('en-US', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }), inline: true }
    ],
    footer: { text: 'ProMcBot Dashboard' },
    timestamp: new Date(now).toISOString()
  };
  if (avatarUrl) embed.thumbnail = { url: avatarUrl };
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'ProMcBot-OAuth-Logger/1.0' },
      body: JSON.stringify({ username: 'ProMcBot Dashboard', embeds: [embed], allowed_mentions: { parse: [] } }, null, 0),
      signal: AbortSignal.timeout(8000)
    });
  } catch (_) {
    // Login must never fail because monitoring delivery is unavailable.
  }
}

// ── Passport / Discord OAuth ────────────────────────────────────────
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';
const discordOAuthConfigured = Boolean(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET);
if (!discordOAuthConfigured) console.warn('⚠️ Discord OAuth credentials are not configured; dashboard login is unavailable.');
const CALLBACK_URL = process.env.CALLBACK_URL || "https://promcbot.dev/auth/discord/callback";

if (discordOAuthConfigured) {
  passport.use(new DiscordStrategy({
      clientID: DISCORD_CLIENT_ID,
      clientSecret: DISCORD_CLIENT_SECRET,
      callbackURL: CALLBACK_URL,
      scope: ["identify", "guilds", "email"],
      state: true,
    },
    async (accessToken, refreshToken, profile, done) => {
      const safeProfile = sanitizeDiscordProfile(profile);
      void notifyDiscordOAuthLogin(profile);
      return done(null, safeProfile);
    }
  ));
}

passport.serializeUser((user, done) => done(null, sanitizeDiscordProfile(user)));
passport.deserializeUser((user, done) => done(null, sanitizeDiscordProfile(user)));

// ── Auth Guard ──────────────────────────────────────────────────────
function isAuthenticated(req, res, next) {
  if (req.isAuthenticated()) return next();
  if (req.path.startsWith('/api/') || req.xhr || req.headers.accept?.includes('application/json')) {
    return res.status(401).json({ authenticated: false, error: 'authentication_required' });
  }
  res.redirect('/loading-auth');
}

const DEFAULT_PROFILE_OWNER_ID = '804999528129363998';
// This historical ID is used only for public profile seeding. Admin access is
// granted exclusively by explicit environment configuration or AdminMember.
const configuredOwnerIds = new Set([String(process.env.OWNER_ID || '').trim(), ...String(process.env.ADMIN_OWNER_IDS || '').split(',').map(value => value.trim()), ...String(process.env.ADMIN_DISCORD_IDS || '').split(',').map(value => value.trim())].filter(Boolean));
const ADMIN_ROLE_RANK = { editor: 1, admin: 2, owner: 3 };
async function getAdminRole(req) {
  const id = String(req.user?.id || '');
  if (!id) return null;
  if (configuredOwnerIds.has(id)) return 'owner';
  if (mongoose.connection.readyState !== 1) return null;
  const member = await AdminMember.findOne({ discordId: id }).lean();
  return member?.role || null;
}
async function isAdminUser(req) { return Boolean(await getAdminRole(req)); }
async function requireAdmin(req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (await isAdminUser(req)) return next();
  if (req.path.startsWith('/api/')) return res.status(404).json({ success: false, error: 'not_found' });
  return res.status(404).send('Not found');
}
async function requireAdminRole(req, res, next) {
  const role = await getAdminRole(req);
  if (!role) return res.status(404).json({ success: false, error: 'not_found' });
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  req.adminRole = role;
  next();
}
function normalizeChangelogPayload(body, createdBy) {
  const categories = Array.isArray(body?.categories) ? body.categories : String(body?.categories || '').split(',');
  const sections = Array.isArray(body?.sections) ? body.sections : [];
  const imageType = ['banner', 'thumbnail'].includes(String(body?.imageType || '').toLowerCase()) ? String(body.imageType).toLowerCase() : null;
  const rawImageUrl = String(body?.imageUrl || '').trim().slice(0, 1000);
  let imageUrl = null;
  try { const parsed = new URL(rawImageUrl); if (imageType && ['http:', 'https:'].includes(parsed.protocol)) imageUrl = parsed.toString(); } catch (_) {}
  return {
    version: String(body?.version || '').trim().slice(0, 32), date: String(body?.date || '').trim().slice(0, 80),
    title: String(body?.title || '').trim().slice(0, 140), description: String(body?.description || '').trim().slice(0, 500),
    imageType, imageUrl,
    categories: [...new Set(categories.map(value => String(value).trim().toUpperCase()).filter(value => ['NEW', 'IMPROVED', 'FIXED', 'SECURITY'].includes(value)))].slice(0, 4),
    sections: sections.map(section => ({ title: String(section?.title || '').trim().slice(0, 80), items: (Array.isArray(section?.items) ? section.items : []).map(item => String(item).trim().slice(0, 240)).filter(Boolean).slice(0, 12) })).filter(section => section.title && section.items.length).slice(0, 6),
    createdBy,
  };
}
async function seedChangelogIfEmpty() {
  if (mongoose.connection.readyState !== 1) return;
  for (const entry of DEFAULT_CHANGELOG_ENTRIES) {
    // Key by title+date: several shipped entries share the 'Unreleased'
    // version label, so version alone would collapse them into one row.
    const filter = { title: entry.title, date: entry.date };
    const existing = await ChangelogEntry.findOne(filter).select('_id').lean();
    if (existing) {
      const update = {};
      if (entry.imageUrl && !existing.imageUrl) update.imageUrl = entry.imageUrl;
      if (entry.imageType && !existing.imageType) update.imageType = entry.imageType;
      if (Object.keys(update).length) await ChangelogEntry.updateOne({ _id: existing._id }, { $set: update });
    } else {
      await ChangelogEntry.updateOne(filter, { $setOnInsert: { ...entry, createdBy: 'system' } }, { upsert: true });
    }
  }
}

function mergeChangelogEntries(dbEntries) {
  const byKey = new Map();
  const keyOf = entry => `${String(entry.title || '').trim().toLowerCase()}|${String(entry.date || '').trim().toLowerCase()}`;
  for (const entry of dbEntries) byKey.set(keyOf(entry), entry);
  for (const entry of DEFAULT_CHANGELOG_ENTRIES) {
    const key = keyOf(entry);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, entry);
    } else {
      // Backfill artwork onto older DB rows so shipped thumbnails appear
      // without waiting for a re-seed.
      if (entry.imageUrl && !existing.imageUrl) existing.imageUrl = entry.imageUrl;
      if (entry.imageType && !existing.imageType) existing.imageType = entry.imageType;
    }
  }
  return [...byKey.values()].sort((a, b) => {
    const timeOf = entry => { const t = Date.parse(entry.date); return Number.isNaN(t) ? 0 : t; };
    return timeOf(b) - timeOf(a);
  });
}

async function ensureDefaultProfileFollow(followerId) {
  if (!followerId || followerId === DEFAULT_PROFILE_OWNER_ID || mongoose.connection.readyState !== 1) return;
  try {
    await ProfileFollow.updateOne({ followerId, profileUserId: DEFAULT_PROFILE_OWNER_ID }, { $setOnInsert: { followerId, profileUserId: DEFAULT_PROFILE_OWNER_ID, createdAt: new Date() } }, { upsert: true });
  } catch (error) {
    if (error?.code !== 11000) console.warn('[profile follow] automatic follow skipped:', error.message);
  }
}

async function resolveCollaboratorAccess(req) {
  const reference = String(req.params.guildId || '').trim();
  const userId = String(req.user?.id || '').trim();
  if (!reference || !userId || mongoose.connection.readyState !== 1) return null;
  const assignment = await NetworkRole.findOne({ guildId: reference, userId, role: { $in: ['editor', 'viewer'] } }).lean();
  if (!assignment) return null;
  const membership = await resolveBotMembership(getBotClient(), reference);
  if (!membership?.installed) return null;
  const botGuild = membership.guild || getBotClient()?.guilds?.cache?.get(reference);
  return {
    id: reference,
    name: botGuild?.name || reference,
    owner: false,
    permissions: '0',
    collaboratorRole: assignment.role,
    permissionSource: 'collaborator',
    isCollaborator: true,
  };
}
async function requireGuildAccess(req, res, next) {
  const workspaceGuild = resolveWorkspaceGuildReference(req.user, req.params.guildId);
  if (workspaceGuild) return requireGuildManager(req, res, next);
  try {
    const collaboratorGuild = await resolveCollaboratorAccess(req);
    if (!collaboratorGuild) return res.status(403).json({ success: false, error: 'guild_access_required', message: 'You need an owner-granted Viewer or Editor assignment for this server.' });
    req.managedGuild = collaboratorGuild;
    req.collaboratorRole = collaboratorGuild.collaboratorRole;
    req.botMembership = await resolveBotMembership(getBotClient(), collaboratorGuild.id);
    req.botInviteUrl = buildBotInviteUrl(DISCORD_CLIENT_ID);
    req.params.guildId = collaboratorGuild.id;
    next();
  } catch (_) {
    return res.status(403).json({ success: false, error: 'guild_access_required' });
  }
}
async function requireGuildEditor(req, res, next) {
  const workspaceGuild = resolveWorkspaceGuildReference(req.user, req.params.guildId);
  if (workspaceGuild) return requireGuildManager(req, res, next);
  try {
    const collaboratorGuild = await resolveCollaboratorAccess(req);
    if (!collaboratorGuild || collaboratorGuild.collaboratorRole !== 'editor') return res.status(403).json({ success: false, error: 'editor_access_required', message: 'Editor access is required for this action.' });
    req.managedGuild = collaboratorGuild;
    req.collaboratorRole = 'editor';
    req.botMembership = await resolveBotMembership(getBotClient(), collaboratorGuild.id);
    req.botInviteUrl = buildBotInviteUrl(DISCORD_CLIENT_ID);
    req.params.guildId = collaboratorGuild.id;
    next();
  } catch (_) {
    return res.status(403).json({ success: false, error: 'editor_access_required' });
  }
}
async function requireGuildManager(req, res, next) {
  const reference = req.params.guildId;
  const guild = resolveWorkspaceGuildReference(req.user, reference);
  if (!guild) {
    if (req.path.startsWith('/api/') || req.xhr || req.headers.accept?.includes('application/json')) return res.status(403).json({ success: false, error: 'guild_access_required' });
    return res.redirect(302, '/myservers?guild_access_required=1');
  }
  const membership = await resolveBotMembership(getBotClient(), guild.id);
  const inviteUrl = buildBotInviteUrl(DISCORD_CLIENT_ID);
  req.managedGuild = guild;
  req.botMembership = membership;
  req.botInviteUrl = inviteUrl;
  req.params.guildId = guild.id;
  const decision = botAccessDecision(membership);
  if (!decision.allow) {
    const error = decision.error;
    const message = membership.state === 'absent' ? 'Invite ProMcBot to this Discord server before opening its workspace.' : 'Discord bot membership is still loading; retry shortly.';
    if (req.path.startsWith('/api/') || req.xhr || req.headers.accept?.includes('application/json')) return res.status(decision.status).json({ success: false, error, message, inviteUrl });
    return res.redirect(302, `/myservers?${error}=1&guildId=${encodeURIComponent(guild.id)}`);
  }
  next();
}

// ── Static Files ─────────────────────────────────────────────────────
const dashDir = path.join(__dirname, 'dashboard');
const SEO_BASE_URL = 'https://promcbot.dev';
const SEO_NEWLINE = String.fromCharCode(10);
const escapeXml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' }[character]));

async function getPublicSitemapUrls() {
  const urls = [
    { loc: `${SEO_BASE_URL}/`, priority: '1.0' },
    { loc: `${SEO_BASE_URL}/changelog`, priority: '0.8' },
    { loc: `${SEO_BASE_URL}/privacy-policy`, priority: '0.5' },
    { loc: `${SEO_BASE_URL}/terms-of-service`, priority: '0.5' },
    { loc: `${SEO_BASE_URL}/stats`, priority: '0.7' },
  ];
  if (mongoose.connection.readyState !== 1) return urls;
  const configuredProfiles = await UserProfile.find({ username: { $type: 'string', $ne: '' } }).select('username updatedAt').sort({ updatedAt: -1 }).limit(10000).lean();
  const profiles = await mapWithConcurrency(configuredProfiles, async profile => {
    try {
      const data = await resolvePublicProfile(profile.username);
      const username = data?.profile?.username;
      if (!username) return null;
      return { loc: `${SEO_BASE_URL}/u/${encodeURIComponent(username)}`, lastmod: profile.updatedAt ? new Date(profile.updatedAt).toISOString() : null, priority: '0.6' };
    } catch (_) {
      return null;
    }
  }, 8);
  return urls.concat(profiles.filter(Boolean));
}

// Direct static URLs must not bypass the protected Admin page routes below.
app.use(['/dashboard/pages/admin-changelog.html', '/dashboard/pages/admin-partners.html'], async (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (await isAdminUser(req)) return next();
  return res.status(404).send('Not found');
});
app.use('/dashboard', express.static(dashDir, { setHeaders: res => res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0') }));
app.use('/public', express.static(path.join(__dirname, '..', 'bot', 'public')));

app.get('/api/trustpilot/stats', rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false }), (req, res) => {
  res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=900');
  res.json(getTrustpilotStats());
});

const publicStatsLimiter = rateLimit({ windowMs: 60 * 1000, max: 90, standardHeaders: true, legacyHeaders: false });
const reviewMutationLimiter = rateLimit({ windowMs: 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'review_rate_limited' } });
function normalizeReviewPayload(body = {}) {
  const title = String(body.title || '').trim().slice(0, 120);
  const reviewBody = String(body.body || '').trim().slice(0, 1200);
  const rating = Number(body.rating);
  return { title, body: reviewBody, rating: Number.isInteger(rating) ? rating : NaN, consentToPublish: body.consentToPublish === true };
}
function publicReview(review) {
  return { id: String(review._id), displayName: review.displayName, title: review.title, body: review.body, rating: review.rating, source: review.source, sourceUrl: review.sourceUrl || null, verified: Boolean(review.verified), createdAt: review.createdAt, approvedAt: review.approvedAt };
}

app.get('/api/reviews', publicStatsLimiter, async (req, res) => {
  if (mongoose.connection.readyState !== 1) return res.json({ success: true, reviews: [], total: 0, averageRating: null, source: 'promcbot', dataStatus: 'unavailable' });
  const limit = Math.min(12, Math.max(1, Number.parseInt(req.query.limit, 10) || 6));
  const reviews = await Review.find({ status: 'approved' }).sort({ approvedAt: -1, createdAt: -1 }).limit(limit).lean();
  const stats = await Review.aggregate([{ $match: { status: 'approved' } }, { $group: { _id: null, total: { $sum: 1 }, averageRating: { $avg: '$rating' } } }]);
  const summary = stats[0] || { total: 0, averageRating: null };
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  res.json({ success: true, reviews: reviews.map(publicReview), total: summary.total, averageRating: summary.averageRating === null ? null : Math.round(summary.averageRating * 10) / 10, source: 'promcbot', dataStatus: 'measured' });
});

app.post('/api/reviews', isAuthenticated, requireDatabaseReady, reviewMutationLimiter, async (req, res) => {
  const payload = normalizeReviewPayload(req.body);
  if (!payload.consentToPublish) return res.status(400).json({ success: false, error: 'review_consent_required' });
  if (!Number.isInteger(payload.rating) || payload.rating < 1 || payload.rating > 5) return res.status(400).json({ success: false, error: 'review_rating_invalid' });
  if (payload.body.length < 12) return res.status(400).json({ success: false, error: 'review_body_too_short' });
  const existing = await Review.findOne({ authorId: req.user.id, status: 'pending' }).lean();
  if (existing) return res.status(409).json({ success: false, error: 'review_already_pending' });
  const review = await Review.create({ authorId: req.user.id, displayName: String(req.user.global_name || req.user.username || 'ProMcBot user').trim().slice(0, 80), ...payload });
  res.status(201).json({ success: true, status: review.status, message: 'Review received and awaiting moderation.' });
});

app.get('/api/admin/reviews', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
  const reviews = await Review.find({ status }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, status, reviews: reviews.map(publicReview) });
});

app.patch('/api/admin/reviews/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const status = String(req.body?.status || '');
  if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ success: false, error: 'review_status_invalid' });
  const review = await Review.findById(req.params.id);
  if (!review) return res.status(404).json({ success: false, error: 'review_not_found' });
  review.status = status;
  review.moderationNote = String(req.body?.moderationNote || '').trim().slice(0, 500);
  review.approvedAt = status === 'approved' ? (review.approvedAt || new Date()) : null;
  review.updatedAt = new Date();
  await review.save();
  await recordAudit({ actorId: req.user.id, guildId: 'public', action: `review_${status}`, feature: 'reviews', result: 'success', source: 'dashboard', target: String(review._id), metadata: { authorId: review.authorId, source: review.source } }).catch(error => console.error('[review audit] failed:', error.message));
  res.json({ success: true, review: publicReview(review) });
});

// ── Routes ───────────────────────────────────────────────────────────
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0').send([
    'User-agent: *',
    'Allow: /',
    'Disallow: /dashboard/dashboard.html',
    'Disallow: /dashboard/home.html',
    'Disallow: /dashboard/pages/',
    'Disallow: /dashboard/Loading/',
    'Disallow: /myservers',
    'Disallow: /actions',
    'Disallow: /smart-actions',
    'Disallow: /admin',
    'Disallow: /api',
    'Disallow: /auth',
    'Disallow: /loading-auth',
    `Sitemap: ${SEO_BASE_URL}/sitemap.xml`,
    '',
  ].join(SEO_NEWLINE));
});

app.get('/sitemap.xml', async (req, res) => {
  try {
    const urls = await getPublicSitemapUrls();
    const body = urls.map(({ loc, lastmod, priority }) => `  <url><loc>${escapeXml(loc)}</loc>${lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : ''}<changefreq>weekly</changefreq><priority>${priority}</priority></url>`).join(SEO_NEWLINE);
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      body,
      '</urlset>',
      '',
    ].join(SEO_NEWLINE);
    res.type('application/xml').set('Cache-Control', 'public, max-age=300, stale-while-revalidate=900').send(xml);
  } catch (error) {
    console.error('[seo] sitemap generation failed:', error.message);
    res.status(503).type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  }
});

app.get('/', (req, res) => res.sendFile(path.join(dashDir, 'home.html')));
app.get('/api/demo/playercard', rateLimit({ windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
  try {
    if (!playerCardRendererAvailable) return res.status(503).json({ success: false, error: 'player_card_renderer_unavailable' });
    const { name, profileContext } = createDemoPlayerProfile({ excludeName: req.query.exclude });
    const image = await generatePlayerCard(name, 'minecraft', null, profileContext);
    if (!image) return res.status(503).json({ success: false, error: 'demo_playercard_unavailable' });
    return res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'no-store',
      'X-Player-Name': name,
      'X-Demo-Data': 'fictional',
    }).send(image);
  } catch (error) {
    console.error('[demo] player card generation failed:', error.message);
    return res.status(503).json({ success: false, error: 'demo_playercard_unavailable' });
  }
});
app.get('/demo', (req, res) => res.sendFile(path.join(dashDir, 'pages', 'demo.html')));
const docsPages = {
  '/docs': 'index.html',
  '/docs/getting-started': 'getting-started.html',
  '/docs/bot-commands': 'bot-commands.html',
  '/docs/intelligence': 'intelligence.html',
  '/docs/dashboard': 'dashboard.html',
  '/docs/minecraft-plugin': 'minecraft-plugin.html',
  '/docs/security': 'security.html',
  '/docs/compatibility': 'compatibility.html',
  '/docs/faq': 'faq.html',
};
Object.entries(docsPages).forEach(([route, file]) => {
  app.get(route, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'docs', file)));
});
app.get('/changelog', (req, res) => res.sendFile(path.join(dashDir, 'pages', 'changelog.html')));
const legalPages = {
  '/privacy-policy': 'PrivacyPolicy.html',
  '/terms-of-service': 'TermsOfService.html',
  '/changelog': 'changelog.html',
};
Object.entries(legalPages).forEach(([route, file]) => {
  app.get(route, (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.sendFile(path.join(dashDir, 'pages', file));
  });
});
app.get('/admin/changelog', isAuthenticated, requireAdmin, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'admin-changelog.html')));
app.get('/admin/test-lab', isAuthenticated, requireAdmin, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'admin-test-lab.html')));
app.get('/admin/assistant', isAuthenticated, requireAdmin, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'admin-assistant.html')));
app.get('/admin/email', isAuthenticated, requireAdmin, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'admin-email.html')));
app.get('/admin/inbox', isAuthenticated, requireAdmin, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'admin-inbox.html')));
app.get('/partners', (req, res) => res.sendFile(path.join(dashDir, 'pages', 'partners.html')));
app.get('/contact', (req, res) => res.sendFile(path.join(dashDir, 'pages', 'contact.html')));
app.get('/plugin', (req, res) => res.sendFile(path.join(dashDir, 'pages', 'plugin.html')));
const pluginDownloadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });
app.get('/api/plugin/downloads', rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ success: false, error: 'download_stats_unavailable' });
  try {
    const counter = await PluginDownloadCounter.findById('promcbot-1.6.0').lean();
    res.set('Cache-Control', 'no-store').json({
      success: true,
      version: '1.6.0',
      downloads: Math.max(0, Number(counter?.downloads) || 0),
      lastDownloadedAt: counter?.lastDownloadedAt || null,
    });
  } catch (error) {
    console.error('[plugin downloads] stats lookup failed:', error.message);
    res.status(503).json({ success: false, error: 'download_stats_unavailable' });
  }
});
app.get('/downloads/promcbot-1.6.0.jar', pluginDownloadLimiter, (req, res) => {
  const artifactPath = path.join(__dirname, '..', 'deliverables', 'ProMcBot-1.6.0.jar');
  res.download(artifactPath, 'ProMcBot-1.6.0.jar', error => {
    if (error) {
      console.error('[plugin downloads] JAR transfer failed:', error.message);
      if (!res.headersSent) res.status(error.statusCode || 500).json({ success: false, error: 'plugin_download_failed' });
      return;
    }
    if (isCompletedGetDownload(req, res)) {
      recordCompletedDownload(PluginDownloadCounter).catch(counterError => {
        console.error('[plugin downloads] completed download could not be counted:', counterError.message);
      });
    }
  });
});
app.get('/partners/apply', isAuthenticated, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'partner-apply.html')));
app.get('/api/partners/me', isAuthenticated, async (req, res) => {
  const [application, partner] = mongoose.connection.readyState === 1 ? await Promise.all([
    PartnerApplication.findOne({ applicantUserId: req.user.id }).sort({ submittedAt: -1 }).lean(),
    Partner.findOne({ userId: req.user.id }).lean(),
  ]) : [null, null];
  res.json({ success: true, user: { id: req.user.id, username: req.user.username, global_name: req.user.global_name }, application, partner });
});
app.post('/api/partners/applications', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const information = normalizeApplicationInput(req.body, req.user);
  const validationError = validateApplication(information, req.user.id);
  if (validationError) return res.status(400).json({ success: false, error: validationError });
  const existing = await PartnerApplication.findOne({ applicantUserId: req.user.id, status: { $in: ['PENDING', 'UNDER_REVIEW', 'APPROVED'] } }).lean();
  if (existing) return res.status(409).json({ success: false, error: 'active_application_exists', message: 'You already have an active partner application. Please wait while our team reviews it.' });
  const application = await PartnerApplication.create({ applicantUserId: req.user.id, information });
  await recordAudit({ actorId: req.user.id, guildId: req.user.id, action: 'partner_application_submitted', feature: 'partner', result: 'success', source: 'dashboard', target: String(application._id) }).catch(() => null);
  void notifyPartnerDiscord('submitted', { application });
  res.status(201).json({ success: true, applicationId: application._id });
});
app.get('/api/partners/discount-quote', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const product = String(req.query.product || '').trim().toLowerCase();
  const amount = Number(req.query.amount);
  if (product !== PARTNER_PRODUCT || !Number.isFinite(amount) || amount < 0) return res.status(400).json({ success: false, error: 'invalid_discount_request' });
  const discount = await getActivePartnerDiscount(req.user.id, product);
  const percentage = discount ? PARTNER_DISCOUNT_PERCENTAGE : 0;
  res.json({ success: true, product, percentage, originalAmount: amount, discountAmount: Math.round(amount * percentage) / 100, finalAmount: Math.round(amount * (100 - percentage)) / 100 });
});
app.get('/admin/partners', isAuthenticated, requireAdmin, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'admin-partners.html')));
async function notifyPartnerDiscord(event, data) {
  const channelId = String(process.env.PARTNER_APPLICATION_CHANNEL_ID || '').trim();
  const channel = channelId ? global.__botClient?.channels?.cache?.get(channelId) : null;
  if (!channel?.send) return;
  const application = data.application;
  const partner = data.partner;
  const info = application?.information || {};
  const fields = event === 'submitted' ? [
    { name: 'Applicant', value: '<@' + application.applicantUserId + '>', inline: true },
    { name: 'Discord', value: String(info.discordUsername || 'Unknown'), inline: true },
    { name: 'Community', value: String(info.communityName || 'Unknown'), inline: true },
    { name: 'Size', value: String(info.communitySize || 'Unknown'), inline: true },
    { name: 'Website / Invite', value: String(info.websiteOrInvite || 'Unknown').slice(0, 1024), inline: false },
    { name: 'Reason', value: String(info.whyPartner || info.description || 'Not provided').slice(0, 1024), inline: false },
    { name: 'Offer', value: String(info.offer || 'Not provided').slice(0, 1024), inline: false },
    { name: 'Application ID', value: String(application._id), inline: true },
    { name: 'Status', value: String(application.status), inline: true },
  ] : event === 'approved' ? [
    { name: 'Discord user', value: '<@' + application.applicantUserId + '>', inline: true },
    { name: 'Partner status', value: 'ACTIVE', inline: true },
    { name: 'Pro Premium', value: '90 days', inline: true },
    { name: 'Discount', value: '25% on Pro Premium', inline: true },
    { name: 'Start', value: new Date(partner.startedAt).toISOString(), inline: true },
    { name: 'Expiration', value: new Date(partner.expiresAt).toISOString(), inline: true },
  ] : [{ name: 'Applicant', value: '<@' + application.applicantUserId + '>', inline: true }, { name: 'Result', value: 'Rejected', inline: true }, { name: 'Reason', value: String(application.rejectionReason || 'Not provided').slice(0, 1024), inline: false }];
  try { await channel.send({ embeds: [{ color: event === 'approved' ? 0x22c55e : event === 'rejected' ? 0xef4444 : 0x5865f2, title: event === 'approved' ? 'Partner approved' : event === 'rejected' ? 'Partner application rejected' : 'New Partner application', fields, timestamp: new Date().toISOString() }] }); }
  catch (error) { console.error('[partner discord] notification failed:', error.message); }
}
app.get('/api/admin/partners/applications', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const filter = ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'].includes(req.query.status) ? { status: req.query.status } : {};
  res.json({ success: true, applications: await PartnerApplication.find(filter).sort({ submittedAt: -1 }).lean() });
});
app.get('/api/admin/partners/applications/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => { const item = await PartnerApplication.findById(req.params.id).lean(); return item ? res.json({ success: true, application: item }) : res.status(404).json({ success: false, error: 'application_not_found' }); });
app.post('/api/admin/partners/applications/:id/review', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const item = await PartnerApplication.findOneAndUpdate({ _id: req.params.id, status: 'PENDING' }, { $set: { status: 'UNDER_REVIEW', reviewedBy: req.user.id, reviewedAt: new Date(), adminNotes: String(req.body?.adminNotes || '').slice(0, 3000) } }, { new: true });
  if (!item) return res.status(409).json({ success: false, error: 'application_not_pending' });
  await recordAudit({ actorId: req.user.id, guildId: item.applicantUserId, action: 'partner_marked_under_review', feature: 'partner', result: 'success', source: 'admin_dashboard', target: String(item._id) }).catch(() => null);
  res.json({ success: true, application: item });
});
app.post('/api/admin/partners/applications/:id/approve', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  try {
    const result = await approveApplication(req.params.id, req.user.id);
    const application = result.application || await PartnerApplication.findById(req.params.id).lean();
    await recordAudit({ actorId: req.user.id, guildId: application.applicantUserId, action: result.idempotent ? 'partner_approval_replayed' : 'partner_approved', feature: 'partner', result: 'success', source: 'admin_dashboard', target: String(application._id), metadata: { partnerId: String(result.partner._id), discountPercentage: 25, premiumDays: 90 } }).catch(() => null);
    if (!result.idempotent) void notifyPartnerDiscord('approved', { application, partner: result.partner });
    res.json({ success: true, idempotent: Boolean(result.idempotent), partner: result.partner });
  } catch (error) { res.status(error.status || 400).json({ success: false, error: error.message }); }
});
app.post('/api/admin/partners/applications/:id/reject', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const item = await PartnerApplication.findOneAndUpdate({ _id: req.params.id, status: { $in: ['PENDING', 'UNDER_REVIEW'] } }, { $set: { status: 'REJECTED', reviewedAt: new Date(), reviewedBy: req.user.id, rejectionReason: String(req.body?.rejectionReason || '').slice(0, 2000), adminNotes: String(req.body?.adminNotes || '').slice(0, 3000) } }, { new: true });
  if (!item) return res.status(409).json({ success: false, error: 'application_not_rejectable' });
  await recordAudit({ actorId: req.user.id, guildId: item.applicantUserId, action: 'partner_rejected', feature: 'partner', result: 'success', source: 'admin_dashboard', target: String(item._id) }).catch(() => null);
  void notifyPartnerDiscord('rejected', { application: item });
  res.json({ success: true, application: item });
});
app.get('/api/admin/partners', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const partners = await Partner.find().sort({ createdAt: -1 }).lean();
  const counts = await PartnerApplication.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
  res.json({ success: true, partners, stats: Object.fromEntries(counts.map(x => [x._id, x.count])) });
});
app.get('/api/admin/partners/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const partner = await Partner.findById(req.params.id).lean();
  if (!partner) return res.status(404).json({ success: false, error: 'partner_not_found' });
  const [application, history] = await Promise.all([PartnerApplication.findById(partner.applicationId).lean(), AuditLog.find({ guildId: partner.userId, feature: 'partner' }).sort({ timestamp: -1 }).limit(100).lean()]);
  res.json({ success: true, partner, application, history });
});
app.post('/api/admin/partners/:id/renew', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => { try { const partner = await renewPartner(req.params.id, req.user.id); await recordAudit({ actorId: req.user.id, guildId: partner.userId, action: 'partner_premium_renewed', feature: 'partner', result: 'success', source: 'admin_dashboard', target: String(partner._id), metadata: { premiumDays: 90 } }).catch(() => null); res.json({ success: true, partner }); } catch (error) { res.status(error.status || 400).json({ success: false, error: error.message }); } });
app.post('/api/admin/partners/:id/end', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => { try { const partner = await endPartner(req.params.id, req.body?.reason); await recordAudit({ actorId: req.user.id, guildId: partner.userId, action: 'partner_ended', feature: 'partner', result: 'success', source: 'admin_dashboard', target: String(partner._id), metadata: { reason: String(req.body?.reason || '').slice(0, 200) } }).catch(() => null); res.json({ success: true, partner }); } catch (error) { res.status(error.status || 400).json({ success: false, error: error.message }); } });

app.get('/api/changelog', async (req, res) => {
  try {
    await seedChangelogIfEmpty();
    const entries = mongoose.connection.readyState === 1 ? await ChangelogEntry.find().sort({ createdAt: -1 }).lean() : [];
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({ success: true, entries: mergeChangelogEntries(entries) });
  } catch (_) { res.status(503).json({ success: false, error: 'changelog_unavailable' }); }
});
function testLabPublicSession(session) {
  const value = session.toObject ? session.toObject() : session;
  return { ...value, bots: (value.bots || []).map(bot => ({ username: bot.username, status: bot.status, joinedAt: bot.joinedAt, leftAt: bot.leftAt, lastError: bot.lastError })), chatLog: (value.chatLog || []).slice(-200) };
}
const TEST_SIGNAL_TYPES = new Set(['heartbeat', 'player_count', 'player_join', 'player_leave']);
async function emitTestLabLinkEvent(session, username, message) {
  const match = String(message || '').trim().match(/^\/promcbot\s+link\s+([A-Z0-9]{6,12})$/i);
  if (!match) return false;
  const now = new Date();
  const code = match[1].toUpperCase();
  const uuid = crypto.createHash('sha256').update(`testlab:${session._id}:${username}`).digest('hex').slice(0, 32);
  const document = {
    serverId: session.serverId,
    instanceId: session.instanceId,
    type: 'player_link',
    occurredAt: now,
    requestId: crypto.randomUUID(),
    data: { username, uuid, linkCode: code, source: 'admin_test_lab' },
    expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  };
  await TelemetryEvent.create(document);
  await processPlayerLinkEvents([document]);
  await touchTestPlugin(session, session.botsConnected || session.requestedBots, 'online');
  return true;
}
app.get('/api/admin/test-lab/sessions', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const sessions = await TestLabSession.find().sort({ createdAt: -1 }).limit(50).lean();
  res.json({ success: true, sessions });
});
app.post('/api/admin/test-lab/sessions', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  try {
    const serverId = String(req.body?.serverId || '').trim();
    if (!/^\d{5,25}$/.test(serverId)) throw new Error('valid_discord_server_id_required');
    const savedServer = await ServerInfo.findOne({ serverId }).lean();
    if (!savedServer?.javaIP) throw new Error('minecraft_java_address_not_configured_for_server');
    const config = normalizeConfig({ ...req.body, host: savedServer.javaIP, port: savedServer.javaPort || 25565 });
    const session = await TestLabSession.create({ ...config, serverId, instanceId: 'testlab-' + crypto.randomUUID(), status: 'starting', createdBy: req.user.id, startedAt: new Date(), endsAt: new Date(Date.now() + config.durationMinutes * 60 * 1000), bots: Array.from({ length: config.requestedBots }, (_, index) => ({ username: 'PMC_Test_' + String(index + 1).padStart(2, '0'), status: 'pending' })) });
    try { await startSession(session); } catch (error) { await TestLabSession.updateOne({ _id: session._id }, { $set: { status: 'failed', lastError: String(error.message || 'test_lab_start_failed').slice(0, 1000) } }); throw error; }
    res.status(201).json({ success: true, session: testLabPublicSession(await TestLabSession.findById(session._id)) });
  } catch (error) { res.status(400).json({ success: false, error: error.message || 'test_lab_start_failed', message: 'Could not start the Test Lab session.' }); }
});
app.post('/api/admin/test-lab/sessions/:id/stop', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const session = await TestLabSession.findById(req.params.id);
  if (!session) return res.status(404).json({ success: false, error: 'test_lab_session_not_found' });
  await stopSession(session._id);
  res.json({ success: true, session: testLabPublicSession(await TestLabSession.findById(session._id)) });
});
app.post('/api/admin/test-lab/sessions/:id/signal', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const session = await TestLabSession.findById(req.params.id);
  if (!session) return res.status(404).json({ success: false, error: 'test_lab_session_not_found' });
  const type = String(req.body?.type || '').trim();
  if (!TEST_SIGNAL_TYPES.has(type)) return res.status(400).json({ success: false, error: 'test_lab_signal_invalid' });
  const now = new Date();
  const username = String(req.body?.username || 'PMC_Test_01').replace(/[^A-Za-z0-9_]/g, '').slice(0, 16) || 'PMC_Test_01';
  const onlinePlayers = Math.max(0, Math.min(1000, Math.round(Number(req.body?.onlinePlayers ?? session.botsConnected ?? session.requestedBots)) || 0));
  const data = type === 'player_join' || type === 'player_leave' ? { username, uuid: crypto.createHash('sha256').update('testlab:' + session._id + ':' + username).digest('hex').slice(0, 32), source: 'admin_test_lab' } : type === 'player_count' ? { onlinePlayers, source: 'admin_test_lab' } : { status: 'online', onlinePlayers, source: 'admin_test_lab' };
  await TelemetryEvent.create({ serverId: session.serverId, instanceId: session.instanceId, type, occurredAt: now, requestId: crypto.randomUUID(), data, expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) });
  await touchTestPlugin(session, onlinePlayers, 'online');
  const automation = await runEnabledRules(global.__botClient).catch(error => [{ status: 'failed', reason: error.message }]);
  res.json({ success: true, type, emittedAt: now.toISOString(), automation: automation.filter(item => String(item.ruleId || '').length) });
});
app.get('/api/admin/test-lab/sessions/:id/chat', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const session = await TestLabSession.findById(req.params.id).select('status bots chatLog').lean();
  if (!session) return res.status(404).json({ success: false, error: 'test_lab_session_not_found' });
  res.json({ success: true, status: session.status, bots: (session.bots || []).map(bot => ({ username: bot.username, status: bot.status })), chatLog: (session.chatLog || []).slice(-200) });
});
app.post('/api/admin/test-lab/sessions/:id/chat', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  try {
    const session = await TestLabSession.findById(req.params.id).select('status bots').lean();
    if (!session) return res.status(404).json({ success: false, error: 'test_lab_session_not_found' });
    if (!['starting', 'running'].includes(session.status)) return res.status(409).json({ success: false, error: 'test_lab_session_not_running' });
    const username = String(req.body?.username || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
    const message = String(req.body?.message || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 240);
    if (!username || !message) return res.status(400).json({ success: false, error: 'chat_player_and_message_required' });
    const bot = (session.bots || []).find(item => item.username === username);
    if (!bot) return res.status(400).json({ success: false, error: 'selected_test_player_not_in_session' });
    await sendChat(session._id, username, message);
    const linkEvent = await emitTestLabLinkEvent(session, username, message);
    res.json({ success: true, username, message, linkEvent });
  } catch (error) { res.status(400).json({ success: false, error: error.message || 'test_lab_chat_failed' }); }
});
app.post('/api/email/send', isAuthenticated, requireAdminRole, emailSendLimiter, async (req, res) => {
  try {
    const result = await sendSupportEmail({ recipients: req.body?.recipients || req.body?.to, subject: req.body?.subject, html: req.body?.html });
    res.status(202).json({ success: true, ...result, sender: DEFAULT_FROM_EMAIL });
  } catch (error) {
    const known = new Set(['email_provider_not_configured', 'email_sender_not_configured', 'email_recipient_required', 'email_recipient_limit_exceeded', 'invalid_email_recipient', 'email_subject_required', 'email_content_required']);
    const code = known.has(error.message) ? error.message : 'email_delivery_failed';
    if (code === 'email_delivery_failed') console.error('[email] delivery failed:', error.response?.data || error.message);
    res.status(code === 'email_provider_not_configured' ? 503 : 400).json({ success: false, error: code, message: code === 'email_provider_not_configured' ? 'Email delivery is not configured on the server.' : 'The email could not be sent.' });
  }
});
app.get('/api/admin/support/conversations', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const status = ['open', 'closed'].includes(String(req.query.status || '')) ? String(req.query.status) : null;
  const conversations = await SupportConversation.find(status ? { status } : {}).sort({ lastMessageAt: -1 }).limit(100).lean();
  res.json({ success: true, conversations });
});
app.get('/api/admin/support/conversations/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const conversation = await SupportConversation.findById(req.params.id).lean();
  if (!conversation) return res.status(404).json({ success: false, error: 'support_conversation_not_found' });
  const messages = await SupportMessage.find({ conversationId: conversation._id }).sort({ receivedAt: 1 }).lean();
  const messageIds = messages.map(message => message._id);
  const attachments = messageIds.length ? await SupportAttachment.find({ messageId: { $in: messageIds } }).select('messageId filename contentType size').sort({ createdAt: 1 }).lean() : [];
  const byMessage = new Map();
  for (const attachment of attachments) {
    const key = String(attachment.messageId);
    const list = byMessage.get(key) || [];
    list.push({ id: String(attachment._id), filename: attachment.filename, contentType: attachment.contentType, size: attachment.size, url: `/api/admin/support/attachments/${encodeURIComponent(String(attachment._id))}` });
    byMessage.set(key, list);
  }
  res.json({ success: true, conversation, messages: messages.map(message => ({ ...message, canRestoreFromMailgun: Boolean(message.mailgunStorageUrl), attachments: byMessage.get(String(message._id)) || [] })) });
});
app.post('/api/admin/support/messages/:id/restore', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  try {
    if (req.body?.storageUrl || req.body?.storageKey) {
      await SupportMessage.updateOne({ _id: req.params.id }, { $set: { ...(req.body.storageUrl ? { mailgunStorageUrl: String(req.body.storageUrl).slice(0, 1000) } : {}), ...(req.body.storageKey ? { mailgunStorageKey: String(req.body.storageKey).slice(0, 500) } : {}) } });
    }
    const result = await restoreMailgunAttachments(req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    const known = new Set(['support_message_not_found', 'mailgun_api_key_not_configured', 'mailgun_storage_reference_missing', 'mailgun_stored_message_mime_missing']);
    res.status(error.response?.status === 404 ? 404 : 400).json({ success: false, error: known.has(error.message) ? error.message : 'mailgun_restore_failed', message: known.has(error.message) ? error.message : 'Mailgun attachments could not be restored.' });
  }
});
app.delete('/api/admin/support/conversations/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const conversation = await SupportConversation.findById(req.params.id).select('_id').lean();
  if (!conversation) return res.status(404).json({ success: false, error: 'support_conversation_not_found' });
  const messages = await SupportMessage.find({ conversationId: conversation._id }).select('_id').lean();
  const messageIds = messages.map(message => message._id);
  if (messageIds.length) await SupportAttachment.deleteMany({ messageId: { $in: messageIds } });
  await SupportMessage.deleteMany({ conversationId: conversation._id });
  await SupportConversation.deleteOne({ _id: conversation._id });
  res.json({ success: true, deleted: true, deletedMessages: messageIds.length });
});
app.get('/api/admin/support/attachments/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const attachment = await SupportAttachment.findById(req.params.id).select('filename contentType size data').lean();
  if (!attachment) return res.status(404).send('Attachment not found');
  const data = Buffer.isBuffer(attachment.data)
    ? attachment.data
    : attachment.data?.buffer
      ? Buffer.from(attachment.data.buffer)
      : Buffer.from(attachment.data || []);
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';
  res.set({ 'Content-Type': attachment.contentType, 'Content-Length': String(data.length), 'Content-Disposition': `${disposition}; filename="${String(attachment.filename).replace(/["\\\r\n]/g, '_')}"`, 'Cache-Control': 'private, no-store' });
  res.send(data);
});
app.post('/api/admin/support/conversations/:id/reply', isAuthenticated, requireAdminRole, emailSendLimiter, requireDatabaseReady, async (req, res) => {
  try {
    const result = await replyToConversation(req.params.id, req.body || {}, req.user.id);
    res.status(202).json({ success: true, ...result, from: DEFAULT_FROM_EMAIL });
  } catch (error) {
    const status = error.message === 'support_conversation_not_found' ? 404 : error.message === 'email_provider_not_configured' ? 503 : 400;
    res.status(status).json({ success: false, error: error.message || 'support_reply_failed' });
  }
});
app.patch('/api/admin/support/conversations/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const status = String(req.body?.status || '');
  if (!['open', 'closed'].includes(status)) return res.status(400).json({ success: false, error: 'invalid_support_status' });
  const conversation = await SupportConversation.findByIdAndUpdate(req.params.id, { $set: { status } }, { new: true }).lean();
  if (!conversation) return res.status(404).json({ success: false, error: 'support_conversation_not_found' });
  res.json({ success: true, conversation });
});
app.get('/api/admin/changelog', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  await seedChangelogIfEmpty();
  res.json({ success: true, entries: await ChangelogEntry.find().sort({ createdAt: -1 }).lean() });
});
app.post('/api/admin/changelog', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  try { const entry = await ChangelogEntry.create(normalizeChangelogPayload(req.body, req.user.id)); res.status(201).json({ success: true, entry }); }
  catch (error) { res.status(400).json({ success: false, error: 'invalid_changelog_entry', message: 'Check the version, title, categories, and at least one feature section.' }); }
});
app.patch('/api/admin/changelog/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  try { const payload = normalizeChangelogPayload(req.body, req.user.id); const entry = await ChangelogEntry.findByIdAndUpdate(req.params.id, { $set: payload }, { new: true, runValidators: true }).lean(); if (!entry) return res.status(404).json({ success: false, error: 'changelog_entry_not_found' }); res.json({ success: true, entry }); }
  catch (_) { res.status(400).json({ success: false, error: 'invalid_changelog_entry' }); }
});
app.delete('/api/admin/changelog/:id', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const result = await ChangelogEntry.deleteOne({ _id: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ success: false, error: 'changelog_entry_not_found' });
  res.json({ success: true });
});
app.get('/api/admin/members', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  const members = await AdminMember.find().sort({ createdAt: -1 }).lean();
  const configuredOwners = [...configuredOwnerIds].map(discordId => ({ discordId, role: 'owner', protected: true }));
  res.json({ success: true, actorRole: req.adminRole, members: [...configuredOwners, ...members.filter(member => !configuredOwnerIds.has(String(member.discordId))).map(member => ({ discordId: member.discordId, role: member.role, createdAt: member.createdAt, protected: false }))] });
});
app.post('/api/admin/members', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  if (req.adminRole !== 'owner') return res.status(403).json({ success: false, error: 'owner_required', message: 'Only the primary owner can manage team roles.' });
  const discordId = String(req.body?.discordId || '').trim();
  const role = String(req.body?.role || '').toLowerCase();
  if (!/^\d{5,25}$/.test(discordId) || !['admin', 'editor'].includes(role)) return res.status(400).json({ success: false, error: 'invalid_admin_member' });
  if (configuredOwnerIds.has(discordId)) return res.status(409).json({ success: false, error: 'owner_already_exists' });
  if (ADMIN_ROLE_RANK[req.adminRole] <= ADMIN_ROLE_RANK[role]) return res.status(403).json({ success: false, error: 'role_management_forbidden', message: 'You may only grant a role lower than your own.' });
  try { const member = await AdminMember.create({ discordId, role, createdBy: req.user.id }); res.status(201).json({ success: true, member: { discordId: member.discordId, role: member.role } }); }
  catch (error) { res.status(error?.code === 11000 ? 409 : 400).json({ success: false, error: error?.code === 11000 ? 'admin_member_exists' : 'invalid_admin_member' }); }
});
app.delete('/api/admin/members/:discordId', isAuthenticated, requireAdminRole, requireDatabaseReady, async (req, res) => {
  if (req.adminRole !== 'owner') return res.status(403).json({ success: false, error: 'owner_required', message: 'Only the primary owner can manage team roles.' });
  const discordId = String(req.params.discordId || '');
  if (configuredOwnerIds.has(discordId)) return res.status(403).json({ success: false, error: 'owner_protected' });
  const target = await AdminMember.findOne({ discordId }).lean();
  if (!target) return res.status(404).json({ success: false, error: 'admin_member_not_found' });
  if (ADMIN_ROLE_RANK[req.adminRole] <= ADMIN_ROLE_RANK[target.role]) return res.status(403).json({ success: false, error: 'role_management_forbidden', message: 'A role can only be removed by someone higher in the hierarchy.' });
  await AdminMember.deleteOne({ discordId });
  res.json({ success: true });
});
app.get('/privacy', (req, res) => res.redirect(308, '/privacy-policy'));
app.get('/terms', (req, res) => res.redirect(308, '/terms-of-service'));
app.get('/discord', (req, res) => res.redirect(302, 'https://discord.gg/6FjFYStz5a'));
app.get('/loading-auth', (req, res) => res.sendFile(path.join(dashDir, 'Loading', 'loading.html')));
app.get('/invitebot', (req, res) => {
  const inviteUrl = buildBotInviteUrl(DISCORD_CLIENT_ID);
  if (!inviteUrl) return res.status(503).send('Discord invite is not configured.');
  return res.redirect(302, inviteUrl);
});

app.get('/auth/discord', (req, res, next) => {
  if (!discordOAuthConfigured) return res.status(503).send('Discord login is not configured.');
  return passport.authenticate('discord')(req, res, next);
});
app.get('/auth/discord/callback', (req, res, next) => {
  if (!discordOAuthConfigured) return res.status(503).send('Discord login is not configured.');
  return passport.authenticate('discord', { failureRedirect: '/' })(req, res, next);
}, async (req, res) => {
  try {
    const authenticatedUser = req.user;
    await new Promise((resolve, reject) => {
      req.session.regenerate(error => {
        if (error) return reject(error);
        req.logIn(authenticatedUser, loginError => loginError ? reject(loginError) : resolve());
      });
    });
    await ensureDefaultProfileFollow(req.user?.id);
    if (mongoose.connection.readyState === 1) ProductEvent.create({ event: 'login_completed', userId: String(req.user.id), path: '/auth/discord/callback', metadata: {} }).catch(() => null);
    res.redirect('/dashboard');
  } catch (error) {
    console.error('[oauth callback] session initialization failed:', error.message);
    res.redirect('/');
  }
});

function completeLogout(req, res) {
  const finish = error => {
    if (error) {
      console.error('[logout] passport logout failed:', error.message);
      return res.status(500).json({ success: false, error: 'logout_failed' });
    }
    const clear = () => {
      res.clearCookie('connect.sid', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
      if (req.accepts('json') || req.get('x-requested-with') === 'XMLHttpRequest') return res.json({ success: true });
      return res.redirect('/');
    };
    if (req.session) return req.session.destroy(destroyError => destroyError ? finish(destroyError) : clear());
    return clear();
  };
  return req.logout(finish);
}

app.get('/api/logout', completeLogout);
app.post('/api/logout', completeLogout);

// ── User API ──────────────────────────────────────────────────────
app.get('/api/user/profile', isAuthenticated, async (req, res) => {
  try {
    const settings = mongoose.connection.readyState === 1 ? await UserProfile.findOne({ userId: req.user.id }).lean() : null;
    res.json({
      success: true,
      user: {
        id: req.user.id,
        username: req.user.username,
        public_username: settings?.username || '',
        public_url: settings?.username ? `/u/${encodeURIComponent(settings.username)}` : `/u/${encodeURIComponent(req.user.id)}`,
        global_name: req.user.global_name || req.user.username,
        avatar: req.user.avatar ? `https://cdn.discordapp.com/avatars/${req.user.id}/${req.user.avatar}.png` : 'https://cdn.discordapp.com/embed/avatars/0.png',
        banner: settings?.bannerType === 'image' ? settings.banner : null,
        accent_color: req.user.accent_color || '#3285ff',
        custom_status: settings?.privacy?.showStatus === false ? '' : (settings?.customStatus || ''),
        community_links: settings?.privacy?.showCommunityLinks === false ? {} : (settings?.communityLinks || {}),
        privacy: settings?.privacy || { showStatus: true, showCommunityLinks: true, showAchievements: true }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'profile_unavailable' });
  }
});

app.patch('/api/user/profile', isAuthenticated, async (req, res) => {
  const validation = validatePublicUsername(req.body?.public_username);
  if (!validation.ok) return res.status(validation.error === 'reserved_public_username' ? 409 : 400).json({ success: false, error: validation.error, message: validation.message });
  const username = validation.username;
  const normalizePublicLink = value => {
    const raw = String(value || '').trim().slice(0, 500);
    if (!raw) return '';
    try { const url = new URL(raw); return url.protocol === 'https:' ? url.toString() : null; } catch (_) { return null; }
  };
  const website = normalizePublicLink(req.body?.community_links?.website);
  const discord = normalizePublicLink(req.body?.community_links?.discord);
  if (website === null || discord === null) return res.status(400).json({ success: false, error: 'invalid_community_link', message: 'Community links must be valid HTTPS URLs.' });
  const privacy = {
    showStatus: req.body?.privacy?.showStatus !== false,
    showCommunityLinks: req.body?.privacy?.showCommunityLinks !== false,
    showAchievements: req.body?.privacy?.showAchievements !== false,
  };
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ success: false, error: 'database_unavailable', message: 'Profile settings are temporarily unavailable.' });
  try {
    const collision = await UserProfile.findOne({ username, userId: { $ne: req.user.id } }).select('_id').lean();
    if (collision) return res.status(409).json({ success: false, error: 'public_username_taken', message: 'That public username is already in use.' });
    const profileSet = { username, updatedAt: new Date() };
    if (req.body?.community_links !== undefined) profileSet.communityLinks = { website, discord };
    if (req.body?.privacy !== undefined) profileSet.privacy = privacy;
    const settings = await UserProfile.findOneAndUpdate({ userId: req.user.id }, { $set: profileSet }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
    res.json({ success: true, public_username: settings.username, public_url: `/u/${encodeURIComponent(settings.username)}`, community_links: settings.communityLinks || {}, privacy: settings.privacy || privacy });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, error: 'public_username_taken', message: 'That public username is already in use.' });
    res.status(500).json({ success: false, error: 'profile_update_failed' });
  }
});

app.get('/api/user/sessions', isAuthenticated, (req, res) => {
  res.json({ success: true, sessions: [{ id: 'current', current: true, ip: req.ip, device: 'Web Browser' }] });
});

app.get('/api/user/membership', isAuthenticated, async (req, res) => {
  try {
    const guildIds = (req.user.guilds || []).map(guild => guild.id).filter(Boolean);
    const subscriptions = guildIds.length ? await Subscription.find({ guildId: { $in: guildIds } }).lean() : [];
    const entitlements = subscriptions.map(subscription => getEntitlement(subscription));
    const best = entitlements.sort((a, b) => PLAN_ORDER.indexOf(b.plan) - PLAN_ORDER.indexOf(a.plan))[0] || getEntitlement(null);
    res.json({ success: true, membership: { plan: best.plan, status: best.status, source: 'subscription_authority' } });
  } catch (e) { res.json({ success: true, membership: { plan: 'free', status: 'active', source: 'subscription_authority' } }); }
});

app.get('/api/guilds/:guildId/entitlements', isAuthenticated, requireGuildAccess, async (req, res) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ success: false, error: 'database_unavailable', message: 'MongoDB is not connected; entitlement data is temporarily unavailable.' });
  try {
    await ensureFreeSubscription(req.params.guildId);
    const entitlement = await getForGuild(req.params.guildId);
    res.json({ success: true, entitlement, availablePlans: Object.values(PLANS), authority: 'server_subscription' });
  } catch (_) {
    res.status(503).json({ success: false, error: 'entitlements_unavailable', message: 'Entitlement data is temporarily unavailable.' });
  }
});

app.get('/api/guilds/:guildId/usage', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  const entitlement = await getForGuild(req.params.guildId);
  const period = new Date().toISOString().slice(0, 7);
  const usage = await require('../bot/Models/UsageCounter').find({ guildId: req.params.guildId, period }).lean();
  const byFeature = Object.fromEntries(usage.map(item => [item.feature, { used: item.used, limit: entitlement.limits?.[item.feature] ?? null }]));
  res.json({ success: true, period, plan: entitlement.plan, limits: entitlement.limits, usage: byFeature });
});

app.get('/api/billing/config', isAuthenticated, (req, res) => {
  const catalog = getPaymentCatalog();
  res.json({ success: true, plans: getPublicPlans(), provider: catalog.provider, environment: catalog.environment, configured: catalog.configured, checkoutConfigured: catalog.checkoutConfigured, webhookConfigured: catalog.webhookConfigured, methods: catalog.methods, webhookUrl: '/api/billing/webhook/paypal' });
});

app.get('/api/billing/diagnostics', isAuthenticated, async (req, res) => {
  try {
    res.json({ success: true, diagnostics: await inspectPayPalConfiguration() });
  } catch (error) {
    console.error('[billing diagnostics] error:', error.message);
    res.status(502).json({ success: false, error: 'billing_diagnostics_failed', message: 'تعذر فحص PayPal الآن. حاول مرة أخرى.' });
  }
});

app.get('/api/configuration/status', isAuthenticated, (req, res) => {
  res.json({ success: true, status: getConfigurationStatus(), source: 'deployment_configuration_presence_only' });
});

app.get('/api/guilds/:guildId/billing', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  const [entitlement, subscription, invoices, payments] = await Promise.all([getForGuild(req.params.guildId), Subscription.findOne({ guildId: req.params.guildId }).lean(), Invoice.find({ guildId: req.params.guildId }).sort({ issuedAt: -1 }).limit(50).lean(), Payment.find({ guildId: req.params.guildId }).sort({ createdAt: -1 }).limit(50).lean()]);
  res.json({ success: true, entitlement, subscription: subscription || { guildId: req.params.guildId, plan: 'free', status: 'active', provider: 'none', renewalState: 'not_applicable' }, invoices, payments, provider: getPaymentCatalog() });
});

app.post('/api/guilds/:guildId/billing/checkout', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  const plan = String(req.body?.plan || '').toLowerCase();
  const method = String(req.body?.method || 'paypal').toLowerCase();
  if (!['pro', 'ultimate'].includes(plan)) return res.status(400).json({ success: false, error: 'invalid_paid_plan' });
  try {
    const baseUrl = buildPublicBaseUrl(req);
    const serverPremiumPath = `/myservers/${encodeURIComponent(req.params.guildId)}/premium`;
    const checkout = await createCheckout({ guildId: req.params.guildId, plan, method, returnUrl: `${baseUrl}${serverPremiumPath}?billing=pending`, cancelUrl: `${baseUrl}${serverPremiumPath}?billing=cancelled` });
    try {
      await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'billing_checkout_created', feature: `billing.${plan}`, result: 'pending_provider_approval', source: `paypal:${method}`, target: checkout.providerSubscriptionId });
    } catch (auditError) {
      console.error('[billing checkout] audit write failed after provider checkout:', auditError.message);
    }
    res.json({ success: true, ...checkout });
  } catch (error) {
    const configurationError = ['payment_method_not_configured', 'payment_plan_not_configured', 'paypal_credentials_missing', 'paypal_approval_url_missing', 'public_base_url_not_configured', 'public_base_url_must_use_https', 'request_host_invalid'].includes(error.message);
    const providerMessage = formatPayPalError(error);
    const providerDetails = getPayPalErrorDetails(error);
    console.error('[billing checkout] provider error:', error.message, providerDetails.debugId ? `debug=${providerDetails.debugId}` : '');
    res.status(configurationError ? 503 : 502).json({ success: false, error: configurationError ? 'billing_provider_not_configured' : 'billing_checkout_failed', message: providerMessage, method, ...(providerDetails.debugId ? { debugId: providerDetails.debugId } : {}) });
  }
});

app.post('/api/guilds/:guildId/billing/cancel', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  const subscription = await Subscription.findOne({ guildId: req.params.guildId }).lean();
  if (!subscription?.providerSubscriptionId) return res.status(409).json({ success: false, error: 'no_provider_subscription' });
  if (subscription.provider !== 'paypal' || !providerConfigured('paypal')) return res.status(503).json({ success: false, error: 'billing_provider_not_configured' });
  try {
    const result = await cancelSubscription(subscription.providerSubscriptionId);
    await Subscription.updateOne({ guildId: req.params.guildId }, { $set: { renewalState: 'will_cancel', cancellationAt: new Date() } });
    try {
      await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'billing_cancel_requested', feature: 'billing.subscription', result: 'success', source: 'paypal', target: subscription.providerSubscriptionId });
    } catch (auditError) {
      console.error('[billing cancel] audit write failed after provider cancellation:', auditError.message);
    }
    res.json({ success: true, ...result });
  } catch (error) {
    const details = getPayPalErrorDetails(error);
    const message = formatPayPalError(error);
    console.error('[billing cancel] provider error:', error.message, details.debugId ? `debug=${details.debugId}` : '');
    res.status(502).json({ success: false, error: 'billing_cancel_failed', message, ...(details.debugId ? { debugId: details.debugId } : {}) });
  }
});

// ── Guild API ─────────────────────────────────────────────────────
app.get('/api/guilds', isAuthenticated, async (req, res) => {
  const botClient = getBotClient();
  const inviteUrl = buildBotInviteUrl(DISCORD_CLIENT_ID);
  const ownedGuilds = getWorkspaceGuilds(req.user);
  const databaseReady = mongoose.connection.readyState === 1;
  const assignedGuilds = databaseReady ? await NetworkRole.find({ userId: String(req.user.id), role: { $in: ['editor', 'viewer'] } }).lean() : [];
  const collaboratorGuilds = assignedGuilds.map(role => ({ id: String(role.guildId), name: String(role.guildId), owner: false, permissions: '0', managePermission: role.role === 'editor' ? 'collaborator_editor' : 'collaborator_viewer', permissionSource: 'collaborator', collaboratorRole: role.role, isCollaborator: true }));
  const sourceGuilds = [...ownedGuilds, ...collaboratorGuilds.filter(guild => !ownedGuilds.some(owned => String(owned.id) === String(guild.id)))];
  const ids = sourceGuilds.map(guild => String(guild.id));
  const [plugins, subscriptions, telemetry] = databaseReady && ids.length ? await Promise.all([
    PluginInstance.find({ serverId: { $in: ids }, revokedAt: null }).sort({ lastSeenAt: -1 }).lean(),
    Subscription.find({ guildId: { $in: ids } }).lean(),
    TelemetryEvent.aggregate([{ $match: { serverId: { $in: ids }, occurredAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }, { $group: { _id: '$serverId', count: { $sum: 1 } } }]),
  ]) : [[], [], []];
  const pluginByGuild = new Map();
  for (const plugin of plugins) if (!pluginByGuild.has(String(plugin.serverId))) pluginByGuild.set(String(plugin.serverId), plugin);
  const subscriptionByGuild = new Map(subscriptions.map(item => [String(item.guildId), item]));
  const telemetryByGuild = new Map(telemetry.map(item => [String(item._id), Number(item.count) || 0]));
  const now = Date.now();
  const enriched = await mapWithConcurrency(sourceGuilds, async guild => {
    try {
      const membership = await resolveBotMembership(botClient, guild.id);
      const namedGuild = guild.isCollaborator && membership.guild?.name ? { ...guild, name: membership.guild.name, icon: membership.guild.icon || guild.icon } : guild;
      const plugin = pluginByGuild.get(String(guild.id));
      const pluginOnline = isPluginFresh(plugin, now);
      const entitlement = subscriptionByGuild.get(String(guild.id)) ? getEntitlement(subscriptionByGuild.get(String(guild.id))) : getEntitlement(null);
      const access = botAccessPayload(namedGuild, membership, inviteUrl);
      const nextAction = !access.botInstalled ? 'invite_bot' : !plugin ? 'connect_plugin' : !pluginOnline ? 'start_server' : !telemetryByGuild.get(String(guild.id)) ? 'play_to_measure' : 'open_health';
      return { ...namedGuild, ...access, setup: { pluginStatus: pluginOnline ? 'online' : plugin ? 'offline' : 'not_configured', lastSeenAt: plugin?.lastSeenAt || null, telemetry24h: telemetryByGuild.get(String(guild.id)) || 0, plan: entitlement.plan, nextAction } };
    } catch (_) {
      return { ...guild, ...botAccessPayload(guild, { state: 'unknown', installed: false }, inviteUrl), setup: { pluginStatus: 'unknown', telemetry24h: 0, plan: 'free', nextAction: 'check_status' } };
    }
  }, 4);
  const guilds = enriched.sort((a, b) => {
    const rank = item => (item.botStatus === 'installed' ? 100 : 0) + (item.setup?.pluginStatus === 'online' ? 20 : 0) + (item.setup?.plan === 'ultimate' ? 6 : item.setup?.plan === 'pro' ? 4 : 0);
    return rank(b) - rank(a) || String(a.name || '').localeCompare(String(b.name || ''));
  });
  res.json({ success: true, guilds, count: guilds.length, scope: 'owner_administrator_or_assigned_collaborator' });
});

app.post('/api/analytics/events', isAuthenticated, async (req, res) => {
  const event = String(req.body?.event || '').trim().toLowerCase();
  const allowed = new Set(['login_completed', 'dashboard_opened', 'servers_opened', 'server_selected', 'first_value_viewed', 'onboarding_started', 'onboarding_step_opened', 'plugin_setup_started', 'plugin_setup_completed', 'heartbeat_received', 'report_viewed', 'notification_enabled']);
  if (!allowed.has(event)) return res.status(400).json({ success: false, error: 'invalid_product_event' });
  if (mongoose.connection.readyState === 1) {
    await ProductEvent.create({ event, userId: String(req.user.id), guildId: req.body?.guildId ? String(req.body.guildId).slice(0, 40) : null, path: String(req.body?.path || '').slice(0, 240) || null, metadata: {} }).catch(() => null);
  }
  res.status(202).json({ success: true });
});

app.get('/api/guilds/:guildId/visual', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    let botGuild = req.botMembership?.guild || getBotClient()?.guilds?.cache?.get(req.params.guildId) || null;
    if (botGuild?.fetch) {
      try { botGuild = await botGuild.fetch(); } catch (_) { /* cached Discord data remains a safe fallback */ }
    }
    const sourceGuild = { ...(req.managedGuild || {}), banner: botGuild?.banner || req.managedGuild?.banner || null, icon: botGuild?.icon || req.managedGuild?.icon || null };
    const visual = await getGuildVisual(sourceGuild);
    res.json({ success: true, guildId: req.params.guildId, visual });
  } catch (_) {
    res.status(200).json({ success: true, guildId: req.params.guildId, visual: { bannerUrl: null, iconUrl: null, dominantColor: '#5865f2', source: 'default' } });
  }
});

app.get('/api/guilds/:guildId/settings', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    const [storedSettings, serverInfo, botConfig] = await Promise.all([
      GuildSettings.findOne({ guildId: req.params.guildId }).lean(),
      ServerInfo.findOne({ serverId: req.params.guildId }).lean(),
      BotConfig.findOne({ guildId: req.params.guildId }).lean(),
    ]);
    const welcome = botConfig?.welcome || {};
    const settings = { prefix: '!', language: 'en', ...(storedSettings || {}), nickname: botConfig?.nickname || '', description: botConfig?.description || '', mcIp: storedSettings?.mcIp || serverInfo?.javaIP || '', mcPort: serverInfo?.javaPort || 25565, minecraftWelcome: { enabled: welcome.minecraftEnabled === true, message: welcome.minecraftMessage || '', audience: welcome.minecraftAudience || 'every_join', delaySeconds: Number(welcome.minecraftDelaySeconds) || 0, soundEnabled: welcome.minecraftSoundEnabled === true, sound: welcome.minecraftSound || 'ORB_PICKUP' } };
    res.json({ success: true, settings });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/guilds/:guildId/settings', isAuthenticated, requireGuildEditor, async (req, res) => {
  try {
    const normalized = normalizeMinecraftSettings(req.body);
    if (!normalized.ok) return res.status(400).json({ success: false, error: normalized.error });
    const { prefix, language, mcIp, mcPort: rawPort } = normalized.settings;
    const nickname = String(req.body?.nickname || '').trim().slice(0, 80);
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 190) : undefined;
    const welcome = req.body?.minecraftWelcome && typeof req.body.minecraftWelcome === 'object' ? req.body.minecraftWelcome : {};
    const welcomeMessage = String(welcome.message || '').trim().slice(0, 500);
    const minecraftWelcomeEnabled = welcome.enabled === true && Boolean(welcomeMessage);
    const minecraftAudience = ['every_join', 'first_join'].includes(String(welcome.audience)) ? String(welcome.audience) : 'every_join';
    const minecraftDelaySeconds = Math.max(0, Math.min(10, Number.isFinite(Number(welcome.delaySeconds)) ? Math.round(Number(welcome.delaySeconds)) : 0));
    const minecraftSoundEnabled = welcome.soundEnabled === true;
    const allowedSounds = new Set(['ORB_PICKUP', 'LEVEL_UP', 'NOTE_PLING', 'VILLAGER_YES', 'ANVIL_LAND']);
    const minecraftSound = allowedSounds.has(String(welcome.sound)) ? String(welcome.sound) : 'ORB_PICKUP';
    const serverUpdate = buildServerInfoUpdate({ mcIp, mcPort: rawPort });
    const botConfigUpdate = { nickname, 'welcome.minecraftEnabled': minecraftWelcomeEnabled, 'welcome.minecraftMessage': welcomeMessage, 'welcome.minecraftAudience': minecraftAudience, 'welcome.minecraftDelaySeconds': minecraftDelaySeconds, 'welcome.minecraftSoundEnabled': minecraftSoundEnabled, 'welcome.minecraftSound': minecraftSound };
    if (description !== undefined) botConfigUpdate.description = description;
    await Promise.all([
      GuildSettings.findOneAndUpdate(
        { guildId: req.params.guildId },
        { $set: { prefix, language, mcIp } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ),
      ServerInfo.findOneAndUpdate(
        { serverId: req.params.guildId },
        serverUpdate,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ),
      BotConfig.findOneAndUpdate(
        { guildId: req.params.guildId },
        { $set: botConfigUpdate },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ),
    ]);
    res.json({ success: true, settings: { prefix, language, nickname, description, mcIp, mcPort: rawPort, minecraftWelcome: { enabled: minecraftWelcomeEnabled, message: welcomeMessage, audience: minecraftAudience, delaySeconds: minecraftDelaySeconds, soundEnabled: minecraftSoundEnabled, sound: minecraftSound } } });
  } catch (e) {
    res.status(500).json({ success: false, error: 'settings_save_failed' });
  }
});

const moduleKeys = ['autoResponder', 'welcomeMessages', 'moderation', 'logs', 'serverStatus'];
const moduleMeta = {
  autoResponder: { label: 'Auto responder', description: 'Reply to configured phrases.', href: 'configuration' },
  welcomeMessages: { label: 'Minecraft welcome', description: 'Send a message when a player joins Minecraft.', href: 'welcome' },
  moderation: { label: 'Moderation', description: 'Apply the server moderation module.', href: 'moderation', requiredFeature: 'moderation.advanced' },
  logs: { label: 'Audit logging', description: 'Keep administrative activity visible.', href: 'logs' },
  serverStatus: { label: 'Server status', description: 'Show Minecraft health and status signals.', href: 'intelligence' },
};

app.get('/api/guilds/:guildId/moderation', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  try {
    const entitlement = await getForGuild(req.params.guildId);
    if (!hasFeature(entitlement, 'moderation.advanced')) return res.status(402).json({ success: false, error: 'feature_requires_pro', feature: 'moderation.advanced', requiredPlan: 'pro', message: 'Moderation requires the Pro plan.' });
    const settings = await GuildSettings.findOne({ guildId: req.params.guildId }).lean();
    const guild = getBotClient()?.guilds?.cache?.get(req.params.guildId);
    const channels = guild?.channels?.cache ? [...guild.channels.cache.values()].filter(channel => {
      const textBased = typeof channel.isTextBased === 'function' ? channel.isTextBased() : [0, 5].includes(channel.type);
      return textBased && channel.name;
    }).map(channel => ({ id: channel.id, name: channel.name })).sort((a, b) => a.name.localeCompare(b.name)) : [];
    res.json({ success: true, guildId: req.params.guildId, automod: normalizeAutomod(settings?.automod), channels, entitlement: { plan: entitlement.plan } });
  } catch (error) { res.status(500).json({ success: false, error: 'moderation_unavailable' }); }
});

app.patch('/api/guilds/:guildId/moderation', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  const entitlement = await getForGuild(req.params.guildId);
  if (!hasFeature(entitlement, 'moderation.advanced')) return res.status(402).json({ success: false, error: 'feature_requires_pro', feature: 'moderation.advanced', requiredPlan: 'pro', message: 'Moderation requires the Pro plan.' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const current = normalizeAutomod(body);
  try {
    await GuildSettings.findOneAndUpdate({ guildId: req.params.guildId }, { $set: { automod: current } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    await BotConfig.findOneAndUpdate({ guildId: req.params.guildId }, { $set: { 'modules.moderation': current.enabled } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    res.json({ success: true, guildId: req.params.guildId, automod: current });
  } catch (error) { res.status(500).json({ success: false, error: 'moderation_update_failed' }); }
});

app.get('/api/guilds/:guildId/overview', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const now = Date.now();
    const botGuild = getBotClient()?.guilds?.cache?.get(guildId) || null;
    const [plugin, telemetry24hRaw, settings, entitlement, botConfig, serverInfo] = await Promise.all([
      PluginInstance.findOne({ serverId: guildId }).sort({ lastSeenAt: -1 }).lean(),
      TelemetryEvent.countDocuments({ serverId: guildId, occurredAt: { $gte: new Date(now - 24 * 60 * 60 * 1000) } }),
      GuildSettings.findOne({ guildId }).lean(),
      getForGuild(guildId),
      BotConfig.findOne({ guildId }).lean(),
      ServerInfo.findOne({ serverId: guildId }).lean(),
    ]);
    const pluginOnline = isPluginFresh(plugin, now);
    const telemetry24h = pluginOnline ? telemetry24hRaw : 0;
    const alerts = [];
    if (!botGuild) alerts.push({ severity: 'critical', title: 'Discord connection required', message: 'Reconnect the bot to restore server access.', href: `/myservers/${encodeURIComponent(guildId)}/settings` });
    if (!plugin) alerts.push({ severity: 'critical', title: 'Connect the Minecraft plugin', message: 'Generate the one-time Paper configuration before measuring the server.', href: `/myservers/${encodeURIComponent(guildId)}/intelligence` });
    else if (!pluginOnline) alerts.push({ severity: 'warning', title: 'Minecraft plugin needs attention', message: 'No recent heartbeat was measured from the plugin.', href: `/myservers/${encodeURIComponent(guildId)}/intelligence` });
    if (pluginOnline && telemetry24h === 0) alerts.push({ severity: 'info', title: 'Telemetry is not measured yet', message: 'Start the server and let the plugin report a few events.', href: `/myservers/${encodeURIComponent(guildId)}/intelligence` });
    const nextAction = alerts[0] || { severity: 'info', title: 'Review server health', message: 'All current connection checks passed. Review measured signals regularly.', href: `/myservers/${encodeURIComponent(guildId)}/intelligence` };
    res.json({ success: true, source: 'discord+plugin+telemetry+entitlement', server: { id: guildId, name: botGuild?.name || plugin?.serverName || null, icon: botGuild?.icon || null, memberCount: Number.isFinite(botGuild?.memberCount) ? botGuild.memberCount : null, discordConnected: Boolean(botGuild) }, plugin: plugin ? { instanceId: plugin.instanceId, status: pluginOnline ? 'online' : 'offline', lastSeenAt: plugin.lastSeenAt || null, onlinePlayers: pluginOnline ? (plugin.lastOnlinePlayers ?? 0) : 0 } : null, telemetry: { events24h: telemetry24h }, alerts, nextAction, entitlement: { plan: entitlement.plan, name: entitlement.name, status: entitlement.status, currentPeriodEnd: entitlement.currentPeriodEnd || null }, settings: { prefix: settings?.prefix || '!', language: settings?.language || 'en', mcIp: settings?.mcIp || null, mcPort: serverInfo?.javaPort || 25565 }, modules: botConfig?.modules || {} });
  } catch (error) {
    res.status(500).json({ success: false, error: 'overview_unavailable' });
  }
});

const OVERVIEW_CHART_WINDOWS = Object.freeze({ free: [30], pro: [30, 60, 180, 360], ultimate: [30, 60, 180, 360, 720, 1440] });
function overviewWindowForPlan(plan) { return OVERVIEW_CHART_WINDOWS[plan] || OVERVIEW_CHART_WINDOWS.free; }
function requireDiscordOwner(req, res, next) {
  if (req.managedGuild?.owner === true) return next();
  return res.status(403).json({ success: false, error: 'discord_owner_required', message: 'Only the Discord server owner can change this setting.' });
}

app.get('/api/guilds/:guildId/overview-settings', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  try {
    const entitlement = await getForGuild(req.params.guildId);
    const settings = await GuildSettings.findOne({ guildId: req.params.guildId }).lean();
    const allowedWindows = overviewWindowForPlan(entitlement.plan);
    const selected = allowedWindows.includes(Number(settings?.overviewChartWindowMinutes)) ? Number(settings.overviewChartWindowMinutes) : allowedWindows[0];
    res.json({ success: true, windowMinutes: selected, allowedWindows, plan: entitlement.plan, canEdit: req.managedGuild?.owner === true });
  } catch (error) { res.status(500).json({ success: false, error: 'overview_settings_unavailable' }); }
});

app.patch('/api/guilds/:guildId/overview-settings', isAuthenticated, requireGuildAccess, requireDiscordOwner, requireDatabaseReady, async (req, res) => {
  try {
    const entitlement = await getForGuild(req.params.guildId);
    const allowedWindows = overviewWindowForPlan(entitlement.plan);
    const value = Number(req.body?.windowMinutes);
    if (!Number.isInteger(value) || !allowedWindows.includes(value)) return res.status(400).json({ success: false, error: 'invalid_chart_window', allowedWindows });
    const settings = await GuildSettings.findOneAndUpdate({ guildId: req.params.guildId }, { $set: { overviewChartWindowMinutes: value } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
    res.json({ success: true, windowMinutes: settings.overviewChartWindowMinutes, allowedWindows, plan: entitlement.plan, canEdit: true });
  } catch (error) { res.status(500).json({ success: false, error: 'overview_settings_save_failed' }); }
});

app.get('/api/guilds/:guildId/overview/activity', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const entitlement = await getForGuild(guildId);
    const stored = await GuildSettings.findOne({ guildId }).lean();
    const allowedWindows = overviewWindowForPlan(entitlement.plan);
    const requested = Number(req.query.windowMinutes || stored?.overviewChartWindowMinutes || 30);
    const windowMinutes = allowedWindows.includes(requested) ? requested : allowedWindows[0];
    const now = Date.now();
    const plugin = await PluginInstance.findOne({ serverId: guildId, revokedAt: null }).sort({ lastSeenAt: -1 }).lean();
    const connected = isPluginFresh(plugin, now);
    const lastSeenMs = plugin?.lastSeenAt ? new Date(plugin.lastSeenAt).getTime() : null;
    const offlineAgeMs = lastSeenMs === null ? null : Math.max(0, now - lastSeenMs);
    const offlineGraceActive = !connected && offlineAgeMs !== null && offlineAgeMs <= OFFLINE_CHART_GRACE_MS;
    if (!connected && !offlineGraceActive) return res.json({ success: true, windowMinutes, plan: entitlement.plan, allowedWindows, points: [], activity: { heartbeats: 0, joins: 0, leaves: 0, measuredEvents: 0 }, measuredFrom: null, connected: false, expired: true });
    const since = new Date(now - windowMinutes * 60 * 1000);
    const events = await TelemetryEvent.find({ serverId: guildId, occurredAt: { $gte: since }, type: { $in: ['player_count', 'heartbeat', 'player_join', 'player_leave'] } }).sort({ occurredAt: 1 }).limit(5000).lean();
    const playerPoints = events.filter(event => event.type === 'player_count' && Number.isFinite(Number(event.data?.onlinePlayers))).map(event => ({ at: event.occurredAt, value: Math.max(0, Number(event.data.onlinePlayers)) }));
    const heartbeats = events.filter(event => event.type === 'heartbeat').length;
    const joins = events.filter(event => event.type === 'player_join').length;
    const measuredLeaves = events.filter(event => event.type === 'player_leave').length;
    const offlinePlayers = offlineGraceActive ? Math.max(0, Number(plugin?.lastOnlinePlayers) || 0) : 0;
    const leaves = measuredLeaves + offlinePlayers;
    const points = offlineGraceActive
      ? [...playerPoints, ...(offlinePlayers > 0 ? [{ at: plugin.lastSeenAt, value: 0 }] : []), { at: new Date(now), value: 0 }]
      : playerPoints;
    res.json({ success: true, windowMinutes, plan: entitlement.plan, allowedWindows, points, activity: { heartbeats, joins, leaves, measuredEvents: events.length + (offlineGraceActive && offlinePlayers > 0 ? 1 : 0) }, measuredFrom: events.length ? events[0].occurredAt : null, connected, expired: false, offlineTransition: offlineGraceActive ? { playersDisconnected: offlinePlayers, at: plugin.lastSeenAt } : null });
  } catch (error) { res.status(500).json({ success: false, error: 'overview_activity_unavailable' }); }
});

app.get('/api/guilds/:guildId/modules', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  try {
    const [config, pluginInstances, settings] = await Promise.all([
      BotConfig.findOne({ guildId: req.params.guildId }).lean(),
      PluginInstance.find({ serverId: req.params.guildId }).sort({ lastSeenAt: -1 }).limit(20).lean(),
      GuildSettings.findOne({ guildId: req.params.guildId }).lean(),
    ]);
    const configuredModules = config?.modules || {};
    const moduleEnabled = id => id === 'moderation' ? (configuredModules[id] === true || settings?.automod?.enabled === true) : configuredModules[id] === true;
    const moduleToggleable = id => id === 'autoResponder' || id === 'moderation' || id === 'logs';
    const entitlement = await getForGuild(req.params.guildId);
    const modules = moduleKeys.map(id => {
      const meta = moduleMeta[id];
      const locked = Boolean(meta.requiredFeature && !hasFeature(entitlement, meta.requiredFeature));
      return {
        id,
        ...meta,
        enabled: moduleEnabled(id),
        configured: Boolean(config),
        locked,
        requiredPlan: meta.requiredFeature ? require('../bot/utils/entitlements').requiredPlanFor(meta.requiredFeature) : null,
        lockReason: locked ? `Requires ${String(require('../bot/utils/entitlements').requiredPlanFor(meta.requiredFeature) || 'paid').toUpperCase()} plan.` : null,
        statusLabel: locked ? 'Locked' : moduleToggleable(id) ? (moduleEnabled(id) ? 'Enabled' : 'Off') : (moduleEnabled(id) ? 'Configured' : 'Open setup'),
        href: `/myservers/${encodeURIComponent(req.params.guildId)}/${meta.href}`,
        toggleable: moduleToggleable(id) && !locked,
      };
    });
    const recentCutoff = Date.now() - PLUGIN_FRESHNESS_MS;
    const pluginOnline = pluginInstances.some(instance => instance.status === 'online' && instance.lastSeenAt && new Date(instance.lastSeenAt).getTime() >= recentCutoff);
    modules.push({ id: 'minecraftPlugin', label: 'Minecraft plugin', description: 'Required for player data and remote server commands.', enabled: pluginOnline, configured: pluginInstances.length > 0, statusLabel: pluginOnline ? 'Connected' : pluginInstances.length ? 'Waiting for heartbeat' : 'Not connected', href: `/myservers/${encodeURIComponent(req.params.guildId)}/intelligence`, toggleable: false });
    res.json({ success: true, guildId: req.params.guildId, modules, source: 'BotConfig+PluginInstance' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'modules_unavailable' });
  }
});

app.patch('/api/guilds/:guildId/modules/:moduleId', isAuthenticated, requireGuildEditor, requireDatabaseReady, async (req, res) => {
  const moduleId = String(req.params.moduleId || '');
  if (!moduleKeys.includes(moduleId) || typeof req.body?.enabled !== 'boolean') return res.status(400).json({ success: false, error: 'invalid_module_update' });
  const requiredFeature = moduleMeta[moduleId]?.requiredFeature;
  if (requiredFeature) {
    const entitlement = await getForGuild(req.params.guildId);
    if (!hasFeature(entitlement, requiredFeature)) return res.status(402).json({ success: false, error: 'feature_requires_pro', feature: requiredFeature, requiredPlan: 'pro', message: 'This module requires the Pro plan.' });
  }
  try {
    const config = await BotConfig.findOneAndUpdate({ guildId: req.params.guildId }, { $set: { [`modules.${moduleId}`]: req.body.enabled } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
    if (moduleId === 'moderation') await GuildSettings.findOneAndUpdate({ guildId: req.params.guildId }, { $set: { 'automod.enabled': req.body.enabled } }, { upsert: true, setDefaultsOnInsert: true });
    res.json({ success: true, moduleId, enabled: req.body.enabled });
  } catch (error) {
    res.status(500).json({ success: false, error: 'module_update_failed' });
  }
});

app.get('/callback/check/userData', async (req, res) => {
  if (!req.isAuthenticated()) return res.json({ authenticated: false });
  res.json({
    authenticated: true,
    user: {
      id: req.user.id,
      isAdmin: await isAdminUser(req),
      adminRole: await getAdminRole(req),
      username: req.user.username,
      global_name: req.user.global_name || req.user.username,
      avatar: `https://cdn.discordapp.com/avatars/${req.user.id}/${req.user.avatar}.png`,
      guilds: getWorkspaceGuilds(req.user)
    }
  });
});

// Public stats/profile experience. These endpoints intentionally expose aggregates only.
app.get('/api/public/stats/:guildId', publicStatsLimiter, requireDatabaseReady, async (req, res) => {
  const guildId = String(req.params.guildId || '');
  if (!/^\d{5,25}$/.test(guildId)) return res.status(400).json({ success: false, error: 'invalid_guild_id' });
  try {
    const botClient = getBotClient();
    const guild = botClient?.guilds?.cache?.get(guildId) || null;
    const [plugin, events] = await Promise.all([
      PluginInstance.findOne({ serverId: guildId }).sort({ lastSeenAt: -1 }).lean(),
      TelemetryEvent.find({ serverId: guildId, occurredAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000), $lt: new Date() }, type: { $in: ['heartbeat', 'player_count', 'player_join', 'player_leave'] } }).sort({ occurredAt: -1 }).limit(5000).lean(),
    ]);
    const stats = buildPublicStats(events, plugin);
    res.json({ success: true, server: { id: guildId, name: guild?.name || plugin?.serverName || 'Minecraft server', icon: guild?.icon || null }, stats, source: 'aggregate_telemetry' });
  } catch (error) {
    res.status(503).json({ success: false, error: 'public_stats_unavailable' });
  }
});

async function resolvePublicProfile(identifier) {
  const normalizedIdentifier = normalizePublicUsername(identifier);
  if (!/^\d{5,25}$/.test(identifier) && !/^[a-z0-9_.-]{3,32}$/.test(normalizedIdentifier)) {
    const error = new Error('Invalid public profile identifier.');
    error.status = 400;
    error.code = 'invalid_public_profile_identifier';
    throw error;
  }
  const client = getBotClient();
  const databaseReady = mongoose.connection.readyState === 1;
  let profileSettings = null;
  if (databaseReady) {
    const lookup = /^\d{5,25}$/.test(identifier) ? { userId: identifier } : { username: normalizedIdentifier };
    profileSettings = await UserProfile.findOne(lookup).lean();
  }
  const resolvedUserId = profileSettings?.userId || (/^\d{5,25}$/.test(identifier) ? identifier : null);
  let user = resolvedUserId ? await client?.users?.fetch(resolvedUserId) : null;
  if (!user) {
    const needle = normalizedIdentifier;
    user = client?.users?.cache?.find(candidate => [candidate.username, candidate.globalName, candidate.tag].filter(Boolean).some(value => String(value).toLowerCase() === needle)) || null;
  }
  if (!user) {
    const error = new Error('Public profile not found. Set a public username in your profile settings or use the Discord user ID.');
    error.status = 404;
    error.code = 'public_profile_not_found';
    throw error;
  }
  if (databaseReady && !profileSettings) profileSettings = await UserProfile.findOne({ userId: user.id }).lean();
  const publicUsername = profileSettings?.username || user.username;
  const customBanner = profileSettings?.bannerType === 'image' && profileSettings.banner ? profileSettings.banner : null;
  const profilePrivacy = profileSettings?.privacy || {};
  const communityLinks = profilePrivacy.showCommunityLinks === false ? {} : (profileSettings?.communityLinks || {});
  const memberSince = user.createdAt instanceof Date ? user.createdAt.toISOString() : (user.createdTimestamp ? new Date(user.createdTimestamp).toISOString() : null);
  return { success: true, profile: { id: user.id, username: publicUsername, discordUsername: user.username, globalName: user.globalName || user.username, avatar: user.displayAvatarURL({ extension: 'png', size: 256 }), banner: customBanner, accentColor: user.hexAccentColor || null, customStatus: profilePrivacy.showStatus === false ? '' : (profileSettings?.customStatus || ''), communityLinks, achievements: [], memberSince, bot: Boolean(user.bot), publicPath: `/u/${encodeURIComponent(publicUsername)}` }, privacy: { source: 'Discord public profile + saved public username', privateGuildData: false, rawActivity: false, statusVisible: profilePrivacy.showStatus !== false, communityLinksVisible: profilePrivacy.showCommunityLinks !== false, achievementsVisible: profilePrivacy.showAchievements !== false } };
}

async function getProfileSocialState(profileUserId, viewerId = null) {
  if (mongoose.connection.readyState !== 1) return { followers: 0, likes: 0, following: false, liked: false };
  const [followers, likes, following, liked] = await Promise.all([
    ProfileFollow.countDocuments({ profileUserId }),
    ProfileLike.countDocuments({ profileUserId }),
    viewerId ? ProfileFollow.exists({ followerId: viewerId, profileUserId }) : null,
    viewerId ? ProfileLike.exists({ likerId: viewerId, profileUserId }) : null
  ]);
  return { followers, likes, following: Boolean(following), liked: Boolean(liked) };
}

async function resolveSocialTarget(identifier) {
  const data = await resolvePublicProfile(String(identifier || '').trim());
  return { ...data, profileUserId: data.profile.id };
}

const profileMutationLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'profile_action_rate_limited' } });

app.get('/api/public/profile/:identifier', publicStatsLimiter, async (req, res) => {
  try {
    const data = await resolvePublicProfile(String(req.params.identifier || '').trim());
    const social = await getProfileSocialState(data.profile.id, req.isAuthenticated?.() ? req.user.id : null);
    res.json({ ...data, social, viewer: { authenticated: Boolean(req.isAuthenticated?.()) } });
  } catch (error) {
    res.status(error.status || 404).json({ success: false, error: error.code || 'public_profile_not_found', message: error.message });
  }
});

async function servePublicProfileCard(req, res) {
  try {
    const data = await resolveSocialTarget(req.params.identifier);
    const social = await getProfileSocialState(data.profileUserId);
    const card = await renderPublicProfileCard({ ...data.profile, followers: social.followers, likes: social.likes });
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }).send(card);
  } catch (error) {
    res.status(error.status || 404).json({ success: false, error: error.code || 'public_profile_card_not_found', message: error.message });
  }
}
app.get('/api/public/profile-card/:identifier', publicStatsLimiter, servePublicProfileCard);
app.get('/api/public/profile-card-v2/:identifier', publicStatsLimiter, servePublicProfileCard);
app.get('/api/public/profile-card-v3/:identifier', publicStatsLimiter, servePublicProfileCard);

async function requireSocialDatabase(res) {
  if (mongoose.connection.readyState === 1) return true;
  res.status(503).json({ success: false, error: 'database_unavailable', message: 'Profile actions are temporarily unavailable.' });
  return false;
}

app.put('/api/public/profile/:identifier/follow', isAuthenticated, profileMutationLimiter, async (req, res) => {
  if (!(await requireSocialDatabase(res))) return;
  try {
    const { profileUserId } = await resolveSocialTarget(req.params.identifier);
    if (profileUserId === req.user.id) return res.status(400).json({ success: false, error: 'cannot_follow_self', message: 'You cannot follow your own profile.' });
    await ProfileFollow.updateOne({ followerId: req.user.id, profileUserId }, { $setOnInsert: { followerId: req.user.id, profileUserId, createdAt: new Date() } }, { upsert: true });
    res.json({ success: true, following: true, social: await getProfileSocialState(profileUserId, req.user.id) });
  } catch (error) { res.status(error.status || 404).json({ success: false, error: error.code || 'follow_failed', message: error.message }); }
});

app.delete('/api/public/profile/:identifier/follow', isAuthenticated, profileMutationLimiter, async (req, res) => {
  if (!(await requireSocialDatabase(res))) return;
  try {
    const { profileUserId } = await resolveSocialTarget(req.params.identifier);
    await ProfileFollow.deleteOne({ followerId: req.user.id, profileUserId });
    res.json({ success: true, following: false, social: await getProfileSocialState(profileUserId, req.user.id) });
  } catch (error) { res.status(error.status || 404).json({ success: false, error: error.code || 'unfollow_failed', message: error.message }); }
});

app.put('/api/public/profile/:identifier/like', isAuthenticated, profileMutationLimiter, async (req, res) => {
  if (!(await requireSocialDatabase(res))) return;
  try {
    const { profileUserId } = await resolveSocialTarget(req.params.identifier);
    await ProfileLike.updateOne({ likerId: req.user.id, profileUserId }, { $setOnInsert: { likerId: req.user.id, profileUserId, createdAt: new Date() } }, { upsert: true });
    res.json({ success: true, liked: true, social: await getProfileSocialState(profileUserId, req.user.id) });
  } catch (error) { res.status(error.status || 404).json({ success: false, error: error.code || 'like_failed', message: error.message }); }
});

app.delete('/api/public/profile/:identifier/like', isAuthenticated, profileMutationLimiter, async (req, res) => {
  if (!(await requireSocialDatabase(res))) return;
  try {
    const { profileUserId } = await resolveSocialTarget(req.params.identifier);
    await ProfileLike.deleteOne({ likerId: req.user.id, profileUserId });
    res.json({ success: true, liked: false, social: await getProfileSocialState(profileUserId, req.user.id) });
  } catch (error) { res.status(error.status || 404).json({ success: false, error: error.code || 'unlike_failed', message: error.message }); }
});

app.get('/stats', (req, res) => res.sendFile(path.join(dashDir, 'pages', 'stats.html')));
app.get('/stats/:guildId', (req, res) => res.sendFile(path.join(dashDir, 'pages', 'stats.html')));
const publicProfilePagePath = path.join(dashDir, 'pages', 'profile.html');
const publicProfilePageTemplate = fs.readFileSync(publicProfilePagePath, 'utf8');
const escapeMeta = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[character]));

app.get('/u/:identifier', async (req, res) => {
  const identifier = String(req.params.identifier || '').trim();
  let profile = null;
  let social = { followers: 0, likes: 0 };
  try {
    const data = await resolvePublicProfile(identifier);
    profile = data.profile;
    social = await getProfileSocialState(profile.id);
  } catch (_) {
    return res.status(404).type('html').send('Public profile not found.');
  }
  const username = profile.username;
  const displayName = profile.globalName || username;
  const publicUrl = `${SEO_BASE_URL}/u/${encodeURIComponent(username)}`;
  const cardUrl = `${SEO_BASE_URL}/api/public/profile-card-v3/${encodeURIComponent(username)}`;
  const description = `@${username} · ${social.likes} like${social.likes === 1 ? '' : 's'} · ${social.followers} follower${social.followers === 1 ? '' : 's'}${profile.customStatus ? ` · ${profile.customStatus}` : ''}`;
  const title = `${displayName} — ProMcBot Profile`;
  const meta = `
    <meta name="robots" content="index, follow">
    <link rel="canonical" href="${escapeMeta(publicUrl)}">
    <meta name="theme-color" content="#1553b8">
    <meta property="og:type" content="profile">
    <meta property="og:site_name" content="ProMcBot">
    <meta property="og:title" content="${escapeMeta(title)}">
    <meta property="og:description" content="${escapeMeta(description)}">
    <meta property="og:url" content="${escapeMeta(publicUrl)}">
    <meta property="og:image" content="${escapeMeta(cardUrl)}">
    <meta property="og:image:secure_url" content="${escapeMeta(cardUrl)}">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1536">
    <meta property="og:image:height" content="1024">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeMeta(title)}">
    <meta name="twitter:description" content="${escapeMeta(description)}">
    <meta name="twitter:image" content="${escapeMeta(cardUrl)}">`;
  const html = publicProfilePageTemplate
    .replace(/<title>[^<]*<\/title>/i, `<title>${escapeMeta(title)}</title>`)
    .replace('</head>', `${meta}\n</head>`);
  res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300').type('html').send(html);
});
app.get('/profile/:identifier', (req, res) => res.redirect(302, `/u/${encodeURIComponent(req.params.identifier)}`));
app.get('/user/:username', (req, res) => res.redirect(302, `/u/${encodeURIComponent(req.params.username)}`));

async function getPlayerLinkServer(serverId) {
  if (!/^\d{5,25}$/.test(String(serverId || ''))) return null;
  const client = getBotClient();
  if (!client?.guilds?.fetch) return null;
  try { return await client.guilds.fetch(String(serverId)); } catch (_) { return null; }
}

async function measuredPlayerStats(serverId, uuid) {
  const events = await TelemetryEvent.find({ serverId, 'data.uuid': uuid, type: { $in: ['player_join', 'player_leave'] } }).sort({ occurredAt: -1 }).limit(5000).lean();
  return {
    joins: events.filter(event => event.type === 'player_join').length,
    leaves: events.filter(event => event.type === 'player_leave').length,
    sessionSeconds: events.reduce((sum, event) => sum + (event.type === 'player_leave' && Number.isFinite(Number(event.data?.sessionSeconds)) ? Math.max(0, Number(event.data.sessionSeconds)) : 0), 0),
    observedEvents: events.length,
  };
}

async function measuredPlayerStatsByUsernames(serverId, usernames) {
  const patterns = [...new Set((usernames || []).map(value => String(value || '').trim()).filter(Boolean))]
    .slice(0, 30)
    .map(value => new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'));
  if (!patterns.length) return { joins: 0, leaves: 0, sessionSeconds: 0, observedEvents: 0 };
  const events = await TelemetryEvent.find({ serverId, type: { $in: ['player_join', 'player_leave'] }, 'data.username': { $in: patterns } }).sort({ occurredAt: -1 }).limit(5000).lean();
  return {
    joins: events.filter(event => event.type === 'player_join').length,
    leaves: events.filter(event => event.type === 'player_leave').length,
    sessionSeconds: events.reduce((sum, event) => sum + (event.type === 'player_leave' && Number.isFinite(Number(event.data?.sessionSeconds)) ? Math.max(0, Number(event.data.sessionSeconds)) : 0), 0),
    observedEvents: events.length,
  };
}

async function getEligiblePlayerServers(discordUserId, account = null) {
  const userId = String(discordUserId);
  const [instances, gameServerRecords, accountIdentities, legacyIdentities] = await Promise.all([
    PluginInstance.find({ revokedAt: null }).sort({ lastSeenAt: -1 }).limit(500).lean(),
    ServerInfo.find({ javaIP: { $type: 'string', $ne: '' } }).sort({ serverName: 1 }).lean(),
    account ? MinecraftIdentity.find({ accountId: account._id, active: true }).select('username accountType uuid').lean() : [],
    PlayerIdentity.find({ discordUserId: userId }).select('serverId username').limit(100).lean(),
  ]);
  const usernames = [...new Set([...accountIdentities, ...legacyIdentities].map(identity => String(identity.username || '').trim()).filter(Boolean))].slice(0, 30);
  const linked = account ? await PlayerServerLink.find({ accountId: account._id }).select('serverId identityId linkSource').lean() : [];
  const pluginByServer = new Map();
  for (const instance of instances) if (!pluginByServer.has(String(instance.serverId))) pluginByServer.set(String(instance.serverId), instance);
  const gameServerById = new Map(gameServerRecords
    .filter(server => server.serverType !== 'bedrock' && String(server.serverId || '').trim())
    .map(server => [String(server.serverId), server]));
  const candidateIds = new Set(gameServerById.keys());

  // Discover activity only for game-server records saved in MongoDB. Username
  // matches are display hints; they never prove cross-server ownership.
  const discoveredUsernameByServer = new Map();
  if (usernames.length && candidateIds.size) {
    const statsByServer = await TelemetryEvent.aggregate([
      { $match: { type: { $in: ['player_join', 'player_leave'] }, serverId: { $in: [...candidateIds] }, 'data.username': { $in: usernames.map(value => new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) } } },
      { $sort: { occurredAt: -1 } },
      { $group: { _id: '$serverId', username: { $first: '$data.username' }, joins: { $sum: { $cond: [{ $eq: ['$type', 'player_join'] }, 1, 0] } }, leaves: { $sum: { $cond: [{ $eq: ['$type', 'player_leave'] }, 1, 0] } } } },
      { $limit: Math.max(1, candidateIds.size) },
    ]);
    for (const row of statsByServer) {
      if (row.username) discoveredUsernameByServer.set(String(row._id), String(row.username));
    }
  }

  const results = await Promise.all([...candidateIds].map(async serverId => {
    const gameServer = gameServerById.get(serverId);
    if (!gameServer) return null;
    const instance = pluginByServer.get(serverId);
    const serverLinks = linked.filter(link => String(link.serverId) === serverId);
    const scopedStats = await Promise.all(serverLinks.map(async link => {
      const identity = await MinecraftIdentity.findOne({ _id: link.identityId, accountId: account?._id }).select('uuid username').lean();
      return identity ? measuredPlayerStats(serverId, identity.uuid) : null;
    }));
    let stats = scopedStats.filter(Boolean).reduce((sum, value) => ({ joins: sum.joins + value.joins, leaves: sum.leaves + value.leaves, sessionSeconds: sum.sessionSeconds + value.sessionSeconds, observedEvents: sum.observedEvents + value.observedEvents }), { joins: 0, leaves: 0, sessionSeconds: 0, observedEvents: 0 });
    const verified = serverLinks.length > 0 || legacyIdentities.some(identity => String(identity.serverId) === serverId);
    if (!verified && usernames.length) stats = await measuredPlayerStatsByUsernames(serverId, usernames);
    const lastSeenAt = instance?.lastSeenAt || null;
    const online = Boolean(instance?.status === 'online' && lastSeenAt && new Date(lastSeenAt).getTime() >= Date.now() - 90 * 1000);
    const linkSource = serverLinks[0]?.linkSource || (legacyIdentities.some(identity => String(identity.serverId) === serverId) ? 'legacy_migration' : null);
    return {
      id: serverId,
      name: String(gameServer.serverName || instance?.serverName || 'Minecraft server'),
      iconUrl: gameServer.wallpaper || null,
      serverType: gameServer.serverType || 'java',
      pluginRegistered: Boolean(instance),
      canClaim: Boolean(instance),
      canAutoLink: Boolean(instance && !account?.linkingDisabled && !(account?.excludedServerIds || []).map(String).includes(serverId) && accountIdentities.some(identity => identity.accountType === 'online')),
      pluginOnline: online,
      pluginLastSeenAt: lastSeenAt,
      linked: verified,
      linkSource,
      autoMatched: linkSource === 'online_uuid_match',
      username: legacyIdentities.find(identity => String(identity.serverId) === serverId)?.username || discoveredUsernameByServer.get(serverId) || null,
      stats,
    };
  }));
  return results.filter(Boolean).sort((a, b) => Number(b.pluginOnline) - Number(a.pluginOnline) || a.name.localeCompare(b.name));
}

async function getPlayerServersFast(discordUserId, account = null, options = {}) {
  const available = options.available === true;
  const search = String(options.search || '').trim().slice(0, 80);
  const exactServerId = String(options.serverId || '').trim();
  const limit = Math.min(50, Math.max(1, Number(options.limit) || 24));
  const skip = Math.max(0, Number(options.skip) || 0);
  const accountId = account?._id || account?.id;
  const linked = accountId ? await PlayerServerLink.find({ accountId }).select('serverId identityId linkSource').lean() : [];
  const legacy = available ? await PlayerIdentity.find({ discordUserId: String(discordUserId) }).select('serverId username uuid').limit(20).lean() : [];
  const linkedIds = [...new Set([...linked.map(item => String(item.serverId)), ...legacy.map(item => String(item.serverId))])];
  const serverQuery = { javaIP: { $type: 'string', $ne: '' }, serverType: { $ne: 'bedrock' } };
  if (exactServerId) serverQuery.serverId = exactServerId;
  else if (!available) serverQuery.serverId = { $in: linkedIds.length ? linkedIds : ['__none__'] };
  if (search) serverQuery.serverName = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const gameServers = await ServerInfo.find(serverQuery).select('serverId serverName wallpaper serverType javaIP').sort({ serverName: 1 }).skip(available ? skip : 0).limit(available ? limit : 100).lean();
  const ids = gameServers.map(server => String(server.serverId));
  const instances = ids.length ? await PluginInstance.find({ serverId: { $in: ids }, revokedAt: null }).select('serverId serverName lastSeenAt status').sort({ lastSeenAt: -1 }).lean() : [];
  const pluginByServer = new Map();
  for (const instance of instances) if (!pluginByServer.has(String(instance.serverId))) pluginByServer.set(String(instance.serverId), instance);
  const identities = accountId ? await MinecraftIdentity.find({ accountId, active: true }).select('uuid username accountType').lean() : [];
  const identityById = new Map(identities.map(identity => [String(identity._id), identity]));
  const linksByServer = new Map();
  for (const link of linked) { const key = String(link.serverId); if (!linksByServer.has(key)) linksByServer.set(key, []); linksByServer.get(key).push(link); }
  const usernames = [...new Set([...identities, ...legacy].map(identity => String(identity.username || '').trim()).filter(Boolean))];
  return Promise.all(gameServers.map(async gameServer => {
    const serverId = String(gameServer.serverId);
    const instance = pluginByServer.get(serverId);
    const serverLinks = linksByServer.get(serverId) || [];
    const scopedStats = await Promise.all(serverLinks.map(async link => {
      const identity = identityById.get(String(link.identityId));
      return identity ? measuredPlayerStats(serverId, identity.uuid) : null;
    }));
    const stats = scopedStats.filter(Boolean).reduce((sum, value) => ({ joins: sum.joins + value.joins, leaves: sum.leaves + value.leaves, sessionSeconds: sum.sessionSeconds + value.sessionSeconds, observedEvents: sum.observedEvents + value.observedEvents }), { joins: 0, leaves: 0, sessionSeconds: 0, observedEvents: 0 });
    const online = Boolean(instance?.status === 'online' && instance.lastSeenAt && new Date(instance.lastSeenAt).getTime() >= Date.now() - 90 * 1000);
    const legacyIdentity = legacy.find(identity => String(identity.serverId) === serverId);
    return { id: serverId, name: String(gameServer.serverName || instance?.serverName || 'Minecraft server'), iconUrl: gameServer.wallpaper || null, serverType: gameServer.serverType || 'java', pluginRegistered: Boolean(instance), canClaim: Boolean(instance), canAutoLink: Boolean(instance && !account?.linkingDisabled && identities.some(identity => identity.accountType === 'online')), pluginOnline: online, pluginLastSeenAt: instance?.lastSeenAt || null, linked: serverLinks.length > 0 || Boolean(legacyIdentity), linkSource: serverLinks[0]?.linkSource || (legacyIdentity ? 'legacy_migration' : null), autoMatched: serverLinks[0]?.linkSource === 'online_uuid_match', username: legacyIdentity?.username || usernames[0] || null, stats };
  }));
}

async function ensureGlobalPlayerAccount(discordUserId) {
  const userId = String(discordUserId);
  let account = await PlayerAccount.findOne({ discordUserId: userId });
  if (account) return account;
  const legacy = await PlayerIdentity.find({ discordUserId: userId }).sort({ lastSeenAt: -1 }).limit(20).lean();
  if (!legacy.length) return null;
  account = await PlayerAccount.findOneAndUpdate({ discordUserId: userId }, { $setOnInsert: { discordUserId: userId } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  for (const item of legacy) {
    const identity = await MinecraftIdentity.findOneAndUpdate(
      { accountId: account._id, uuid: item.uuid },
      { $set: { username: item.username, lastSeenAt: item.lastSeenAt || new Date(), active: true }, $setOnInsert: { accountId: account._id, uuid: item.uuid, accountType: 'unknown', verificationLevel: 'server_scoped', verifiedAt: item.linkedAt || new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    await PlayerServerLink.findOneAndUpdate(
      { accountId: account._id, identityId: identity._id, serverId: item.serverId },
      { $set: { lastSeenAt: item.lastSeenAt || new Date(), privacy: item.privacy || {} }, $setOnInsert: { accountId: account._id, identityId: identity._id, serverId: item.serverId, instanceId: 'legacy', firstSeenAt: item.linkedAt || new Date(), linkSource: 'legacy_migration' } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    if (!account.primaryIdentityId) account.primaryIdentityId = identity._id;
  }
  await account.save();
  await PlayerCardSettings.updateOne({ accountId: account._id }, { $setOnInsert: { accountId: account._id } }, { upsert: true });
  return account;
}

app.get('/api/player/servers', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const accountRecord = await ensureGlobalPlayerAccount(req.user.id);
  const account = accountRecord ? accountRecord.toObject ? accountRecord.toObject() : accountRecord : null;
  const servers = await getPlayerServersFast(req.user.id, account, { available: false });
  res.set('Cache-Control', 'private, no-store');
  res.json({ success: true, servers, discovery: 'linked-only' });
});

app.get('/api/player/servers/available', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const accountRecord = await ensureGlobalPlayerAccount(req.user.id);
  const account = accountRecord ? accountRecord.toObject ? accountRecord.toObject() : accountRecord : null;
  const servers = await getPlayerServersFast(req.user.id, account, { available: true, search: req.query.search, limit: req.query.limit, skip: req.query.skip });
  res.set('Cache-Control', 'private, no-store');
  res.json({ success: true, servers, limit: Math.min(50, Math.max(1, Number(req.query.limit) || 24)), skip: Math.max(0, Number(req.query.skip) || 0) });
});

app.get('/api/player/achievements', isAuthenticated, requireDatabaseReady, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const serverId = String(req.query.serverId || '').trim();
  if (!/^\d{5,25}$/.test(serverId)) return res.status(400).json({ success: false, error: 'invalid_player_server' });
  const accountRecord = await ensureGlobalPlayerAccount(req.user.id);
  const account = accountRecord ? accountRecord.toObject ? accountRecord.toObject() : accountRecord : null;
  if (!account) return res.json({ success: true, serverId, achievements: [], configuredCount: 0 });
  const links = await PlayerServerLink.find({ accountId: account._id, serverId }).select('identityId').lean();
  if (!links.length) return res.json({ success: true, serverId, achievements: [], configuredCount: 0 });
  const identities = await MinecraftIdentity.find({ _id: { $in: links.map(link => link.identityId) }, accountId: account._id, active: true }).select('uuid').lean();
  const uuids = [...new Set(identities.map(identity => String(identity.uuid).toLowerCase()))];
  if (!uuids.length) {
    const config = await ServerAchievementConfig.findOne({ serverId }).select('achievements').lean();
    return res.json({ success: true, serverId, achievements: [], configuredCount: config?.achievements?.length || 0 });
  }
  const [config, awards] = await Promise.all([
    ServerAchievementConfig.findOne({ serverId }).lean(),
    ServerAchievementAward.find({ serverId, uuid: { $in: uuids } }).sort({ awardedAt: -1 }).lean(),
  ]);
  const definitions = new Map((config?.achievements || []).map(item => [item.id, item]));
  const seenAchievementIds = new Set();
  const achievements = awards.flatMap(award => {
    const definition = definitions.get(award.achievementId);
    if (!definition || seenAchievementIds.has(definition.id)) return [];
    seenAchievementIds.add(definition.id);
    return [{ id: definition.id, title: definition.title, icon: definition.icon, awardedAt: award.awardedAt }];
  });
  res.json({ success: true, serverId, achievements, configuredCount: config?.achievements?.length || 0 });
});

app.get('/api/guilds/:guildId/player-achievements', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const [config, plugin] = await Promise.all([
    ServerAchievementConfig.findOne({ serverId: req.params.guildId }).lean(),
    PluginInstance.findOne({ serverId: req.params.guildId, revokedAt: null }).sort({ lastSeenAt: -1 }).select('status lastSeenAt serverName').lean(),
  ]);
  res.json({
    success: true,
    serverId: req.params.guildId,
    serverName: req.managedGuild?.name || plugin?.serverName || req.params.guildId,
    achievements: config?.achievements || [],
    limit: SERVER_ACHIEVEMENT_LIMIT,
    iconSize: SERVER_ACHIEVEMENT_ICON_SIZE,
    triggers: Object.entries(SERVER_ACHIEVEMENT_TRIGGERS).map(([id, trigger]) => ({ id, label: trigger.label, min: trigger.min, max: trigger.max, unit: trigger.unit })),
    icons: SERVER_ACHIEVEMENT_ICONS,
    pluginRegistered: Boolean(plugin),
  });
});

app.put('/api/guilds/:guildId/player-achievements', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const serverId = String(req.params.guildId);
  const existing = await ServerAchievementConfig.findOne({ serverId }).lean();
  let achievements;
  try {
    const submittedAchievements = Array.isArray(req.body?.achievements)
      ? await Promise.all(req.body.achievements.map(async item => item && typeof item === 'object' && !Array.isArray(item)
        ? { ...item, icon: await normalizeServerAchievementIcon(item.icon) }
        : item))
      : req.body?.achievements;
    achievements = normalizeServerAchievementDefinitions(submittedAchievements, existing?.achievements || []);
  } catch (error) {
    const messages = {
      achievements_must_be_array: 'Achievements must be provided as a list.',
      achievement_limit_exceeded: `A server can have up to ${SERVER_ACHIEVEMENT_LIMIT} achievements.`,
      invalid_achievement: 'One of the achievements is invalid.',
      invalid_achievement_trigger: 'Choose a supported achievement trigger.',
      achievement_text_required: 'Each achievement needs a title and description.',
      invalid_achievement_icon: 'Choose a built-in icon or upload a valid PNG, JPG, or WebP image.',
      achievement_icon_dimensions: `Custom icons must be exactly ${SERVER_ACHIEVEMENT_ICON_SIZE} × ${SERVER_ACHIEVEMENT_ICON_SIZE} pixels.`,
      achievement_icon_too_large: 'The custom icon must be 1 MB or smaller.',
      invalid_achievement_goal: 'The target is outside the supported range for this trigger.',
      duplicate_achievement_id: 'Achievement identifiers must be unique.',
    };
    return res.status(400).json({ success: false, error: error.message, message: messages[error.message] || 'The achievement settings are invalid.' });
  }
  const config = await ServerAchievementConfig.findOneAndUpdate(
    { serverId },
    { $set: { achievements }, $setOnInsert: { serverId } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  await ServerAchievementAward.deleteMany({ serverId, achievementId: { $nin: achievements.map(item => item.id) } });
  res.json({ success: true, achievements: config.achievements, limit: SERVER_ACHIEVEMENT_LIMIT });
});

app.get('/api/player/account', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const accountRecord = await ensureGlobalPlayerAccount(req.user.id);
  const account = accountRecord ? accountRecord.toObject ? accountRecord.toObject() : accountRecord : null;
  if (!account) return res.json({ success: true, account: null, identities: [], card: null });
  const [identities, links, card] = await Promise.all([
    MinecraftIdentity.find({ accountId: account._id, active: true }).sort({ lastSeenAt: -1 }).lean(),
    PlayerServerLink.find({ accountId: account._id }).sort({ lastSeenAt: -1 }).lean(),
    PlayerCardSettings.findOne({ accountId: account._id }).lean(),
  ]);
  const identityById = new Map(identities.map(identity => [String(identity._id), identity]));
  const scopedLinks = await Promise.all(links.map(async link => {
    const identity = identityById.get(String(link.identityId));
    if (!identity) return null;
    return { id: link._id, serverId: link.serverId, instanceId: link.instanceId, firstSeenAt: link.firstSeenAt, lastSeenAt: link.lastSeenAt, privacy: link.privacy, identity: { id: identity._id, uuid: identity.uuid, username: identity.username, accountType: identity.accountType, verificationLevel: identity.verificationLevel }, stats: await measuredPlayerStats(link.serverId, identity.uuid) };
  }));
  const validLinks = scopedLinks.filter(Boolean);
  const globalStats = validLinks.reduce((total, link) => ({ joins: total.joins + link.stats.joins, leaves: total.leaves + link.stats.leaves, sessionSeconds: total.sessionSeconds + link.stats.sessionSeconds, observedEvents: total.observedEvents + link.stats.observedEvents, servers: total.servers + 1 }), { joins: 0, leaves: 0, sessionSeconds: 0, observedEvents: 0, servers: 0 });
  res.json({ success: true, account: { id: account._id, discordUserId: account.discordUserId, primaryIdentityId: account.primaryIdentityId, publicEnabled: account.publicEnabled, globalPrivacy: account.globalPrivacy, createdAt: account.createdAt }, identities, links: validLinks, globalStats, card });
});

app.patch('/api/player/account/privacy', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const input = req.body?.privacy && typeof req.body.privacy === 'object' ? req.body.privacy : {};
  const update = {};
  for (const key of ['showUsername', 'showStats', 'showServers', 'showAchievements']) if (typeof input[key] === 'boolean') update[`globalPrivacy.${key}`] = input[key];
  if (!Object.keys(update).length) return res.status(400).json({ success: false, error: 'privacy_update_required' });
  const account = await PlayerAccount.findOneAndUpdate({ discordUserId: String(req.user.id) }, { $set: update }, { new: true }).lean();
  if (!account) return res.status(404).json({ success: false, error: 'player_account_not_found' });
  res.json({ success: true, globalPrivacy: account.globalPrivacy });
});

app.patch('/api/player/card', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const account = await PlayerAccount.findOne({ discordUserId: String(req.user.id) }).lean();
  if (!account) return res.status(404).json({ success: false, error: 'player_account_not_found' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const update = {};
  if (['darkmode', 'glass', 'minimal', 'minecraft'].includes(String(body.template))) update.template = String(body.template);
  if (/^#[0-9a-fA-F]{6}$/.test(String(body.accentColor || ''))) update.accentColor = String(body.accentColor);
  if (typeof body.bio === 'string') update.bio = body.bio.trim().slice(0, 240);
  if (typeof body.publicEnabled === 'boolean') update.publicEnabled = body.publicEnabled;
  if (body.fields && typeof body.fields === 'object') for (const key of ['showDiscord', 'showMinecraft', 'showGlobalStats', 'showServerStats', 'showAchievements']) if (typeof body.fields[key] === 'boolean') update[`fields.${key}`] = body.fields[key];
  const slotValues = new Set(['playtime', 'sessions', 'active_days', 'achievements', 'servers', 'account_age', 'first_seen', 'last_seen', 'bio', 'blank']);
  if (body.lowerSlots && typeof body.lowerSlots === 'object') {
    for (const key of ['slot1', 'slot2', 'slot3']) {
      if (slotValues.has(String(body.lowerSlots[key]))) update[`lowerSlots.${key}`] = String(body.lowerSlots[key]);
    }
  }
  const card = await PlayerCardSettings.findOneAndUpdate({ accountId: account._id }, { $set: update, $setOnInsert: { accountId: account._id } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  res.json({ success: true, card });
});

app.get('/api/player/links', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const identities = await PlayerIdentity.find({ discordUserId: String(req.user.id) }).sort({ lastSeenAt: -1 }).limit(20).lean();
  const players = await Promise.all(identities.map(async identity => {
    const events = await TelemetryEvent.find({ serverId: identity.serverId, 'data.uuid': identity.uuid, type: { $in: ['player_join', 'player_leave'] } }).sort({ occurredAt: -1 }).limit(2000).lean();
    const joins = events.filter(event => event.type === 'player_join').length;
    const leaves = events.filter(event => event.type === 'player_leave').length;
    const sessionSeconds = events.reduce((sum, event) => sum + (event.type === 'player_leave' && Number.isFinite(Number(event.data?.sessionSeconds)) ? Math.max(0, Number(event.data.sessionSeconds)) : 0), 0);
    return { id: identity._id, serverId: identity.serverId, uuid: identity.uuid, username: identity.username, linkedAt: identity.linkedAt, lastSeenAt: identity.lastSeenAt, privacy: identity.privacy, stats: { joins, leaves, sessionSeconds, observedEvents: events.length } };
  }));
  res.json({ success: true, players });
});

app.post('/api/player/links/claim', isAuthenticated, requireDatabaseReady, rateLimit({ windowMs: 10 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
  const serverId = String(req.body?.serverId || '').trim();
  const accountRecord = await ensureGlobalPlayerAccount(req.user.id);
  const account = accountRecord ? accountRecord.toObject ? accountRecord.toObject() : accountRecord : null;
  const selectedServer = (await getPlayerServersFast(req.user.id, account, { available: true, serverId: serverId, limit: 1 })).find(server => server.id === serverId);
  if (!selectedServer) return res.status(404).json({ success: false, error: 'server_not_eligible', message: 'Choose a Minecraft server shown in your Player page. It must have the ProMcBot plugin and a verified or observed player presence.' });
  if (!selectedServer.canClaim) return res.status(409).json({ success: false, error: 'plugin_not_registered', message: 'This saved Minecraft server has no active ProMcBot plugin registration yet.' });
  if (account?.linkingDisabled) {
    await PlayerAccount.updateOne({ _id: account._id }, { $set: { linkingDisabled: false } });
    account.linkingDisabled = false;
  }
  const code = crypto.randomBytes(6).toString('hex').toUpperCase();
  const now = new Date();
  await PlayerLinkClaim.updateMany({ discordUserId: String(req.user.id), serverId, status: 'pending' }, { $set: { status: 'expired' } });
  const claim = await PlayerLinkClaim.create({
    discordUserId: String(req.user.id),
    serverId,
    codeHash: hashToken(code),
    codeExpiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  });
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.status(201).json({ success: true, claimId: String(claim._id), status: claim.status, serverId, serverName: selectedServer.name, code, expiresAt: claim.codeExpiresAt.toISOString(), command: `/promcbot link ${code}` });
});

const PLAYER_CLAIM_PROCESSING_RECOVERY_MS = 90 * 1000;
async function reconcilePlayerClaim(claim) {
  if (claim.status === 'processing') {
    const account = await PlayerAccount.findOne({ discordUserId: String(claim.discordUserId), linkingDisabled: { $ne: true } }).select('_id').lean();
    const linkExists = account && await PlayerServerLink.exists({ accountId: account._id, serverId: String(claim.serverId) });
    if (linkExists) {
      const consumedAt = new Date();
      const updated = await PlayerLinkClaim.findOneAndUpdate({ _id: claim._id, status: 'processing' }, { $set: { status: 'consumed', consumedAt } }, { new: true }).lean();
      if (updated) return updated;
      return (await PlayerLinkClaim.findById(claim._id).lean()) || claim;
    }
    const lastUpdate = new Date(claim.updatedAt || claim.createdAt || 0).getTime();
    if (Date.now() - lastUpdate >= PLAYER_CLAIM_PROCESSING_RECOVERY_MS) {
      const nextStatus = new Date(claim.codeExpiresAt || claim.expiresAt).getTime() <= Date.now() ? 'expired' : 'pending';
      const filter = { _id: claim._id, status: 'processing' };
      if (claim.updatedAt) filter.updatedAt = claim.updatedAt;
      const updated = await PlayerLinkClaim.findOneAndUpdate(filter, { $set: { status: nextStatus } }, { new: true }).lean();
      if (updated) return updated;
      return (await PlayerLinkClaim.findById(claim._id).lean()) || claim;
    }
  }
  if (claim.status === 'pending' && new Date(claim.codeExpiresAt || claim.expiresAt).getTime() <= Date.now()) {
    const updated = await PlayerLinkClaim.findOneAndUpdate({ _id: claim._id, status: 'pending' }, { $set: { status: 'expired' } }, { new: true }).lean();
    return updated || { ...claim, status: 'expired' };
  }
  return claim;
}

app.get('/api/player/links/claim', isAuthenticated, requireDatabaseReady, async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  const serverId = String(req.query.serverId || '').trim();
  if (!serverId) return res.status(400).json({ success: false, error: 'server_id_required' });
  const recentSince = new Date(Date.now() - 15 * 60 * 1000);
  let claim = await PlayerLinkClaim.findOne({ discordUserId: String(req.user.id), serverId, createdAt: { $gte: recentSince } }).sort({ createdAt: -1 }).lean();
  if (!claim) return res.status(404).json({ success: false, error: 'player_claim_not_found' });
  claim = await reconcilePlayerClaim(claim);
  res.json({ success: true, claimId: String(claim._id), status: claim.status, processingAttempts: claim.processingAttempts || 0, rejectionReason: claim.rejectionReason || null, serverId: claim.serverId, expiresAt: claim.codeExpiresAt || claim.expiresAt, consumedAt: claim.consumedAt || null });
});

app.get('/api/player/links/claim/:id', isAuthenticated, requireDatabaseReady, async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, error: 'invalid_player_claim' });
  let claim = await PlayerLinkClaim.findOne({ _id: req.params.id, discordUserId: String(req.user.id) }).lean();
  if (!claim) return res.status(404).json({ success: false, error: 'player_claim_not_found' });
  claim = await reconcilePlayerClaim(claim);
  res.json({ success: true, claimId: String(claim._id), status: claim.status, processingAttempts: claim.processingAttempts || 0, rejectionReason: claim.rejectionReason || null, serverId: claim.serverId, expiresAt: claim.codeExpiresAt || claim.expiresAt, consumedAt: claim.consumedAt || null });
});

app.delete('/api/player/links/claim/:id', isAuthenticated, requireDatabaseReady, async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, error: 'invalid_player_claim' });
  const owner = String(req.user.id);
  let claim = await PlayerLinkClaim.findOne({ _id: req.params.id, discordUserId: owner }).lean();
  if (!claim) return res.status(404).json({ success: false, error: 'player_claim_not_found' });
  claim = await reconcilePlayerClaim(claim);
  if (claim.status === 'cancelled') return res.json({ success: true, claimId: String(claim._id), serverId: claim.serverId, status: 'cancelled' });
  if (claim.status !== 'pending') return res.status(409).json({ success: false, error: 'player_claim_not_pending', status: claim.status });
  if (new Date(claim.codeExpiresAt || claim.expiresAt).getTime() <= Date.now()) {
    await PlayerLinkClaim.updateOne({ _id: claim._id, discordUserId: owner, status: 'pending' }, { $set: { status: 'expired' } });
    return res.status(409).json({ success: false, error: 'player_claim_not_pending', status: 'expired' });
  }
  const cancelled = await PlayerLinkClaim.findOneAndUpdate(
    { _id: claim._id, discordUserId: owner, status: 'pending', $or: [{ codeExpiresAt: { $gt: new Date() } }, { codeExpiresAt: null, expiresAt: { $gt: new Date() } }] },
    { $set: { status: 'cancelled' } },
    { new: true },
  ).lean();
  if (!cancelled) return res.status(409).json({ success: false, error: 'player_claim_not_pending', status: 'consumed_or_expired' });
  res.json({ success: true, claimId: String(cancelled._id), serverId: cancelled.serverId, status: cancelled.status });
});

app.patch('/api/player/links/:id/privacy', isAuthenticated, requireDatabaseReady, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, error: 'invalid_player_identity' });
  const privacy = req.body?.privacy && typeof req.body.privacy === 'object' ? req.body.privacy : {};
  const update = {};
  for (const key of ['showUsername', 'showStats', 'showServer']) if (typeof privacy[key] === 'boolean') update[`privacy.${key}`] = privacy[key];
  if (!Object.keys(update).length) return res.status(400).json({ success: false, error: 'privacy_update_required' });
  const identity = await PlayerIdentity.findOneAndUpdate({ _id: req.params.id, discordUserId: String(req.user.id) }, { $set: update }, { new: true }).lean();
  if (!identity) return res.status(404).json({ success: false, error: 'player_identity_not_found' });
  res.json({ success: true, privacy: identity.privacy });
});

app.delete('/api/player/links/:id', isAuthenticated, requireDatabaseReady, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, error: 'invalid_player_identity' });
  const result = await PlayerIdentity.deleteOne({ _id: req.params.id, discordUserId: String(req.user.id) });
  if (!result.deletedCount) return res.status(404).json({ success: false, error: 'player_identity_not_found' });
  res.json({ success: true });
});

app.delete('/api/player/servers/:serverId/link', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const serverId = String(req.params.serverId || '').trim();
  if (!serverId || serverId.length > 128) return res.status(400).json({ success: false, error: 'invalid_player_server' });
  const account = await PlayerAccount.findOne({ discordUserId: String(req.user.id) }).select('_id').lean();
  if (!account) return res.status(404).json({ success: false, error: 'player_account_not_found' });
  const links = await PlayerServerLink.find({ accountId: account._id, serverId }).select('identityId').lean();
  if (!links.length) return res.status(404).json({ success: false, error: 'player_server_link_not_found' });
  await PlayerAccount.updateOne({ _id: account._id }, { $addToSet: { excludedServerIds: serverId } });
  await PlayerLinkClaim.updateMany({ discordUserId: String(req.user.id), serverId, status: 'pending' }, { $set: { status: 'cancelled' } });
  await PlayerServerLink.deleteMany({ accountId: account._id, serverId });
  const identityIds = links.map(link => link.identityId);
  const identities = await MinecraftIdentity.find({ _id: { $in: identityIds }, accountId: account._id }).select('uuid').lean();
  const uuids = identities.map(identity => identity.uuid);
  if (uuids.length) await PlayerIdentity.deleteMany({ discordUserId: String(req.user.id), serverId, uuid: { $in: uuids } });
  res.json({ success: true, serverId, unlinked: true });
});

app.delete('/api/player/account/link', isAuthenticated, requireDatabaseReady, async (req, res) => {
  const discordUserId = String(req.user.id);
  const account = await PlayerAccount.findOneAndUpdate(
    { discordUserId },
    { $set: { linkingDisabled: true, primaryIdentityId: null, excludedServerIds: [] }, $setOnInsert: { discordUserId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).select('_id').lean();
  await PlayerLinkClaim.updateMany({ discordUserId, status: { $in: ['pending', 'processing'] } }, { $set: { status: 'cancelled' } });
  await Promise.all([
    PlayerServerLink.deleteMany({ accountId: account._id }),
    MinecraftIdentity.deleteMany({ accountId: account._id }),
    PlayerIdentity.deleteMany({ discordUserId }),
    PlayerCardSettings.deleteOne({ accountId: account._id }),
  ]);
  res.json({ success: true, unlinked: true });
});

// Dashboard Protected Pages
app.get('/dashboard', isAuthenticated, (req, res) => { res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0'); res.sendFile(path.join(dashDir, 'dashboard.html')); });
app.get('/myservers', isAuthenticated, (req, res) => { res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0'); res.sendFile(path.join(dashDir, 'pages', 'servers.html')); });
app.get('/servers', isAuthenticated, (req, res) => res.redirect(302, '/myservers'));
app.get('/intelligence', isAuthenticated, (req, res) => res.redirect(302, '/myservers'));
app.get('/onboarding', isAuthenticated, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'onboarding.html')));
app.get('/player', isAuthenticated, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'player.html')));
app.get('/player/achievements', isAuthenticated, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'achievements.html')));
app.get('/actions', isAuthenticated, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'actions.html')));
app.get('/smart-actions', isAuthenticated, (req, res) => res.sendFile(path.join(dashDir, 'pages', 'smart-actions.html')));
app.get('/premium', isAuthenticated, (req, res) => res.redirect(302, '/myservers'));

// Dynamic Server Pages
const serverPages = ['overview', 'settings', 'moderation', 'roles', 'logs', 'modules', 'welcome', 'premium', 'configuration', 'intelligence', 'actions', 'smart-actions', 'player-achievements', 'network-roles', 'presets'];
serverPages.forEach(page => {
  const serveServerPage = (req, res) => {
    const filePath = path.join(dashDir, 'pages', `${page}.html`);
    if (fs.existsSync(filePath)) return res.sendFile(filePath);
    return res.status(404).sendFile(path.join(dashDir, '404', '404.html'));
  };
  const pageGuard = page === 'network-roles' || page === 'premium' || page === 'player-achievements' || page === 'presets' ? requireGuildManager : requireGuildAccess;
  app.get(`/myservers/:guildId/${page}`, isAuthenticated, pageGuard, serveServerPage);
  app.get(`/servers/:guildId/${page}`, isAuthenticated, requireGuildManager, (req, res) => res.redirect(302, `/myservers/${encodeURIComponent(req.params.guildId)}/${page}`));
});

// Shared Assets
app.get('/shared.css', (req, res) => { res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0'); res.sendFile(path.join(dashDir, 'shared.css')); });
app.get('/shared.js', (req, res) => { res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0'); res.sendFile(path.join(dashDir, 'shared.js')); });

// ── Platform activation and intelligence ───────────────────────────────
app.get('/api/guilds/:guildId/activation', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const botClient = getBotClient();
    const managedGuild = req.managedGuild || botClient?.guilds?.cache?.get(guildId) || null;
    const botConnected = req.botMembership?.state === 'installed';
    const now = Date.now();
    let plugin = null;
    let telemetry24h = 0;
    let playerEvents24h = 0;
    let telemetry14d = 0;
    const databaseReady = mongoose.connection.readyState === 1;
    if (databaseReady) {
      [plugin, telemetry24h, playerEvents24h, telemetry14d] = await Promise.all([
        PluginInstance.findOne({ serverId: guildId }).sort({ lastSeenAt: -1 }).lean(),
        TelemetryEvent.countDocuments({ serverId: guildId, occurredAt: { $gte: new Date(now - 24 * 60 * 60 * 1000) } }),
        TelemetryEvent.countDocuments({ serverId: guildId, type: { $in: ['player_join', 'player_leave'] }, occurredAt: { $gte: new Date(now - 24 * 60 * 60 * 1000) } }),
        TelemetryEvent.countDocuments({ serverId: guildId, occurredAt: { $gte: new Date(now - 14 * 24 * 60 * 60 * 1000) } }),
      ]);
    }
    const databaseNote = databaseReady ? '' : 'MongoDB is not connected; database-backed evidence is waiting and no metric is inferred.';
    const pluginHeartbeatRecent = Boolean(plugin?.status === 'online' && plugin?.lastSeenAt && new Date(plugin.lastSeenAt).getTime() >= now - PLUGIN_FRESHNESS_MS);
    // Heartbeat is a real telemetry event. Use it as the initial connection
    // evidence, while keeping player activity and intelligence thresholds strict.
    const telemetryActive = telemetry24h > 0 || pluginHeartbeatRecent;
    const comparisonWindowReady = telemetry14d >= 20;
    const intelligenceActive = telemetry24h >= 10 && comparisonWindowReady;
    const steps = [
      { key: 'account_authenticated', label: 'Dashboard account authenticated', complete: !!req.user, evidence: req.user ? 'Authenticated session is present.' : 'No authenticated session.' },
      { key: 'discord_runtime_connected', label: 'Discord runtime connected', complete: botConnected, evidence: botConnected ? 'Bot runtime can see this guild.' : 'Bot runtime cannot currently see this guild.' },
      { key: 'minecraft_plugin_provisioned', label: 'Minecraft plugin provisioned', complete: !!plugin, evidence: plugin?.instanceId ? `Instance ${plugin.instanceId} is registered.` : databaseNote || 'No registered plugin instance.' },
      { key: 'plugin_heartbeat_recent', label: 'Minecraft heartbeat is recent', complete: pluginHeartbeatRecent, evidence: plugin?.lastSeenAt ? `Last heartbeat: ${new Date(plugin.lastSeenAt).toISOString()}.` : databaseNote || 'No plugin heartbeat recorded.' },
      { key: 'telemetry_received', label: 'Telemetry received', complete: telemetryActive, evidence: databaseNote || (telemetry24h > 0 ? `${telemetry24h} telemetry event(s) recorded in the last 24 hours.` : pluginHeartbeatRecent ? 'A recent heartbeat was accepted; detailed player telemetry is still waiting.' : 'No telemetry event recorded in the last 24 hours.') },
      { key: 'player_activity_observed', label: 'Player activity observed', complete: playerEvents24h > 0, evidence: databaseNote || `${playerEvents24h} join/leave event(s) recorded in the last 24 hours.` },
      { key: 'comparison_window_ready', label: 'Comparison window ready', complete: comparisonWindowReady, evidence: databaseNote || `${telemetry14d} event(s) recorded in the last 14 days; at least 20 are required.` },
      { key: 'server_intelligence_active', label: 'Server intelligence active', complete: intelligenceActive, evidence: databaseNote || (intelligenceActive ? 'Both recent sample and comparison window thresholds are met.' : 'Recent and comparison-window thresholds are not both met.') },
    ];
    const completed = steps.filter(step => step.complete).length;
    const progress = Math.round((completed / steps.length) * 100);
    const nextStep = steps.find(step => !step.complete);
    res.json({ success: true, degraded: !databaseReady, progress, completed, steps, evidence: { telemetry24h, playerEvents24h, telemetry14d, lastPluginSeenAt: plugin?.lastSeenAt || null, instanceId: plugin?.instanceId || null }, server: { id: guildId, name: managedGuild?.name || plugin?.serverName || guildId, icon: managedGuild?.icon || null }, nextValue: nextStep ? `Next: ${nextStep.label}. ${nextStep.evidence}` : 'Server intelligence is active.' });
  } catch (error) { res.status(500).json({ success: false, error: 'activation_status_failed' }); }
});

app.post('/api/guilds/:guildId/connection-test', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  const guildId = req.params.guildId;
  try {
    const [plugin, serverInfo, settings] = await Promise.all([
      PluginInstance.findOne({ serverId: guildId, revokedAt: null }).sort({ lastSeenAt: -1 }).lean(),
      ServerInfo.findOne({ serverId: guildId }).lean(),
      GuildSettings.findOne({ guildId }).lean(),
    ]);
    const now = Date.now();
    const recentHeartbeat = Boolean(plugin?.status === 'online' && plugin?.lastSeenAt && new Date(plugin.lastSeenAt).getTime() >= now - PLUGIN_FRESHNESS_MS);
    if (recentHeartbeat) return res.json({ success: true, source: 'plugin_heartbeat', status: 'connected', message: 'The ProMcBot plugin sent a recent heartbeat.', instanceId: plugin.instanceId, lastSeenAt: plugin.lastSeenAt, onlinePlayers: plugin.lastOnlinePlayers ?? null });

    const normalized = normalizeMinecraftSettings({ mcIp: settings?.mcIp || serverInfo?.javaIP || '', mcPort: serverInfo?.javaPort || 25565 });
    if (!normalized.ok || !normalized.settings.mcIp) {
      return res.status(400).json({ success: false, error: 'minecraft_connection_not_configured', message: 'Save a valid Minecraft server address or install the ProMcBot plugin first.' });
    }
    const host = normalized.settings.mcIp.replace(/^\[|\]$/g, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`https://api.mcstatus.io/v2/status/java/${encodeURIComponent(host)}:${normalized.settings.mcPort}`, { signal: controller.signal, headers: { Accept: 'application/json' } });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) return res.status(502).json({ success: false, error: 'minecraft_status_provider_failed', message: 'The Minecraft status provider could not verify this address.' });
      return res.json({ success: true, source: 'minecraft_status', status: payload.online ? 'connected' : 'offline', online: payload.online === true, host: normalized.settings.mcIp, port: normalized.settings.mcPort, players: Number.isFinite(payload.players?.online) ? payload.players.online : null, version: payload.version?.name_clean || payload.version?.name || null, message: payload.online ? 'The Minecraft server responded.' : 'The address is valid, but the Minecraft server is offline.' });
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    const message = error?.name === 'AbortError' ? 'The connection test timed out.' : 'The connection test could not be completed.';
    res.status(502).json({ success: false, error: 'minecraft_connection_test_failed', message });
  }
});

app.get('/api/guilds/:guildId/players', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    const entitlement = await getForGuild(req.params.guildId);
    const events = await TelemetryEvent.find({ serverId: req.params.guildId, occurredAt: { $gte: new Date(Date.now() - entitlement.historyDays * 24 * 60 * 60 * 1000), $lt: new Date() }, type: { $in: ['player_join', 'player_leave'] } }).sort({ occurredAt: -1 }).limit(25000).lean();
    res.json({ success: true, entitlement: { plan: entitlement.plan, historyDays: entitlement.historyDays }, players: analyzePlayers(events), source: 'telemetry' });
  } catch (error) { res.status(500).json({ success: false, error: 'player_intelligence_failed' }); }
});

app.get('/api/guilds/:guildId/retention', isAuthenticated, requireGuildAccess, async (req, res) => {
  const entitlement = await getForGuild(req.params.guildId);
  if (!hasFeature(entitlement, 'retention.advanced')) return res.status(402).json({ success: false, error: 'feature_requires_pro', feature: 'retention.advanced', requiredPlan: 'pro', message: 'Advanced retention analysis requires Pro. Basic player activity remains available.' });
  const events = await TelemetryEvent.find({ serverId: req.params.guildId, occurredAt: { $gte: new Date(Date.now() - entitlement.historyDays * 24 * 60 * 60 * 1000), $lt: new Date() }, type: { $in: ['player_join', 'player_leave'] } }).sort({ occurredAt: -1 }).limit(50000).lean();
  res.json({ success: true, retention: analyzePlayers(events).retention, journey: analyzePlayers(events).journey, sample: analyzePlayers(events).sample });
});

app.get('/api/guilds/:guildId/network', isAuthenticated, requireGuildAccess, async (req, res) => {
  const entitlement = await getForGuild(req.params.guildId);
  if (!hasFeature(entitlement, 'network.intelligence')) return res.status(402).json({ success: false, error: 'feature_requires_ultimate', feature: 'network.intelligence', requiredPlan: 'ultimate', message: 'Network intelligence requires Ultimate. Server-level intelligence remains available.' });
  const networkId = String(req.query.networkId || '').trim().slice(0, 64) || null;
  const instanceQuery = { serverId: req.params.guildId, ...(networkId ? { networkId } : {}) };
  const instances = await PluginInstance.find(instanceQuery).lean();
  const instanceIds = instances.map(instance => instance.instanceId);
  const events = await TelemetryEvent.find({ serverId: req.params.guildId, ...(instanceIds.length ? { instanceId: { $in: instanceIds } } : { instanceId: '__none__' }), occurredAt: { $gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000), $lt: new Date() }, type: 'player_count' }).limit(50000).lean();
  res.json({ success: true, networkId, network: summarizeNetwork(instances, events), source: 'telemetry' });
});

app.get('/api/guilds/:guildId/network-dashboard', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const entitlement = await getForGuild(guildId);
    if (!hasFeature(entitlement, 'network.intelligence')) return res.status(402).json({ success: false, error: 'feature_requires_ultimate', requiredPlan: 'ultimate', message: 'The Network dashboard requires Ultimate. Server-level health remains available.' });
    const now = Date.now();
    const period = new Date().toISOString().slice(0, 7);
    const [instances, events, alerts, executions, report, usage] = await Promise.all([
      PluginInstance.find({ serverId: guildId, revokedAt: null }).sort({ lastSeenAt: -1 }).limit(200).lean(),
      TelemetryEvent.find({ serverId: guildId, occurredAt: { $gte: new Date(now - 14 * 24 * 60 * 60 * 1000), $lt: new Date() }, type: 'player_count' }).limit(50000).lean(),
      Notification.find({ guildId }).sort({ createdAt: -1 }).limit(50).lean(),
      AutomationExecution.find({ serverId: guildId }).sort({ executedAt: -1 }).limit(100).lean(),
      Report.findOne({ guildId, type: 'weekly_intelligence' }).sort({ generatedAt: -1 }).lean(),
      require('../bot/Models/UsageCounter').find({ guildId, period }).lean(),
    ]);
    const network = summarizeNetwork(instances, events);
    const limits = entitlement.limits || {};
    const usageByFeature = Object.fromEntries(usage.map(item => [item.feature, { used: item.used, limit: limits[item.feature] ?? null }]));
    res.json({ success: true, plan: entitlement.plan, period, network, instances: instances.map(instance => ({ instanceId: instance.instanceId, networkId: instance.networkId, serverName: instance.serverName, status: instance.status, lastSeenAt: instance.lastSeenAt, onlinePlayers: instance.lastOnlinePlayers ?? null })), alerts, automation: { executions }, report, usage: usageByFeature, limits });
  } catch (error) {
    res.status(500).json({ success: false, error: 'network_dashboard_failed' });
  }
});

app.get('/api/guilds/:guildId/network-roles', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  const roles = await NetworkRole.find({ guildId: req.params.guildId }).sort({ role: 1, userId: 1 }).lean();
  res.json({ success: true, roles });
});

app.put('/api/guilds/:guildId/network-roles/:userId', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  if (req.managedGuild?.owner !== true) return res.status(403).json({ success: false, error: 'discord_owner_required', message: 'Only the Discord server owner can manage Network roles.' });
  const userId = String(req.params.userId || '').trim();
  const role = String(req.body?.role || '').trim();
  const serverIds = Array.isArray(req.body?.serverIds) ? [...new Set(req.body.serverIds.map(value => String(value).trim()).filter(value => /^\d{5,25}$/.test(value)))].slice(0, 200) : [];
  if (!/^\d{5,25}$/.test(userId) || !['owner', 'network_admin', 'server_manager', 'moderator', 'viewer'].includes(role)) return res.status(400).json({ success: false, error: 'invalid_network_role' });
  const saved = await NetworkRole.findOneAndUpdate({ guildId: req.params.guildId, userId }, { $set: { role, serverIds, createdBy: req.user.id } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'network_role_updated', feature: 'network_permissions', result: 'success', source: 'dashboard', target: userId, metadata: { role, serverCount: serverIds.length } }).catch(() => null);
  res.json({ success: true, role: saved });
});

app.delete('/api/guilds/:guildId/network-roles/:userId', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  if (req.managedGuild?.owner !== true) return res.status(403).json({ success: false, error: 'discord_owner_required' });
  const userId = String(req.params.userId || '').trim();
  if (!/^\d{5,25}$/.test(userId)) return res.status(400).json({ success: false, error: 'invalid_network_role' });
  await NetworkRole.deleteOne({ guildId: req.params.guildId, userId });
  await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'network_role_deleted', feature: 'network_permissions', result: 'success', source: 'dashboard', target: userId }).catch(() => null);
  res.json({ success: true });
});

app.get('/api/guilds/:guildId/security-events', isAuthenticated, requireGuildAccess, async (req, res) => {
  const entitlement = await getForGuild(req.params.guildId);
  if (!hasFeature(entitlement, 'security.advanced')) return res.status(402).json({ success: false, error: 'feature_requires_ultimate', feature: 'security.advanced', requiredPlan: 'ultimate', message: 'Advanced security intelligence requires Ultimate.' });
  const events = await SecurityEvent.find({ guildId: req.params.guildId }).sort({ time: -1 }).limit(100).lean();
  res.json({ success: true, events });
});

app.get('/api/guilds/:guildId/reports/weekly', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    const entitlement = await getForGuild(req.params.guildId);
    const report = await generateWeeklyReport(req.params.guildId, entitlement.plan);
    res.json({ success: true, report, entitlement: { plan: entitlement.plan } });
  } catch (error) { res.status(500).json({ success: false, error: 'weekly_report_failed' }); }
});

app.get('/api/guilds/:guildId/action-center', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    const [intel, plugin, executions] = await Promise.all([
      TelemetryEvent.find({ serverId: req.params.guildId, occurredAt: { $gte: new Date(Date.now() - WINDOW_MS * 2), $lt: new Date() } }).sort({ occurredAt: -1 }).limit(10000).lean().then(summarizeTelemetry),
      PluginInstance.findOne({ serverId: req.params.guildId, revokedAt: null }).sort({ lastSeenAt: -1 }).lean(),
      AutomationExecution.find({ serverId: req.params.guildId }).sort({ executedAt: -1 }).limit(5).lean(),
    ]);
    const connected = isPluginFresh(plugin);
    if (connected) {
      await resolveOpenByDedupeKey(req.params.guildId, `action-center:${req.params.guildId}:server-offline`)
        .catch(error => console.error('[action center] failed to resolve recovered-server notification:', error.message));
    }
    const recommendations = [...intel.recommendations];
    if (!connected && plugin) {
      const ageSeconds = plugin.lastSeenAt ? Math.max(0, Math.round((Date.now() - new Date(plugin.lastSeenAt).getTime()) / 1000)) : null;
      const offlineMessage = `No fresh Minecraft heartbeat has been measured for ${ageSeconds === null ? 'an unknown period' : `${ageSeconds} seconds`}. The stored plugin status is not treated as connected until a heartbeat arrives within ${PLUGIN_FRESHNESS_MS / 1000} seconds.`;
      await createNotification({ guildId: req.params.guildId, type: 'server_offline', priority: 'high', title: 'Minecraft server is offline or unreachable', message: offlineMessage, source: 'action_center:freshness', action: '/intelligence', dedupeKey: `action-center:${req.params.guildId}:server-offline`, metadata: { resolutionStatus: 'open', evidence: { lastSeenAt: plugin.lastSeenAt || null, ageSeconds, freshnessSeconds: PLUGIN_FRESHNESS_MS / 1000 } } }).catch(error => console.error('[action center] failed to create stale-server notification:', error.message));
      recommendations.unshift({ what: 'Minecraft heartbeat is stale', severity: 'high', evidence: offlineMessage, why: 'The server cannot be considered connected without a recent signed heartbeat.', whyItMatters: 'Live player counts and activity are intentionally cleared while the connection is stale, so the dashboard does not present old data as current.', action: 'Start the Minecraft server and verify outbound internet access, then confirm the plugin endpoint and credentials. The status will recover automatically after the next accepted heartbeat.' });
    }
    const notifications = await listNotifications(req.params.guildId, 50);
    if (!recommendations.length && intel.confidence === 'insufficient') recommendations.push({
      what: 'Collect more measured evidence',
      severity: 'low',
      evidence: `Only ${intel.sample?.recentEvents || 0} recent and ${intel.sample?.previousEvents || 0} comparison events are available.`,
      why: 'The system should not invent a trend from a small sample.',
      action: 'Keep the plugin online, allow scheduled player-count snapshots, and have players join and leave before reviewing intelligence again.',
    });
    const notificationActions = notifications.filter(notification => !(notification.type === 'server_offline' && !connected)).map(notification => ({
      id: `notification-${notification._id}`,
      title: notification.title,
      severity: notification.priority || 'medium',
      priority: notification.priority || 'medium',
      evidence: notification.metadata?.evidence ? JSON.stringify(notification.metadata.evidence) : notification.message,
      whyItMatters: notification.message,
      recommendation: notification.action ? `Open ${notification.action} and follow the measured evidence.` : 'Review the measured evidence before taking action.',
      confidence: notification.metadata?.evidence?.confidence || 'measured',
      createdAt: notification.createdAt,
      status: notification.status,
      executable: false,
      action: { type: 'navigate', href: `/myservers/${encodeURIComponent(req.params.guildId)}${notification.action || '/actions'}`, label: 'Review evidence' },
    }));
    const actions = [...recommendations.map((recommendation, index) => ({
      id: `recommendation-${index}`,
      title: recommendation.what,
      severity: recommendation.severity || 'medium',
      priority: recommendation.priority || recommendation.severity || 'medium',
      evidence: recommendation.evidence || recommendation.why,
      whyItMatters: recommendation.whyItMatters || recommendation.why,
      recommendation: recommendation.action || 'Review the measured evidence before taking an intervention.',
      confidence: intel.confidence,
      createdAt: intel.generatedAt,
      status: 'open',
      executable: false,
      action: { type: 'navigate', href: `/myservers/${encodeURIComponent(req.params.guildId)}/smart-actions`, label: 'Configure a Smart Action' },
    })), ...notificationActions];
    res.json({
      success: true,
      issues: actions,
      evidence: { confidence: intel.confidence, sample: intel.sample, generatedAt: intel.generatedAt },
      server: { connected, lastSeenAt: plugin?.lastSeenAt || null, status: connected ? 'online' : plugin ? 'offline' : 'unknown' },
      recentExecutions: executions.map(item => ({ status: item.status, trigger: item.trigger, executedAt: item.executedAt, preset: item.preset || null })),
      message: actions.length ? null : 'No evidence-backed action is required right now.',
    });
  } catch (error) {
    console.error('[action center] failed:', error.message);
    res.status(500).json({ success: false, error: 'action_center_failed' });
  }
});

app.get('/api/guilds/:guildId/audit', isAuthenticated, requireGuildAccess, async (req, res) => {
  const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const limit = Math.min(50, Math.max(5, Number.parseInt(req.query.limit, 10) || 20));
  const filter = { guildId: req.params.guildId };
  for (const field of ['result', 'severity']) {
    const value = String(req.query[field] || '').trim();
    const valid = field === 'result' ? ['success', 'failure', 'denied'] : ['info', 'warning', 'critical'];
    if (valid.includes(value)) filter[field] = value;
  }
  const search = String(req.query.search || '').trim().slice(0, 80);
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['action', 'feature', 'source', 'target'].map(field => ({ [field]: { $regex: escaped, $options: 'i' } }));
  }
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ timestamp: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ success: true, logs: logs.map(log => ({ ...log, severity: log.severity || (log.result === 'failure' ? 'critical' : log.result === 'denied' ? 'warning' : 'info') })), pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } });
});

app.get('/api/guilds/:guildId/notifications', isAuthenticated, requireGuildAccess, async (req, res) => {
  res.json({ success: true, notifications: await listNotifications(req.params.guildId, Number(req.query.limit) || 50) });
});

app.patch('/api/guilds/:guildId/notifications/:notificationId/read', isAuthenticated, requireGuildManager, async (req, res) => {
  const notification = await markRead(req.params.guildId, req.params.notificationId);
  if (!notification) return res.status(404).json({ success: false, error: 'notification_not_found' });
  res.json({ success: true, notification });
});

app.patch('/api/guilds/:guildId/notifications/:notificationId/resolve', isAuthenticated, requireGuildManager, async (req, res) => {
  const notification = await resolveNotification(req.params.guildId, req.params.notificationId);
  if (!notification) return res.status(404).json({ success: false, error: 'notification_not_found' });
  res.json({ success: true, notification });
});

app.get('/api/guilds/:guildId/intelligence/explanation', isAuthenticated, requireGuildAccess, async (req, res) => {
  const entitlement = await getForGuild(req.params.guildId);
  if (!hasFeature(entitlement, 'server.intelligence.advanced')) return res.status(402).json({ success: false, error: 'feature_requires_pro', requiredPlan: 'pro', message: 'Evidence interpretation requires Pro.' });
  try {
    const events = await TelemetryEvent.find({ serverId: req.params.guildId, occurredAt: { $gte: new Date(Date.now() - WINDOW_MS * 2), $lt: new Date() } }).sort({ occurredAt: -1 }).limit(10000).lean();
    const deterministic = summarizeTelemetry(events);
    res.json({ success: true, aiConfigured: aiAvailable(), interpretation: await interpretEvidence(deterministic), deterministic });
  } catch (error) { res.status(500).json({ success: false, error: 'intelligence_explanation_failed' }); }
});

app.get('/api/guilds/:guildId/intelligence', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    const events = await TelemetryEvent.find({ serverId: req.params.guildId, occurredAt: { $gte: new Date(Date.now() - WINDOW_MS * 2), $lt: new Date() } }).sort({ occurredAt: -1 }).limit(10000).lean();
    res.json({ success: true, intelligence: summarizeTelemetry(events) });
  } catch (error) { res.status(500).json({ success: false, error: 'intelligence_failed' }); }
});

// ── Secure plugin provisioning and health ───────────────────────────────
app.post('/api/guilds/:guildId/plugin/provision', isAuthenticated, requireGuildManager, async (req, res) => {
  try {
    if (!process.env.PLUGIN_ENCRYPTION_KEY) return res.status(503).json({ success: false, error: 'plugin_provisioning_not_configured' });
    let publicBaseUrl;
    try { publicBaseUrl = buildPublicBaseUrl(req); }
    catch (error) { return res.status(503).json({ success: false, error: error.message }); }
    const instanceId = String(req.body?.instanceId || '').trim().slice(0, 64);
    if (!/^[A-Za-z0-9._-]{3,64}$/.test(instanceId)) return res.status(400).json({ success: false, error: 'invalid_instance_id' });
    const networkId = String(req.body?.networkId || '').trim().slice(0, 64) || null;
    const minecraftServerId = String(req.body?.minecraftServerId || '').trim().slice(0, 64) || instanceId;
    const serverName = String(req.body?.serverName || '').trim().slice(0, 120) || null;
    const accessToken = `pmc_${crypto.randomBytes(32).toString('base64url')}`;
    const signingSecret = crypto.randomBytes(32).toString('base64url');
    await PluginCredential.findOneAndUpdate({ serverId: req.params.guildId, instanceId }, { serverId: req.params.guildId, instanceId, accessTokenHash: hashToken(accessToken), encryptedSigningSecret: encryptSecret(signingSecret), protocolVersion: '1', revokedAt: null, lastRotatedAt: new Date() }, { upsert: true, new: true, setDefaultsOnInsert: true });
    await PluginInstance.findOneAndUpdate({ serverId: req.params.guildId, instanceId }, { $set: { networkId, minecraftServerId, serverName, protocolVersion: '1', status: 'offline', revokedAt: null }, $setOnInsert: { firstSeenAt: new Date() } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'plugin_provisioned', feature: 'plugin.connection', result: 'success', source: 'dashboard', target: instanceId, metadata: { networkId, minecraftServerId } });
    res.status(201).json({ success: true, oneTimeConfig: { baseUrl: publicBaseUrl, serverId: req.params.guildId, instanceId, networkId, minecraftServerId, serverName, accessToken, signingSecret, protocolVersion: '1' }, warning: 'Store these credentials in the plugin config.yml. They are not returned again.' });
  } catch (error) { console.error('[plugin provision] error:', error.message); res.status(500).json({ success: false, error: 'plugin_provision_failed' }); }
});

app.delete('/api/guilds/:guildId/plugin/:instanceId', isAuthenticated, requireGuildManager, async (req, res) => {
  const instanceId = String(req.params.instanceId || '').slice(0, 64);
  const result = await PluginCredential.updateOne({ serverId: req.params.guildId, instanceId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await PluginInstance.updateOne({ serverId: req.params.guildId, instanceId }, { $set: { status: 'offline', revokedAt: new Date() } });
  await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'plugin_revoked', feature: 'plugin.connection', result: result.modifiedCount > 0 ? 'success' : 'failure', source: 'dashboard', target: instanceId });
  res.json({ success: true, revoked: result.modifiedCount > 0 });
});

app.get('/api/guilds/:guildId/plugin/instances', isAuthenticated, requireGuildAccess, async (req, res) => {
  const instances = await PluginInstance.find({ serverId: req.params.guildId }).sort({ lastSeenAt: -1 }).lean();
  res.json({ success: true, instances });
});

app.get('/api/observability', isAuthenticated, async (req, res) => {
  try {
    const isOwner = String(process.env.OWNER_ID || '').split(',').includes(req.user?.id);
    if (!isOwner) return res.status(403).json({ success: false, error: 'owner_required' });
    res.json({ success: true, service: 'promcbot', uptimeSeconds: Math.floor(process.uptime()), mongoReadyState: mongoose.connection.readyState, telemetry24h: await TelemetryEvent.countDocuments({ receivedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }), pluginInstances: await PluginInstance.countDocuments({ revokedAt: null }), automationRules: await AutomationRule.countDocuments({ enabled: true }), auditLogs24h: await AuditLog.countDocuments({ timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }), securityEvents24h: await SecurityEvent.countDocuments({ time: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }), timestamp: new Date().toISOString() });
  } catch (error) { res.status(500).json({ success: false, error: 'observability_failed' }); }
});

app.get('/api/guilds/:guildId/text-channels', isAuthenticated, requireGuildAccess, async (req, res) => {
  const client = global.__botClient;
  const guild = client?.guilds?.cache?.get(req.params.guildId);
  if (!guild) return res.status(503).json({ success: false, error: 'discord_guild_unavailable', message: 'The bot is not currently connected to this server.' });
  let botMember = guild.members.me;
  if (!botMember) {
    try { botMember = await guild.members.fetchMe(); }
    catch (error) {
      console.error('[smart actions] failed to resolve bot membership:', error.message);
      return res.status(503).json({ success: false, error: 'discord_bot_member_unavailable', message: 'The bot permissions for this server could not be verified.' });
    }
  }
  const channels = [...guild.channels.cache.values()]
    .filter(channel => !channel.isThread?.() && [0, 5].includes(channel.type) && channel.viewable !== false && channel.permissionsFor(botMember)?.has('SendMessages') === true)
    .sort((left, right) => (Number(left.position || 0) - Number(right.position || 0)) || String(left.name).localeCompare(String(right.name)))
    .map(channel => ({ id: String(channel.id), name: String(channel.name || channel.id), type: channel.type === 5 ? 'announcement' : 'text', category: channel.parent?.name || null }));
  res.json({ success: true, channels });
});

app.get('/api/guilds/:guildId/smart-actions', isAuthenticated, requireGuildAccess, async (req, res) => {
  try {
    const state = await getSmartActionState(req.params.guildId);
    res.json({ success: true, actions: state.catalog, entitlement: { plan: state.entitlement.plan, features: state.entitlement.features }, access: { canEdit: Boolean(req.managedGuild?.owner || req.managedGuild?.collaboratorRole === 'editor'), role: req.managedGuild?.owner ? 'owner' : (req.managedGuild?.collaboratorRole || 'viewer') } });
  } catch (error) { res.status(500).json({ success: false, error: 'smart_actions_unavailable' }); }
});

app.patch('/api/guilds/:guildId/smart-actions/:preset', isAuthenticated, requireGuildManager, async (req, res) => {
  let replacedRule = null;
  try {
    const preset = getSmartActionPreset(req.params.preset);
    if (!preset) return res.status(404).json({ success: false, error: 'smart_action_not_found' });
    const state = await getSmartActionState(req.params.guildId);
    if (!hasFeature(state.entitlement, preset.feature)) return res.status(402).json({ success: false, error: 'feature_requires_entitlement', feature: preset.feature, requiredPlan: requiredPlanFor(preset.feature) });
    const enabled = req.body?.enabled !== false;
    const existing = state.rules.find(rule => rule.preset === preset.key);
    if (!enabled) {
      if (!existing) return res.status(404).json({ success: false, error: 'smart_action_not_enabled' });
      const rule = await AutomationRule.findOneAndUpdate({ _id: existing._id, serverId: req.params.guildId, preset: preset.key }, { $set: { enabled: false } }, { new: true }).lean();
      await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'smart_action_disabled', feature: preset.feature, result: 'success', source: 'dashboard', target: preset.key });
      return res.json({ success: true, action: { ...preset, enabled: false, status: 'disabled', ruleId: String(rule._id) } });
    }
    const channelId = validateSmartActionChannel(req.body?.channelId || existing?.channelId);
    if (!channelId) return res.status(400).json({ success: false, error: 'valid_discord_channel_id_required' });
    const discordGuild = global.__botClient?.guilds?.cache?.get(req.params.guildId);
    const selectedChannel = discordGuild?.channels?.cache?.get(channelId);
    if (!selectedChannel || selectedChannel.isThread?.() || ![0, 5].includes(selectedChannel.type) || selectedChannel.viewable === false) {
      return res.status(400).json({ success: false, error: 'text_channel_not_found', message: 'Choose a visible text room from this server.' });
    }
    let botMember = discordGuild.members.me;
    if (!botMember) {
      try { botMember = await discordGuild.members.fetchMe(); }
      catch (error) {
        console.error('[smart actions] failed to resolve bot membership:', error.message);
        return res.status(503).json({ success: false, error: 'discord_bot_member_unavailable', message: 'The bot permissions for this server could not be verified.' });
      }
    }
    if (selectedChannel.permissionsFor(botMember)?.has('SendMessages') !== true) {
      return res.status(400).json({ success: false, error: 'text_channel_not_sendable', message: 'The bot needs permission to send messages in the selected channel.' });
    }
    let replacedAction = null;
    if (!existing?.enabled) {
      const enabledActions = state.rules
        .filter(rule => rule.enabled && rule.preset)
        .sort((left, right) => new Date(left.updatedAt || left.createdAt || 0) - new Date(right.updatedAt || right.createdAt || 0));
      if (enabledActions.length >= 3) {
        const oldest = enabledActions[0];
        replacedRule = oldest;
        await AutomationRule.updateOne({ _id: oldest._id, serverId: req.params.guildId }, { $set: { enabled: false } });
        replacedAction = oldest.preset;
      }
    }
    // AutomationRule enforces a minimum cooldown of 60 minutes for every preset.
    // Using 10 minutes here caused ValidationError for the first three Smart Actions.
    const ruleData = { name: preset.name, enabled: true, trigger: preset.trigger, action: 'discord_message', channelId, messageTemplate: preset.defaultMessage, cooldownMinutes: preset.trigger === 'weekly_summary' ? 10080 : 60, thresholdPercent: -5, thresholdPlayers: preset.trigger === 'player_count_high' ? 10 : 1 };
    const rule = existing
      ? await AutomationRule.findOneAndUpdate({ _id: existing._id, serverId: req.params.guildId, preset: preset.key }, { $set: ruleData }, { new: true, runValidators: true }).lean()
      : await AutomationRule.create({ ...ruleData, serverId: req.params.guildId, preset: preset.key, createdBy: req.user.id, thresholdPercent: -5, thresholdPlayers: ruleData.thresholdPlayers });
    if (!rule) return res.status(409).json({ success: false, error: 'smart_action_save_conflict' });
    await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: existing ? 'smart_action_enabled' : 'smart_action_created', feature: preset.feature, result: 'success', source: 'dashboard', target: preset.key, metadata: { channelId } }).catch(error => console.error('[smart action audit] failed:', error.message));
    res.json({ success: true, action: { ...preset, enabled: true, status: 'enabled', ruleId: String(rule._id), channelId }, replacedAction });
  } catch (error) {
    if (replacedRule) await AutomationRule.updateOne({ _id: replacedRule._id, serverId: req.params.guildId }, { $set: { enabled: true } }).catch(restoreError => console.error('[smart action restore] failed:', restoreError.message));
    console.error('[smart action update] failed:', error.message);
    res.status(400).json({ success: false, error: 'smart_action_update_failed', message: error.name === 'ValidationError' ? 'The Smart Action data is invalid.' : 'The Smart Action could not be saved. Please try again.' });
  }
});

app.post('/api/guilds/:guildId/automation', isAuthenticated, requireGuildManager, async (req, res) => {
  try {
    const body = req.body || {};
    const trigger = body.trigger === 'weekly_summary' ? 'weekly_summary' : 'activity_decline';
    const entitlement = await getForGuild(req.params.guildId);
    const required = trigger === 'weekly_summary' ? 'automation.advanced' : 'automation.basic';
    if (!hasFeature(entitlement, required)) return res.status(402).json({ success: false, error: 'feature_requires_pro', feature: required, requiredPlan: 'pro', message: 'This automation requires Pro; basic server alerts remain available.' });
    const usage = await consumeUsage(req.params.guildId, 'automation');
    if (!usage.allowed) return res.status(429).json({ success: false, error: 'usage_limit_reached', feature: 'automation', used: usage.used, limit: usage.limit, plan: entitlement.plan });
    const rule = await AutomationRule.create({ serverId: req.params.guildId, name: String(body.name || 'Activity decline alert').slice(0, 120), enabled: body.enabled !== false, trigger, thresholdPercent: Number.isFinite(Number(body.thresholdPercent)) ? Number(body.thresholdPercent) : -5, action: 'discord_message', channelId: String(body.channelId || '').slice(0, 32), messageTemplate: String(body.messageTemplate || 'ProMcBot detected a measured activity decline: {{activityChange}}.').slice(0, 1500), cooldownMinutes: Math.min(43200, Math.max(60, Number(body.cooldownMinutes) || 1440)), createdBy: req.user.id });
    await recordAudit({ actorId: req.user.id, guildId: req.params.guildId, action: 'automation_created', feature: required, result: 'success', source: 'dashboard', target: String(rule._id), metadata: { trigger } });
    res.status(201).json({ success: true, rule, usage });
  } catch (error) { res.status(400).json({ success: false, error: 'automation_rule_invalid' }); }
});

app.get('/api/guilds/:guildId/automation', isAuthenticated, requireGuildAccess, async (req, res) => {
  const [rules, executions] = await Promise.all([AutomationRule.find({ serverId: req.params.guildId }).sort({ createdAt: -1 }).lean(), AutomationExecution.find({ serverId: req.params.guildId }).sort({ executedAt: -1 }).limit(50).lean()]);
  res.json({ success: true, rules, executions });
});

app.patch('/api/guilds/:guildId/automation/:ruleId', isAuthenticated, requireGuildManager, async (req, res) => {
  const rule = await AutomationRule.findOneAndUpdate({ _id: req.params.ruleId, serverId: req.params.guildId }, { $set: { ...(typeof req.body?.enabled === 'boolean' ? { enabled: req.body.enabled } : {}), ...(req.body?.name ? { name: String(req.body.name).slice(0, 120) } : {}) } }, { new: true }).lean();
  if (!rule) return res.status(404).json({ success: false, error: 'rule_not_found' });
  res.json({ success: true, rule });
});

app.delete('/api/guilds/:guildId/automation/:ruleId', isAuthenticated, requireGuildManager, async (req, res) => {
  const deleted = await AutomationRule.findOneAndDelete({ _id: req.params.ruleId, serverId: req.params.guildId });
  res.json({ success: true, deleted: !!deleted });
});

const automationInterval = setInterval(() => {
  if (mongoose.connection.readyState === 1) {
    const botClient = getBotClient();
    if (botClient) runEnabledRules(botClient).catch(error => console.error('[automation] cycle failed:', error.message));
  }
}, 5 * 60 * 1000);
if (typeof automationInterval.unref === 'function') automationInterval.unref();

// ── Saved Server Presets ──────────────────────────────────────────
// A preset bundles moderation + Minecraft welcome + Smart Actions +
// player achievements for a server type (SMP, Minigames, ...). Applying a
// preset only touches those four sections, section by section, so locked
// features are skipped with a reason instead of failing the whole apply.
const PRESET_ERROR_MESSAGES = {
  preset_name_required: 'Give the preset a name first.',
  preset_sections_required: 'This preset has no settings sections to save or apply.',
  welcome_message_required: 'Add a welcome message, or turn the welcome off in this preset.',
  smart_actions_must_be_array: 'Smart Actions must be provided as a list.',
  invalid_smart_action: 'One of the Smart Actions in this preset is not supported.',
  smart_action_limit_exceeded: `A preset can enable at most ${MAX_ENABLED_SMART_ACTIONS} Smart Actions.`,
  achievements_must_be_array: 'Achievements must be provided as a list.',
  achievement_limit_exceeded: `A server can have up to ${SERVER_ACHIEVEMENT_LIMIT} achievements.`,
  invalid_achievement: 'One of the achievements is invalid.',
  invalid_achievement_trigger: 'Choose a supported achievement trigger.',
  achievement_text_required: 'Each achievement needs a title and description.',
  invalid_achievement_icon: 'Preset achievements must use a built-in icon.',
  invalid_achievement_goal: 'The target is outside the supported range for this trigger.',
  duplicate_achievement_id: 'Achievement identifiers must be unique.',
};

function presetError(res, status, code) {
  return res.status(status).json({ success: false, error: code, message: PRESET_ERROR_MESSAGES[code] || 'The preset could not be saved. Please try again.' });
}

async function loadCurrentPresetSections(guildId) {
  const [guildSettings, botConfig, automationRules, achievementConfig] = await Promise.all([
    GuildSettings.findOne({ guildId }).lean(),
    BotConfig.findOne({ guildId }).lean(),
    AutomationRule.find({ serverId: guildId, preset: { $exists: true } }).lean(),
    ServerAchievementConfig.findOne({ serverId: guildId }).lean(),
  ]);
  return collectCurrentPresetSections({ guildSettings, botConfig, automationRules, achievementConfig });
}

function validateServerPresetChannel(discordGuild, channelId) {
  const selectedChannel = discordGuild?.channels?.cache?.get(channelId);
  if (!selectedChannel || selectedChannel.isThread?.() || ![0, 5].includes(selectedChannel.type) || selectedChannel.viewable === false) return null;
  return selectedChannel;
}

async function resolveServerPresetBotMember(discordGuild) {
  let botMember = discordGuild.members.me;
  if (!botMember) {
    try { botMember = await discordGuild.members.fetchMe(); }
    catch (error) {
      console.error('[server presets] failed to resolve bot membership:', error.message);
      return null;
    }
  }
  return botMember;
}

async function applyServerPresetSections({ guildId, sections, plan, entitlement, channelId, actorId }) {
  const applied = [];
  const skipped = [];
  const planBySection = new Map((plan || []).map(item => [item.section, item]));
  const wanted = section => {
    const item = planBySection.get(section);
    return item && (item.status === 'ready' || item.status === 'partial');
  };

  if (sections.moderation && wanted('moderation')) {
    const automod = normalizeAutomod(sections.moderation.automod);
    await GuildSettings.findOneAndUpdate(
      { guildId },
      { $set: { automod } },
      { upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
    await BotConfig.findOneAndUpdate(
      { guildId },
      { $set: { 'modules.moderation': automod.enabled } },
      { upsert: true, setDefaultsOnInsert: true },
    );
    applied.push('moderation');
  } else if (sections.moderation) {
    skipped.push({ section: 'moderation', reason: planBySection.get('moderation')?.reason || 'moderation_requires_pro' });
  }

  if (sections.welcome && wanted('welcome')) {
    const welcome = sections.welcome;
    await BotConfig.findOneAndUpdate(
      { guildId },
      {
        $set: {
          'welcome.minecraftEnabled': welcome.enabled === true && Boolean(welcome.message),
          'welcome.minecraftMessage': String(welcome.message || '').slice(0, 500),
          'welcome.minecraftAudience': welcome.audience === 'first_join' ? 'first_join' : 'every_join',
          'welcome.minecraftDelaySeconds': Math.max(0, Math.min(10, Number(welcome.delaySeconds) || 0)),
          'welcome.minecraftSoundEnabled': welcome.soundEnabled === true,
          'welcome.minecraftSound': welcome.sound || 'ORB_PICKUP',
          'modules.welcomeMessages': welcome.enabled === true && Boolean(welcome.message),
        },
      },
      { upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
    applied.push('welcome');
  } else if (sections.welcome) {
    skipped.push({ section: 'welcome', reason: planBySection.get('welcome')?.reason || 'welcome_not_applied' });
  }

  if (sections.smartActions && wanted('smartActions')) {
    const planItem = planBySection.get('smartActions');
    const readyKeys = planItem.status === 'partial' ? (planItem.readyKeys || []) : sections.smartActions;
    const lockedKeys = planItem.status === 'partial' ? (planItem.lockedKeys || []) : [];
    const existingRules = await AutomationRule.find({ serverId: guildId, preset: { $exists: true } }).lean();
    const existingByPreset = new Map(existingRules.map(rule => [rule.preset, rule]));
    // Mirror the Smart Actions dashboard: a preset replaces the enabled set,
    // and anything outside the preset is disabled (never deleted).
    for (const rule of existingRules) {
      if (rule.enabled && !readyKeys.includes(rule.preset)) {
        await AutomationRule.updateOne({ _id: rule._id, serverId: guildId }, { $set: { enabled: false } });
      }
    }
    const enabledKeys = [];
    for (const key of readyKeys) {
      const preset = getSmartActionPreset(key);
      if (!preset) continue;
      const ruleData = {
        name: preset.name,
        enabled: true,
        trigger: preset.trigger,
        action: 'discord_message',
        channelId,
        messageTemplate: preset.defaultMessage,
        cooldownMinutes: preset.trigger === 'weekly_summary' ? 10080 : 60,
        thresholdPercent: -5,
        thresholdPlayers: preset.trigger === 'player_count_high' ? 10 : 1,
      };
      const existing = existingByPreset.get(key);
      if (existing) {
        await AutomationRule.findOneAndUpdate(
          { _id: existing._id, serverId: guildId, preset: key },
          { $set: ruleData },
          { new: true, runValidators: true },
        );
      } else {
        await AutomationRule.create({ ...ruleData, serverId: guildId, preset: key, createdBy: actorId });
      }
      enabledKeys.push(key);
    }
    if (lockedKeys.length) skipped.push({ section: 'smartActions', reason: 'smart_actions_require_plan', lockedKeys });
    if (enabledKeys.length) applied.push('smartActions');
    else if (!lockedKeys.length) skipped.push({ section: 'smartActions', reason: 'no_smart_actions_applied' });
  } else if (sections.smartActions) {
    const planItem = planBySection.get('smartActions');
    skipped.push({ section: 'smartActions', reason: planItem?.reason || 'smart_action_channel_required', lockedKeys: planItem?.lockedKeys || [] });
  }

  if (sections.achievements && wanted('achievements')) {
    const existing = await ServerAchievementConfig.findOne({ serverId: guildId }).lean();
    const achievements = normalizeServerAchievementDefinitions(sections.achievements, existing?.achievements || []);
    await ServerAchievementConfig.findOneAndUpdate(
      { serverId: guildId },
      { $set: { achievements }, $setOnInsert: { serverId: guildId } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
    await ServerAchievementAward.deleteMany({ serverId: guildId, achievementId: { $nin: achievements.map(item => item.id) } });
    applied.push('achievements');
  } else if (sections.achievements) {
    skipped.push({ section: 'achievements', reason: planBySection.get('achievements')?.reason || 'achievements_not_applied' });
  }

  return { applied, skipped };
}

app.get('/api/guilds/:guildId/server-presets', isAuthenticated, requireGuildAccess, requireDatabaseReady, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const [saved, entitlement, currentSections, botConfig, serverInfo] = await Promise.all([
      SavedServerPreset.find({ serverId: guildId }).sort({ createdAt: -1 }).lean(),
      getForGuild(guildId),
      loadCurrentPresetSections(guildId),
      BotConfig.findOne({ guildId }).lean(),
      ServerInfo.findOne({ serverId: guildId }).lean(),
    ]);
    const builtins = BUILTIN_SERVER_PRESETS.map(preset => ({
      id: preset.id,
      kind: 'builtin',
      name: preset.name,
      icon: preset.icon,
      serverType: preset.serverType,
      tagline: preset.tagline,
      description: preset.description,
      recommendedFor: preset.recommendedFor,
      // Built-in definitions stay complete in code, but a server without
      // the required plan only receives locked placeholders for premium
      // sections — it can see that they exist, never use their payload.
      sections: redactLockedPresetSections(preset.sections, entitlement),
      summary: summarizePresetSections(preset.sections),
      isCurrent: presetMatchesCurrent(preset.sections, currentSections),
      requires: {
        moderation: !hasFeature(entitlement, 'moderation.advanced'),
        smartActions: preset.sections.smartActions.filter(key => !hasFeature(entitlement, getSmartActionPreset(key)?.feature)),
      },
      locks: presetLockReport(preset.sections, entitlement),
    }));
    const savedPresets = saved.map(preset => ({
      id: String(preset._id),
      kind: 'saved',
      name: preset.name,
      description: preset.description || '',
      sourcePresetId: preset.sourcePresetId || null,
      serverType: preset.serverType || null,
      sections: redactLockedPresetSections(preset.sections, entitlement),
      summary: summarizePresetSections(preset.sections || {}),
      isCurrent: presetMatchesCurrent(preset.sections, currentSections),
      locks: presetLockReport(preset.sections || {}, entitlement),
      lastAppliedAt: preset.lastAppliedAt || null,
      createdAt: preset.createdAt,
    }));
    res.set('Cache-Control', 'private, no-store');
    res.json({
      success: true,
      guildId,
      serverType: serverInfo?.serverType || null,
      serverName: serverInfo?.serverName || botConfig?.nickname || req.managedGuild?.name || null,
      builtins,
      saved: savedPresets,
      limits: { savedPerServer: MAX_SAVED_PRESETS_PER_SERVER, smartActions: MAX_ENABLED_SMART_ACTIONS, achievements: SERVER_ACHIEVEMENT_LIMIT },
      current: { sections: redactLockedPresetSections(currentSections, entitlement), summary: summarizePresetSections(currentSections), locks: presetLockReport(currentSections, entitlement) },
      entitlement: { plan: entitlement.plan, features: entitlement.features },
      sections: PRESET_SECTIONS,
    });
  } catch (error) {
    console.error('[server presets] list failed:', error.message);
    res.status(500).json({ success: false, error: 'server_presets_unavailable' });
  }
});

app.post('/api/guilds/:guildId/server-presets/save-current', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const name = normalizePresetName(req.body?.name);
    const description = String(req.body?.description || '').trim().slice(0, MAX_PRESET_DESCRIPTION_LENGTH);
    const sourcePresetId = req.body?.sourcePresetId ? String(req.body.sourcePresetId).slice(0, 40) : null;
    const count = await SavedServerPreset.countDocuments({ serverId: guildId });
    if (count >= MAX_SAVED_PRESETS_PER_SERVER) {
      return res.status(400).json({ success: false, error: 'saved_preset_limit_reached', message: `You can save up to ${MAX_SAVED_PRESETS_PER_SERVER} presets per server. Delete one first.` });
    }
    // Premium sections are stripped before saving: a Free server can never
    // snapshot moderation (or advanced Smart Actions) into a preset, even
    // if stale enabled values remain in the database after a downgrade.
    const entitlement = await getForGuild(guildId);
    const sections = stripLockedPresetSections(await loadCurrentPresetSections(guildId), entitlement);
    if (!Object.keys(sections).length) {
      return res.status(400).json({ success: false, error: 'preset_sections_required', message: 'Nothing in the current settings can be saved for this plan.' });
    }
    const preset = await SavedServerPreset.create({
      serverId: guildId,
      name,
      description,
      sourcePresetId,
      serverType: sourcePresetId ? (getBuiltinPreset(sourcePresetId)?.serverType || null) : null,
      sections,
      createdBy: req.user.id,
    });
    await recordAudit({ actorId: req.user.id, guildId, action: 'server_preset_saved', feature: 'server_presets', result: 'success', source: 'dashboard', target: String(preset._id), metadata: { sourcePresetId } }).catch(() => null);
    res.status(201).json({ success: true, preset: { id: String(preset._id), kind: 'saved', name: preset.name, description: preset.description, sourcePresetId: preset.sourcePresetId, serverType: preset.serverType, sections: preset.sections, summary: summarizePresetSections(preset.sections), createdAt: preset.createdAt } });
  } catch (error) {
    if (PRESET_ERROR_MESSAGES[error.message]) return presetError(res, 400, error.message);
    console.error('[server presets] save-current failed:', error.message);
    res.status(500).json({ success: false, error: 'server_preset_save_failed' });
  }
});

app.post('/api/guilds/:guildId/server-presets', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const name = normalizePresetName(req.body?.name);
    const description = String(req.body?.description || '').trim().slice(0, MAX_PRESET_DESCRIPTION_LENGTH);
    const count = await SavedServerPreset.countDocuments({ serverId: guildId });
    if (count >= MAX_SAVED_PRESETS_PER_SERVER) {
      return res.status(400).json({ success: false, error: 'saved_preset_limit_reached', message: `You can save up to ${MAX_SAVED_PRESETS_PER_SERVER} presets per server. Delete one first.` });
    }
    // Client-supplied premium sections are removed for servers without the
    // required plan, so a crafted request cannot smuggle Pro moderation or
    // advanced Smart Actions into a saved preset.
    const entitlement = await getForGuild(guildId);
    const sections = stripLockedPresetSections(validatePresetSections(req.body?.sections), entitlement);
    if (!Object.keys(sections).length) {
      return res.status(400).json({ success: false, error: 'preset_sections_required', message: 'This preset only contains Premium sections, which require an active Pro or Ultimate plan.' });
    }
    const sourcePresetId = req.body?.sourcePresetId ? String(req.body.sourcePresetId).slice(0, 40) : null;
    const preset = await SavedServerPreset.create({
      serverId: guildId,
      name,
      description,
      sourcePresetId,
      serverType: sourcePresetId ? (getBuiltinPreset(sourcePresetId)?.serverType || null) : null,
      sections,
      createdBy: req.user.id,
    });
    await recordAudit({ actorId: req.user.id, guildId, action: 'server_preset_created', feature: 'server_presets', result: 'success', source: 'dashboard', target: String(preset._id), metadata: { sourcePresetId } }).catch(() => null);
    res.status(201).json({ success: true, preset: { id: String(preset._id), kind: 'saved', name: preset.name, description: preset.description, sourcePresetId: preset.sourcePresetId, serverType: preset.serverType, sections: preset.sections, summary: summarizePresetSections(preset.sections), createdAt: preset.createdAt } });
  } catch (error) {
    if (PRESET_ERROR_MESSAGES[error.message]) return presetError(res, 400, error.message);
    console.error('[server presets] create failed:', error.message);
    res.status(500).json({ success: false, error: 'server_preset_save_failed' });
  }
});

app.post('/api/guilds/:guildId/server-presets/:presetId/apply', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  const guildId = req.params.guildId;
  try {
    const presetId = String(req.params.presetId || '');
    const builtin = getBuiltinPreset(presetId);
    let source = null;
    let sections = null;
    let savedPreset = null;
    if (builtin) {
      source = { kind: 'builtin', id: builtin.id, name: builtin.name };
      sections = validatePresetSections(builtin.sections);
    } else {
      savedPreset = await SavedServerPreset.findOne({ _id: presetId, serverId: guildId }).lean();
      if (!savedPreset) return res.status(404).json({ success: false, error: 'server_preset_not_found' });
      source = { kind: 'saved', id: String(savedPreset._id), name: savedPreset.name };
      sections = validatePresetSections(savedPreset.sections);
    }

    const requestedSections = Array.isArray(req.body?.sections) && req.body.sections.length
      ? req.body.sections.filter(section => PRESET_SECTIONS.includes(section))
      : PRESET_SECTIONS.filter(section => sections[section] !== undefined);

    // Entitlement is re-checked at apply time (never trusted from the page
    // or from a previously rendered list), and locked premium sections are
    // removed from the effective sections before anything is written.
    const entitlement = await getForGuild(guildId);
    const locks = presetLockReport(sections, entitlement);
    const explicitlyRequested = Array.isArray(req.body?.sections) && req.body.sections.length > 0;
    if (explicitlyRequested) {
      const blocked = [];
      if (requestedSections.includes('moderation') && locks.moderation) blocked.push({ section: 'moderation', reason: 'moderation_requires_pro', requiredPlan: 'pro' });
      if (requestedSections.includes('smartActions') && (sections.smartActions || []).length > 0 && locks.smartActions.length === (sections.smartActions || []).length) {
        blocked.push({ section: 'smartActions', reason: 'smart_actions_require_plan', lockedKeys: locks.smartActions, requiredPlan: 'pro' });
      }
      if (blocked.length && blocked.length === requestedSections.filter(section => sections[section] !== undefined).length) {
        return res.status(402).json({
          success: false,
          error: 'feature_requires_pro',
          feature: 'moderation.advanced',
          requiredPlan: 'pro',
          message: 'This section is part of Premium Pro. Upgrade this server to Pro (or Ultimate) to use it.',
          blocked,
        });
      }
    }
    sections = stripLockedPresetSections(sections, entitlement);
    if (!Object.keys(sections).length) {
      return res.status(402).json({ success: false, error: 'feature_requires_pro', requiredPlan: 'pro', message: 'This preset only contains Premium sections, which require an active Pro or Ultimate plan.' });
    }
    const needsSmartChannel = requestedSections.includes('smartActions') && (sections.smartActions || []).length > 0;
    let channelId = null;
    if (needsSmartChannel) {
      channelId = validateSmartActionChannel(req.body?.channelId);
      if (!channelId) {
        // Fall back to the channel of an already-enabled Smart Action.
        const existingRule = await AutomationRule.findOne({ serverId: guildId, preset: { $exists: true }, enabled: true }).sort({ updatedAt: -1 }).lean();
        channelId = validateSmartActionChannel(existingRule?.channelId);
      }
      if (!channelId) {
        return res.status(400).json({ success: false, error: 'smart_action_channel_required', message: 'Choose a Discord text channel for the Smart Actions alerts before applying them.' });
      }
      const discordGuild = global.__botClient?.guilds?.cache?.get(guildId);
      if (!discordGuild) {
        return res.status(503).json({ success: false, error: 'discord_guild_unavailable', message: 'The bot is not currently connected to this server, so Smart Actions cannot be verified yet. Apply the other sections first, or reconnect the bot.' });
      }
      const selectedChannel = validateServerPresetChannel(discordGuild, channelId);
      if (!selectedChannel) {
        return res.status(400).json({ success: false, error: 'text_channel_not_found', message: 'Choose a visible text room from this server.' });
      }
      const botMember = await resolveServerPresetBotMember(discordGuild);
      if (!botMember) {
        return res.status(503).json({ success: false, error: 'discord_bot_member_unavailable', message: 'The bot permissions for this server could not be verified.' });
      }
      if (selectedChannel.permissionsFor(botMember)?.has('SendMessages') !== true) {
        return res.status(400).json({ success: false, error: 'text_channel_not_sendable', message: 'The bot needs permission to send messages in the selected channel.' });
      }
    }

    const plan = buildApplyPlan(sections, requestedSections, entitlement, { hasSmartActionChannel: Boolean(channelId) });
    const { applied, skipped } = await applyServerPresetSections({ guildId, sections, plan, entitlement, channelId, actorId: req.user.id });

    if (savedPreset) {
      await SavedServerPreset.updateOne(
        { _id: savedPreset._id, serverId: guildId },
        { $set: { lastAppliedAt: new Date(), lastAppliedBy: req.user.id } },
      ).catch(() => null);
    }
    await ServerInfo.findOneAndUpdate(
      { serverId: guildId },
      { $set: { serverType: builtin?.serverType || savedPreset?.serverType || undefined } },
      { upsert: true, setDefaultsOnInsert: true },
    ).catch(() => null);
    await recordAudit({ actorId: req.user.id, guildId, action: 'server_preset_applied', feature: 'server_presets', result: 'success', source: 'dashboard', target: source.id, metadata: { kind: source.kind, applied, skipped: skipped.map(item => item.section) } }).catch(() => null);

    const currentSections = await loadCurrentPresetSections(guildId);
    res.json({
      success: true,
      preset: source,
      applied,
      skipped,
      plan,
      current: { sections: currentSections, summary: summarizePresetSections(currentSections) },
      isCurrent: presetMatchesCurrent(sections, currentSections),
    });
  } catch (error) {
    if (PRESET_ERROR_MESSAGES[error.message]) return presetError(res, 400, error.message);
    console.error('[server presets] apply failed:', error.message);
    res.status(500).json({ success: false, error: 'server_preset_apply_failed', message: error.name === 'ValidationError' ? 'The preset data is invalid for this server.' : 'The preset could not be applied. Please try again.' });
  }
});

app.delete('/api/guilds/:guildId/server-presets/:presetId', isAuthenticated, requireGuildManager, requireDatabaseReady, async (req, res) => {
  try {
    const guildId = req.params.guildId;
    const presetId = String(req.params.presetId || '');
    if (getBuiltinPreset(presetId)) {
      return res.status(400).json({ success: false, error: 'builtin_preset_cannot_be_deleted', message: 'Built-in presets cannot be deleted. Save your own copy first if you need one.' });
    }
    const deleted = await SavedServerPreset.findOneAndDelete({ _id: presetId, serverId: guildId });
    if (!deleted) return res.status(404).json({ success: false, error: 'server_preset_not_found' });
    await recordAudit({ actorId: req.user.id, guildId, action: 'server_preset_deleted', feature: 'server_presets', result: 'success', source: 'dashboard', target: presetId }).catch(() => null);
    res.json({ success: true, deleted: true });
  } catch (error) {
    console.error('[server presets] delete failed:', error.message);
    res.status(500).json({ success: false, error: 'server_preset_delete_failed' });
  }
});

// 404 Handler
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError || error?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ success: false, error: 'support_attachment_too_large', message: 'Each support attachment must be 15MB or smaller.' });
  }
  return next(error);
});
app.use((req, res) => {
  res.status(404).sendFile(path.join(dashDir, '404', '404.html'));
});

module.exports = { app };
