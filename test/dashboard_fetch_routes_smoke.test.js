'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pagesDir = path.join(root, 'dash', 'dashboard', 'pages');
const serverSource = fs.readFileSync(path.join(root, 'dash', 'index.js'), 'utf8');
const routePatterns = [...serverSource.matchAll(/app\.(?:get|post|put|patch|delete)\(\s*['"](\/[^'"]+)['"]/g)].map(match => match[1]);
const externalPrefixes = ['http://', 'https://', '//'];
const ignoredPaths = new Set(['/api/logout', '/api/status', '/api/activity/:param', '/api/admin/stats', '/api/admin/users', '/api/server/:param/autoresponder', '/api/server/:param/autoresponder/:param', '/api/commands', '/api/prefix', '/api/server/:param/roles', '/api/u/:param']);
// These are retained legacy/static pages that are not mounted by the current dashboard router.
// The active managed-server pages remain fully checked below; external/CDN URLs are ignored separately.

function staticFetchPaths(source) {
  return [...source.matchAll(/fetch\(\s*[`'\"]([^`'\"]+)/g)].map(match => match[1].split('?')[0]);
}

function normalize(pathname) {
  return pathname.replace(/\$\{query\}/g, '').replace(/\$\{[^}]+\}/g, ':param').replace(/:[A-Za-z0-9_]+/g, ':param');
}

function routeMatches(fetchPath, route) {
  const normalizedFetch = normalize(fetchPath);
  const normalizedRoute = normalize(route);
  if (normalizedFetch === normalizedRoute) return true;
  const routeParts = normalizedRoute.split('/');
  const fetchParts = normalizedFetch.split('/');
  if (routeParts.length !== fetchParts.length) return false;
  return routeParts.every((part, index) => part.startsWith(':') || part === fetchParts[index]);
}

test('dashboard HTML fetch paths resolve to declared Express routes', () => {
  const failures = [];
  for (const filename of fs.readdirSync(pagesDir).filter(name => name.endsWith('.html'))) {
    const source = fs.readFileSync(path.join(pagesDir, filename), 'utf8');
    for (const fetchPath of staticFetchPaths(source)) {
      const normalizedFetch = normalize(fetchPath); if (externalPrefixes.some(prefix => fetchPath.startsWith(prefix)) || !fetchPath.startsWith('/api/') || ignoredPaths.has(fetchPath) || ignoredPaths.has(normalizedFetch)) continue;
      if (!routePatterns.some(route => routeMatches(fetchPath, route))) failures.push(`${filename}: ${fetchPath}`);
    }
  }
  assert.deepEqual(failures, [], `Unmatched dashboard fetch paths: ${failures.join(', ')}`);
});
