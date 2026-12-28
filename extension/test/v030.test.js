// 0.3.0: the badge recount queue (bg.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('0.3.0 bg: badge recounts run one at a time and the newest state always wins', async () => {
  const src = fs.readFileSync(new URL('../src/bg.js', import.meta.url), 'utf8');
  const m = src.replace(/\r/g, '').match(/let badgeRun = null, badgeAgain = false;\nfunction badge\(\) \{[\s\S]*?\n\}\n(?=async function badgeOnce)/); assert.ok(m, 'badge queue in bg.js');
  let waiting = 0, shown = null, running = 0, maxRun = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // a recount reads the count, then takes a while to write it (as chrome.action does); the first one is the slowest
  let n = 0;
  const badgeOnce = async () => { running++; maxRun = Math.max(maxRun, running); const v = waiting; await sleep(n++ === 0 ? 40 : 5); shown = v; running--; };
  const badge = new Function('badgeOnce', m[0] + 'return badge;')(badgeOnce);
  const p1 = badge();                       // starts with 0 waiting
  waiting = 1; const p2 = badge();          // a request arrives during the slow recount
  await Promise.all([p1, p2]);
  assert.equal(shown, 1, 'the badge shows the waiting request'); assert.equal(maxRun, 1, 'never two at once');
  waiting = 0; await badge(); assert.equal(shown, 0);
});
