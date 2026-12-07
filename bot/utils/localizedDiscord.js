function guildIdFrom(target) {
  return target?.guildId || target?.guild?.id || target?.channel?.guild?.id || target?.message?.guildId || target?.message?.guild?.id || null;
}

function makeTranslator(client, target) {
  const guildId = guildIdFrom(target);
  const translator = (key, variables = {}) => client.t(guildId, key, variables);
  translator._sourceMap = {};
  const english = client.translations?.en || {};
  Object.keys(english).forEach(key => { if (typeof english[key] === 'string') translator._sourceMap[english[key]] = key; });
  return translator;
}

function translateValue(value, t) {
  if (Array.isArray(value)) return value.map(item => translateValue(item, t));
  if (!value || typeof value !== 'object') return value;
  if (typeof value.i18nKey === 'string') return t(value.i18nKey, value.variables || {});
  const copy = { ...value };
  for (const key of ['content', 'title', 'description', 'label', 'placeholder', 'name', 'value', 'text']) {
    if (copy[key] && typeof copy[key] === 'object' && copy[key].i18nKey) copy[key] = translateValue(copy[key], t);
  }
  if (Array.isArray(copy.embeds)) copy.embeds = copy.embeds.map(embed => translateValue(embed, t));
  if (Array.isArray(copy.components)) copy.components = copy.components.map(component => translateValue(component, t));
  if (Array.isArray(copy.fields)) copy.fields = copy.fields.map(field => translateValue(field, t));
  return copy;
}

function localizePayload(payload, client, target) {
  if (!client?.t || !payload || typeof payload !== 'object') return payload;
  return translateValue(payload, makeTranslator(client, target));
}

async function reply(target, payload, client) { return target.reply(localizePayload(payload, client, target)); }
async function editReply(target, payload, client) { return target.editReply(localizePayload(payload, client, target)); }
async function followUp(target, payload, client) { return target.followUp(localizePayload(payload, client, target)); }
async function send(target, payload, client) { return target.send(localizePayload(payload, client, target)); }

module.exports = { guildIdFrom, makeTranslator, localizePayload, reply, editReply, followUp, send };
