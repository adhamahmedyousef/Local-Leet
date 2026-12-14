import {createStreakReader} from './streak-service.js';
import { readBounded, sha256 } from './data-validation.js';
import { RankStore } from './rank-store.js';
import { UpdateManager } from './update-manager.js';

const updates = new UpdateManager({ storage: chrome.storage.local,
  cache: caches.open('local-leet-verified-shards-v1') });
const store = new RankStore(chrome.runtime.getURL('data/'), { updates });

async function start() {
  if (!await chrome.alarms.get('local-leet-check'))
    await chrome.alarms.create('local-leet-check', { periodInMinutes: 60 });
  await updates.check();
}
chrome.runtime.onInstalled.addListener(() => { void start().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { void start().catch(() => {}); });
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'local-leet-check') void updates.check().catch(() => {});
});

const readStreak = createStreakReader(updates);
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  const page = /^https:\/\/(www\.)?leetcode\.(com|cn)\//.test(sender.url || '');
  const popup = sender.url === chrome.runtime.getURL('popup.html');
  let operation;
  if (message?.type === 'LOCAL_LEET_STREAK' && page) {
    operation = readStreak(message);
  } else if (message?.type === 'LOCAL_LEET_LOOKUP' && page) {
    operation = store.lookup(message.username, message.region);
    void updates.check().catch(() => {});
  } else if (['LOCAL_LEET_LEADERS', 'LOCAL_LEET_COUNTRY_PAGE'].includes(message?.type) && page) {
    operation = contestData(message);
  } else if (message?.type === 'LOCAL_LEET_STATUS' && popup) {
    operation = updates.ready.then(async () => ({ ...updates.state, bundled: await store.metadata() }));
  } else if (message?.type === 'LOCAL_LEET_CHECK' && popup) {
    operation = updates.check({ force: true });
  } else return;
  operation.then(result => sendResponse({ ok: true, result }))
    .catch(() => sendResponse({ ok: false, error: 'Ranking data is unavailable. Saved data was preserved.' }));
  return true;
});
void start().catch(() => {});

let cachedCountry;
async function contestData(message) {
  const bundled = await store.metadata();
  const snapshots = await updates.getSnapshots();
  const snapshot = snapshots.find(s => s.meta.countryTables && Date.parse(s.meta.collectedAt) >= Date.parse(bundled.collectedAt))
    || { meta: bundled, baseUrl: store.baseUrl };
  const { meta } = snapshot;
  if (message.type === 'LOCAL_LEET_LEADERS') {
    return { leaders: meta.leaders, collectedAt: meta.collectedAt, snapshotId: meta.snapshotId };
  }
  const { country, page, snapshotId } = message;
  if (snapshotId !== meta.snapshotId || !/^[A-Z]{2}$/.test(country) || !Number.isSafeInteger(page) || page < 0)
    throw new Error('Invalid country page');
  const descriptor = meta.countryTables?.[country];
  if (!descriptor || !Number.isSafeInteger(descriptor.bytes) || descriptor.bytes < 1 || descriptor.bytes > 16_000_000)
    throw new Error('Invalid table');
  const key = meta.snapshotId + country;
  if (cachedCountry?.key !== key) {
    const rows = (async () => {
      const file = 'country-' + country + '.json.gz';
      const bytes = snapshot.remote ? await updates.request('snapshots/' + meta.snapshotId + '/' + file, descriptor.bytes)
        : await readBounded(await fetch(new URL(file, snapshot.baseUrl)), descriptor.bytes);
      if (bytes.length !== descriptor.bytes || await sha256(bytes) !== descriptor.sha256) throw new Error('Invalid table hash');
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const plain = await readBounded(new Response(stream), 64_000_000);
      return JSON.parse(new TextDecoder().decode(plain));
    })();
    cachedCountry = { key, rows };
    rows.catch(() => { if (cachedCountry?.rows === rows) cachedCountry = null; });
  }
  const rows = await cachedCountry.rows;
  return { rows: rows.slice(page * 25, (page + 1) * 25), pages: Math.ceil(rows.length / 25) };
}

