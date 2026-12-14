import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

test('contest card shows country podium, preserves rank gaps and restores global controls', async t => {
  const dom = new JSDOM('<aside><div>Global Ranking</div><a href="/u/global/">Global player</a></aside>',
    { url: 'https://leetcode.com/contest/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  t.after(() => window.close());
  const { document } = window;
  // jsdom does not implement native dialog methods.
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new window.Event('close'));
  };
  window.fetch = async (_url, options) => {
    const {query, variables} = JSON.parse(options.body);
    let data = {};
    if (query.includes('ContestViewer')) {
      assert.equal(options.credentials, 'same-origin');
      data = {userStatus: {isSignedIn: true, username: 'viewer'}};
    } else if (query.includes('ContestCountry')) {
      assert.equal(variables.name, 'viewer');
      data = {matchedUser: {profile: {countryCode: 'EG'}}};
    }
    return {ok:true, json:async () => ({data})};
  };
  window.chrome = { runtime: { sendMessage: async msg => msg.type === 'LOCAL_LEET_COUNTRY_PAGE' ? ({ok:true,result:{rows:[[26,'US:Next',1800]],pages:2}}) : ({ ok: true, result: {
    collectedAt: '2026-12-01', leaders: { EG: [[1,'US:Alice',2300],[3,'CN-SLUG:bob',2100],[4,'US:Eve',2020]] }
  } }) } };
  window.eval(await readFile(new URL('../extension/contest.js', import.meta.url), 'utf8'));
  const button = document.querySelector('button.ll-bronze');
  assert.equal(button.previousElementSibling.textContent, 'Global Ranking');
  button.click();
  await new Promise(resolve => setTimeout(resolve, 20));
  const select = document.querySelector('select');
  assert.equal(select.value, 'EG');
  const board = document.querySelector('.ll-local-card');
  assert.deepEqual([...board.querySelectorAll('a b')].map(el => el.textContent), ['#1','#3','#4']);
  assert.equal(board.querySelector('[data-rank="3"]').href, 'https://leetcode.cn/u/bob/');
  assert.ok(document.querySelector('aside').classList.contains('ll-global-hidden'));
  board.querySelector('.ll-more').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  const dialog = document.querySelector('dialog');
  assert.match(dialog.textContent, /Page 1 of 2/);
  dialog.querySelector('footer button:last-child').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(dialog.textContent, /Page 2 of 2/);
  assert.equal(dialog.querySelector('footer button:last-child').disabled, true);
  dialog.querySelector('button').click();
  board.querySelector('button').click();
  assert.equal(document.querySelector('aside').classList.contains('ll-global-hidden'), false);
  assert.equal(document.querySelector('dialog[open]'), null);
  assert.equal(document.querySelector('aside > a').textContent, 'Global player');
});
