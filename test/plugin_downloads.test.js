'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DOWNLOAD_COUNTER_ID, isCompletedGetDownload, recordCompletedDownload } = require('../dash/pluginDownloads');

function createCounterModel({ firstError } = {}) {
  const calls = [];
  const model = {
    findOneAndUpdate(filter, update, options) {
      calls.push({ filter, update, options });
      return {
        lean: async () => {
          if (firstError && calls.length === 1) throw firstError;
          return { _id: filter._id, downloads: calls.length };
        },
      };
    },
  };
  return { calls, model };
}

test('completed direct GET transfers are counted but HEAD and failed responses are not', () => {
  assert.equal(isCompletedGetDownload({ method: 'GET' }, { statusCode: 200 }), true);
  assert.equal(isCompletedGetDownload({ method: 'HEAD' }, { statusCode: 200 }), false);
  assert.equal(isCompletedGetDownload({ method: 'GET' }, { statusCode: 404 }), false);
});

test('download counter atomically increments the release singleton', async () => {
  const { calls, model } = createCounterModel();
  const downloadedAt = new Date('2026-06-01T00:00:00.000Z');
  const result = await recordCompletedDownload(model, downloadedAt);

  assert.equal(result.downloads, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].filter._id, DOWNLOAD_COUNTER_ID);
  assert.deepEqual(calls[0].update, { $inc: { downloads: 1 }, $set: { lastDownloadedAt: downloadedAt } });
  assert.equal(calls[0].options.upsert, true);
});

test('download counter retries an initial upsert duplicate-key race without a second upsert', async () => {
  const { calls, model } = createCounterModel({ firstError: { code: 11000 } });
  await recordCompletedDownload(model);

  assert.equal(calls.length, 2);
  assert.equal(calls[1].filter._id, DOWNLOAD_COUNTER_ID);
  assert.equal(calls[1].options.upsert, undefined);
});

test('public plugin page shows website-only download statistics and loads the counter script', () => {
  const root = path.join(__dirname, '..');
  const page = fs.readFileSync(path.join(root, 'dash/dashboard/pages/plugin.html'), 'utf8');
  const script = fs.readFileSync(path.join(root, 'dash/dashboard/plugin-downloads.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'dash/index.js'), 'utf8');

  assert.match(page, /\/dashboard\/plugin-downloads\.js/);
  assert.match(script, /Website direct downloads/);
  assert.match(script, /Modrinth and SpigotMC downloads are not included/);
  assert.match(server, /app\.get\('\/api\/plugin\/downloads'/);
  assert.match(server, /app\.get\('\/downloads\/promcbot-1\.6\.0\.jar'/);
});
