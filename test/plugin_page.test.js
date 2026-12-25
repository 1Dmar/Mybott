'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'dash/dashboard/pages/plugin.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'dash/index.js'), 'utf8');

test('public plugin page embeds the supplied introduction video', () => {
  const videoPath = path.join(root, 'dash/dashboard/assets/videos/plugin-intro.mp4');
  assert.ok(fs.existsSync(videoPath));
  assert.match(page, /<video controls playsinline preload="metadata"/);
  assert.match(page, /src="\/dashboard\/assets\/videos\/plugin-intro\.mp4" type="video\/mp4"/);
  assert.match(page, /See who is playing on your Minecraft server/);
});

test('plugin page explains installation and links to the official downloadable artifact', () => {
  const artifactPath = path.join(root, 'deliverables/ProMcBot-1.6.0.jar');
  assert.ok(fs.existsSync(artifactPath));
  assert.match(page, /href="\/downloads\/promcbot-1\.6\.0\.jar"/);
  assert.match(page, /plugins\/ProMcBot\/config\.yml/);
  assert.match(page, /Setup &amp; Intelligence/);
  assert.match(page, /\/promcbot status/);
  assert.match(server, /app\.get\('\/downloads\/promcbot-1\.6\.0\.jar'.*deliverables.*ProMcBot-1\.6\.0\.jar/s);
});

test('plugin page links to the official Modrinth and SpigotMC listings', () => {
  assert.match(page, /https:\/\/modrinth\.com\/plugin\/promcbot\?loader=paper&amp;version=1\.21\.8/);
  assert.match(page, /https:\/\/www\.spigotmc\.org\/resources\/promcbot\.141838\//);
  assert.match(page, /target="_blank" rel="noopener noreferrer"><i class="bx bx-cloud-download"><\/i> Modrinth/);
  assert.match(page, /target="_blank" rel="noopener noreferrer"><i class="bx bx-link-external"><\/i> SpigotMC/);
});

test('plugin page publishes the checksum of the downloadable JAR', () => {
  const artifact = fs.readFileSync(path.join(root, 'deliverables/ProMcBot-1.6.0.jar'));
  const checksum = crypto.createHash('sha256').update(artifact).digest('hex');
  assert.match(page, new RegExp(checksum));
});
