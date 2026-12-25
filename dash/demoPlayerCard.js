'use strict';

function normalizeDemoPlayerCardQuery(query = {}) {
  const serverId = String(query.serverId || '').trim();
  const player = String(query.player || '').trim();
  const excludePlayer = String(query.excludePlayer || '').trim();
  const random = query.random === '1';
  if (!/^\d{5,25}$/.test(serverId)) return { error: 'valid_server_id_required' };
  if (!random && !/^[A-Za-z0-9_]{1,32}$/.test(player)) return { error: 'valid_player_name_required' };
  if (random && excludePlayer && !/^[A-Za-z0-9_]{1,32}$/.test(excludePlayer)) return { error: 'valid_player_name_required' };
  return { serverId, player, excludePlayer, random };
}

function isPublicDemoCard({ serverId, link, identity, account, card }) {
  return Boolean(
    serverId
      && link?.serverId === serverId
      && link?.privacy?.showUsername !== false
      && identity?.active !== false
      && identity?.username
      && identity.accountId
      && link.accountId
      && String(identity.accountId) === String(link.accountId)
      && account
      && account.publicEnabled !== false
      && account.linkingDisabled !== true
      && !account.excludedServerIds?.includes(serverId)
      && account.globalPrivacy?.showUsername !== false
      && card?.publicEnabled !== false
      && card?.fields?.showMinecraft !== false
  );
}

function canShowDemoCardStats({ link, account, card }) {
  return link?.privacy?.showStats !== false
    && account?.globalPrivacy?.showStats !== false
    && card?.fields?.showServerStats !== false;
}

function canShowDemoServerName({ link, account }) {
  return link?.privacy?.showServer === true && account?.globalPrivacy?.showServers === true;
}

function uuidVariants(value) {
  const normalized = String(value || '').trim().toLowerCase().replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/.test(normalized)) return [];
  const dashed = `${normalized.slice(0, 8)}-${normalized.slice(8, 12)}-${normalized.slice(12, 16)}-${normalized.slice(16, 20)}-${normalized.slice(20)}`;
  return [...new Set([dashed, normalized])];
}

function summarizeDemoPlayerEvents(events = []) {
  const joins = events.filter(event => event.type === 'player_join');
  const leaves = events.filter(event => event.type === 'player_leave');
  return {
    joins: joins.length,
    leaves: leaves.length,
    sessionSeconds: leaves.reduce((sum, event) => sum + (Number.isFinite(Number(event.data?.sessionSeconds)) ? Math.max(0, Number(event.data.sessionSeconds)) : 0), 0),
    activeDays: new Set(events.map(event => new Date(event.occurredAt).toISOString().slice(0, 10))).size,
  };
}

module.exports = { normalizeDemoPlayerCardQuery, isPublicDemoCard, canShowDemoCardStats, canShowDemoServerName, uuidVariants, summarizeDemoPlayerEvents };
