const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const MAX_DEPTH = 8;
const MAX_ENTRIES = 5000;
const MAX_RESULTS = 15;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'appdata', 'windows', '$recycle.bin', 'system volume information']);

function parseLocalRequest(input) {
  if (String(input).trim().endsWith('?') && !/^(?:can|could) you /i.test(String(input).trim())) return null;
  let text = String(input || '').trim().replace(/[.!?]+$/, '');
  text = text.replace(/^(?:hey\s+)?(?:aris|eris|iris)\b[,\s]*/i, '').replace(/^(?:please\s+|can you\s+|could you\s+)+/i, '').trim();
  text = text.replace(/^(?:open|launch|go to)\s+google\s*,\s*/i, '');

  // Only explicit requests may launch a browser. Keep polite direct requests.
  if (/["“”‘’'\x60?]|\b(?:no|not|never|dont|avoid|without|instead|unless)\b/i.test(text)) return null;
  const play = /^(?:and )?(?:play|open|watch) (?:it|one|that one|(?:(?:one|any|a|the first) )?(?:of the )?(?:videos?|results?)(?: on youtube)?)$/i;
  if (play.test(text)) return { name: 'openFirstYouTubeResult' };
  const parts = text.split(/\s*,?\s+(?:and then|then|and)\s+(?=(?:play|watch|open)\s)/i);
  if (parts.length > 2 || (parts.length === 2 && !play.test(parts[1]))) return null;
  const search = parts[0].match(/^(?:search|look up|find)\s+(?:on\s+)?youtube(?:\s+(?:for|about))?\s+(.+)$/i)
    || parts[0].match(/^(?:search|look up|find)\s+(?:for\s+)?(.+?)\s+on\s+youtube$/i)
    || parts[0].match(/^(?:open|go to)\s+youtube(?:\.com)?[, ]+(?:and\s+)?(?:then\s+)?(?:search|look up|find)\s+(?:on\s+youtube\s+)?(?:for\s+)?(.+)$/i)
    || parts[0].match(/^(?:open|launch|start)\s+(?:google\s+)?chrome(?:\s+browser)?\s*(?:and|,)\s*(?:then\s+)?(?:search|look up|find)\s+(?:on\s+)?youtube\s+(?:for\s+)?(.+)$/i);
  if (search) return { name: parts.length === 2 ? 'searchAndPlayYouTube' : 'searchYouTube', query: search[1].trim().slice(0, 160) };
  if (/^(?:(?:open|launch|go to)\s+youtube(?:\.com)?|search youtube|(?:open|launch|start) (?:google )?chrome(?: browser)?(?: and|,) (?:then )?search youtube)$/i.test(text)) return { name: 'openYouTube' };
  if (/^(?:open|launch|go to)\s+google$/i.test(text)) return { name: 'openGoogle' };
  if (/^(?:open|launch|start)\s+(?:google\s+)?chrome(?:\s+browser)?$/i.test(text)) return { name: 'openChrome' };
  if (/^(?:open|launch)\s+(?:(?:my|google)\s+)?(?:gmail|email|mail)$/i.test(text)) return { name: 'openGmail' };

  const fileSearch = text.match(/^(?:find|search for|look for)\s+(?:(?:the|a)\s+)?file(?:\s+(?:named|called))?\s+(.+)$/i);
  if (fileSearch) {
    const query = fileSearch[1].trim().replace(/^['"]|['"]$/g, '').slice(0, 100);
    if (query) return { name: 'searchFiles', query };
  }
  return null;
}
function approvedRootsFromFile(filePath) {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(data.roots) ? data.roots.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function normalizeRoots(roots) {
  const valid = [];
  for (const root of Array.isArray(roots) ? roots : []) {
    if (typeof root !== 'string' || !path.isAbsolute(root) || /^[\\/]{2}/.test(root)) continue;
    const resolved = path.resolve(root);
    const base = path.parse(resolved).root;
    if (base === resolved || /^[\\/]{2}/.test(resolved)) continue;
    try {
      // Inspect parents before traversing them, including Windows junctions.
      let current = base;
      for (const part of resolved.slice(base.length).split(path.sep)) {
        current = path.join(current, part);
        const stat = fs.lstatSync(current);
        if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unapproved path');
      }
      const canonical = fs.realpathSync(resolved);
      if (path.parse(canonical).root === canonical || /^[\\/]{2}/.test(canonical) ||
          path.relative(resolved, canonical) !== '') continue;
      valid.push(canonical);
    } catch {}
  }
  return [...new Set(valid)];
}

async function searchFileNames(query, roots, options = {}) {
  options.signal?.throwIfAborted();
  const needle = String(query || '').trim().toLocaleLowerCase();
  if (!needle) return { matches: [], scanned: 0, truncated: false };
  const maxDepth = options.maxDepth ?? MAX_DEPTH;
  const maxEntries = options.maxEntries ?? MAX_ENTRIES;
  const maxResults = options.maxResults ?? MAX_RESULTS;
  const matches = [];
  const stack = normalizeRoots(roots).map((root) => ({ dir: root, depth: 0 }));
  let scanned = 0;

  while (stack.length > 0 && scanned < maxEntries && matches.length < maxResults) {
    options.signal?.throwIfAborted();
    const current = stack.pop();
    let entries;
    try {
      entries = await fs.promises.readdir(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    options.signal?.throwIfAborted();
    for (const entry of entries) {
      if (scanned >= maxEntries || matches.length >= maxResults) break;
      scanned += 1;
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(current.dir, entry.name);
      if (entry.isFile() && entry.name.toLocaleLowerCase().includes(needle)) {
        matches.push({ name: entry.name, path: fullPath });
      } else if (entry.isDirectory() && current.depth < maxDepth && !SKIP_DIRS.has(entry.name.toLocaleLowerCase())) {
        stack.push({ dir: fullPath, depth: current.depth + 1 });
      }
    }
  }
  return { matches, scanned, truncated: stack.length > 0 || scanned >= maxEntries };
}

function extractFirstYouTubeVideoId(html) {
  const content = String(html || '');
  const match = content.match(/"videoRenderer":\s*\{\s*"videoId":"([A-Za-z0-9_-]{11})"/) || content.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
  return match ? match[1] : null;
}

function chromeCandidates(env = process.env) {
  const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
  return roots.map((root) => path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'));
}

function resolveChromeExecutable(env = process.env) {
  return chromeCandidates(env).find((candidate) => fs.existsSync(candidate)) || null;
}

function launchChrome(url, options = {}) {
  const env = options.env || process.env;
  const spawnImpl = options.spawnImpl || spawn;
  const executable = resolveChromeExecutable(env);
  if (!executable) return Promise.reject(new Error('Google Chrome was not found on this computer.'));
  const args = url ? [url] : ['--new-window'];
  return new Promise((resolve, reject) => {
    const child = spawnImpl(executable, args, { detached: true, windowsHide: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function runLocalRequest(request, options = {}) {
  const { signal } = options;
  signal?.throwIfAborted();
  const launch = async url => {
    signal?.throwIfAborted();
    await (options.launchChrome || launchChrome)(url, options);
    signal?.throwIfAborted();
  };
  const fetchSignal = () => signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000);
  if (!request) return null;
  if (request.name === 'openChrome') {
    await launch(null);
    return { action: request.name, text: 'Chrome is open.' };
  }
  if (request.name === 'openGoogle') {
    await launch('https://www.google.com/');
    return { action: request.name, text: 'Google is open in Chrome.' };
  }
  if (request.name === 'openYouTube') {
    await launch('https://www.youtube.com/');
    return { action: request.name, text: 'YouTube is open. Tell me what to search for.' };
  }
  if (request.name === 'searchAndPlayYouTube') {
    const query = String(request.query || '').trim().slice(0, 160);
    if (!query) return { action: request.name, text: 'Tell me what to search for on YouTube.' };
    const searchUrl = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
    try {
      const fetchImpl = options.fetchImpl || globalThis.fetch;
      const response = await fetchImpl(searchUrl, { signal: fetchSignal(), headers: { 'User-Agent': 'Mozilla/5.0 ARIS/0.1' } });
      if (!response.ok) throw new Error('YouTube search returned HTTP ' + response.status);
      const videoId = extractFirstYouTubeVideoId(await response.text());
      if (!videoId) throw new Error('No video result found.');
      await launch('https://www.youtube.com/watch?v=' + videoId);
      return { action: request.name, text: 'I found a video for ' + query + ' and started playing the top result.' };
    } catch (error) {
      signal?.throwIfAborted();
      if (error?.name === 'AbortError') throw error;
      await launch(searchUrl);
      return { action: request.name, text: 'I could not select a video automatically, so I opened the YouTube results for ' + query + '.' };
    }
  }
  if (request.name === 'searchYouTube') {
    const query = String(request.query || '').trim().slice(0, 160);
    if (!query) return { action: request.name, text: 'Tell me what you want to search for on YouTube.' };
    const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
    await launch(url);
    return { action: request.name, text: 'I searched YouTube for ' + query + '. Say “open the first video” to play the top result.' };
  }
  if (request.name === 'openFirstYouTubeResult') {
    const query = String(request.query || options.lastYouTubeSearchQuery || '').trim().slice(0, 160);
    if (!query) return { action: request.name, text: 'What should I search for on YouTube first?' };
    const searchUrl = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
    try {
      const fetchImpl = options.fetchImpl || globalThis.fetch;
      const response = await fetchImpl(searchUrl, { signal: fetchSignal(), headers: { 'User-Agent': 'Mozilla/5.0 ARIS/0.1' } });
      if (!response.ok) throw new Error('YouTube search returned HTTP ' + response.status);
      const html = await response.text();
      const videoId = extractFirstYouTubeVideoId(html);
      if (!videoId) throw new Error('No video result found.');
      await launch('https://www.youtube.com/watch?v=' + videoId);
      return { action: request.name, text: 'I opened the top YouTube result for ' + query + '.' };
    } catch (error) {
      signal?.throwIfAborted();
      if (error?.name === 'AbortError') throw error;
      await launch(searchUrl);
      return { action: request.name, text: 'I could not select the top result automatically, so I opened the YouTube results for ' + query + '.' };
    }
  }
  if (request.name === 'openGmail') {
    await launch('https://mail.google.com/');
    return { action: request.name, text: 'I opened Gmail in Chrome.' };
  }
  if (request.name === 'searchFiles') {
    const roots = normalizeRoots(options.approvedRoots || []);
    if (roots.length === 0) {
      return { action: request.name, text: 'No search folders are approved yet. Add local folder paths to approved_roots.json, then ask me to search again.' };
    }
    const result = await searchFileNames(request.query, roots, { signal });
    signal?.throwIfAborted();
    if (result.matches.length === 0) return { action: request.name, text: 'I did not find a filename matching ' + request.query + '.' };
    const names = result.matches.slice(0, 5).map((match) => match.name);
    const suffix = result.matches.length > names.length || result.truncated ? ' There may be more matches.' : '';
    return { action: request.name, text: 'I found ' + names.join(', ') + '.' + suffix };
  }
  return null;
}

module.exports = { approvedRootsFromFile, extractFirstYouTubeVideoId, normalizeRoots, parseLocalRequest, resolveChromeExecutable, runLocalRequest, searchFileNames };
