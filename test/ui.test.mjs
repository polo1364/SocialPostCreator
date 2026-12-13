// 前端流程測試：用 jsdom 載入 index.html 與 public/app.js，實際點按鈕看畫面與狀態
// （不會呼叫 Claude；只測不用網路的互動）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
const { window } = dom;

// 把瀏覽器的全域物件借給 Node，讓前端模組可以照常執行
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
for (const name of ['window', 'document', 'localStorage', 'navigator', 'location', 'Event', 'CustomEvent', 'File', 'Blob', 'MutationObserver', 'HTMLElement', 'Node', 'getComputedStyle']) define(name, window[name]);
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
define('matchMedia', window.matchMedia);
define('confirm', () => true);
window.confirm = () => true;
window.HTMLElement.prototype.scrollIntoView = () => {};
window.scrollTo = () => {};
let urlSeq = 0;
URL.createObjectURL = () => `blob:test-${++urlSeq}`;
URL.revokeObjectURL = () => {};

const errors = [];
window.addEventListener('error', e => errors.push(e.error || e.message));

// jsdom 自己會觸發一次 DOMContentLoaded；等它過了再載入程式，初始化才不會跑兩次
if (document.readyState !== 'complete') await new Promise(r => window.addEventListener('load', r));
await import(pathToFileURL(path.join(root, 'public', 'app.js')).href);
const core = await import(pathToFileURL(path.join(root, 'public', 'js', 'core.js')).href);
const form = await import(pathToFileURL(path.join(root, 'public', 'js', 'form.js')).href);
const ord = await import(pathToFileURL(path.join(root, 'public', 'js', 'order.js')).href);
const hist = await import(pathToFileURL(path.join(root, 'public', 'js', 'history.js')).href);
document.dispatchEvent(new window.Event('DOMContentLoaded'));

const $ = id => document.getElementById(id);
const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
const q = sel => document.querySelector(sel);
const type = (el, value) => { el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); };
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));

test('頁面初始化：沒有錯誤，品項、平台、片語按鈕都畫出來', () => {
    assert.deepEqual(errors, []);
    assert.equal(document.querySelectorAll('#style-chips .menu-item').length, 14);
    assert.ok(q('#platform-chips .active'));
    assert.ok(q('[data-action=savePhrase]'));
    assert.equal($('order-summary').textContent, '1 則（幽默搞笑＋溫馨感性＋美食專家）');
});

test('index.html 裡每個 data-action／data-submit 都有對應的動作', () => {
    for (const el of document.querySelectorAll('[data-action]')) assert.equal(typeof core.actions[el.dataset.action], 'function', `沒有動作：${el.dataset.action}`);
    for (const el of document.querySelectorAll('[data-submit]')) assert.equal(typeof core.actions[el.dataset.submit], 'function', `沒有動作：${el.dataset.submit}`);
    for (const el of document.querySelectorAll('[data-backdrop]')) assert.equal(typeof core.actions[el.dataset.backdrop], 'function', `沒有動作：${el.dataset.backdrop}`);
});

test('品項：複選可指定主調，單選只留一種', () => {
    const chips = [...document.querySelectorAll('.main-chip')];
    assert.deepEqual(chips.map(c => c.textContent), ['幽默搞笑', '溫馨感性', '美食專家']);
    click(chips[2]);
    assert.deepEqual(core.state.styles, ['foodie', 'humorous', 'warm']);
    assert.equal(q('.main-chip.active').textContent, '美食專家');
    click($('mode-single'));
    assert.deepEqual(core.state.styles, ['foodie']);
    assert.ok($('blend-note').classList.contains('hidden'));
    assert.equal($('order-summary').textContent, '1 則（美食專家）');
    click($('mode-multi'));
    click(q('[data-action=toggleStyle][data-v=warm]'));
    assert.deepEqual(core.state.styles, ['foodie', 'warm']);
});

test('片語：存起來、帶入備註、刪除', () => {
    type($('user-desc'), '新品上市');
    click(q('[data-action=savePhrase]'));
    assert.equal(document.querySelectorAll('[data-action=usePhrase]').length, 1);
    type($('user-desc'), '早午餐');
    click(q('[data-action=usePhrase]'));
    assert.equal($('user-desc').value, '早午餐，新品上市');
    assert.equal($('desc-count').textContent, '8/1000');
    click(q('[data-action=deletePhrase]'));
    assert.equal(document.querySelectorAll('[data-action=usePhrase]').length, 0);
});

test('加點摘要與全部清除：填的內容清空、選項回到預設', async () => {
    click(q('[data-action=setRating][data-v="4"]'));
    click(q('[data-action=setPlatform][data-v=instagram]'));
    click(q('[data-action=setLanguage][data-v=ja]'));
    type($('hashtags-input'), '#台中');
    form.addImages([new window.File(['x'], 'a.jpg', { type: 'image/jpeg' })]);
    assert.equal(core.state.files.length, 1);
    await tick(500); // 自動存檔有延遲
    assert.equal($('extras-summary').textContent, '★★★★・Hashtag・附日文');
    click($('clear-form-btn'));
    assert.equal(core.state.files.length, 0);
    assert.equal($('user-desc').value, '');
    assert.equal(core.state.rating, 0);
    assert.equal(core.state.platform, 'facebook');
    assert.equal(core.state.language, '');
    assert.equal($('hashtags-input').value, '');
    assert.deepEqual(core.state.styles, ['humorous', 'warm', 'foodie']);
    assert.equal($('extras-summary').textContent, '店家、評分、口吻、Hashtag、外語');
    assert.equal(JSON.parse(localStorage.getItem('post_creator_description')), '');
});

test('出餐區：收據、改寫平台按鈕、版本切換、清除', () => {
    core.state.order = {
        historyId: 1, orderNo: '0001', model: 'claude-sonnet-5-5', platform: 'facebook', language: '', timestamp: 'now', analysis: null, context: {}, photoUrls: [], images: [],
        items: [{ style: '幽默搞笑＋溫馨感性', idx: 1, busy: false, streaming: false, fav: false, versions: [{ caption: '第一版', translation: '' }, { caption: 'x'.repeat(520), translation: '', instruction: '改寫成Threads版', reply: '好了', platform: 'threads' }] }]
    };
    hist.saveOrder(core.state.order, true); // 放進訂單紀錄，收藏才會被記住
    ord.renderOrder(false, false);
    assert.ok(!$('result-area').classList.contains('hidden'));
    assert.equal(document.querySelectorAll('#captions-container .receipt').length, 1);
    // 目前這版是 Threads：字數上限用 Threads 的，改寫按鈕不含 Threads
    assert.match(q('.char-count').textContent, /520\/500 超過上限/);
    assert.deepEqual([...document.querySelectorAll('[data-action=adaptPlatform]')].map(b => b.dataset.v), ['facebook', 'instagram', 'xiaohongshu']);
    assert.match(q('.receipt .stamp').textContent, /版$/);
    click(q('[data-action=setVersion][data-v="0"]'));
    assert.equal(q('.receipt .body').textContent, '第一版');
    assert.deepEqual([...document.querySelectorAll('[data-action=adaptPlatform]')].map(b => b.dataset.v).sort(), ['instagram', 'threads', 'xiaohongshu'].sort());
    click(q('[data-action=toggleFav]'));
    assert.equal(core.state.order.items[0].fav, true);
    click($('clear-result-btn'));
    assert.equal(core.state.order, null);
    assert.ok($('result-area').classList.contains('hidden'));
});

test('口吻：把收藏的貼文加進範例', () => {
    // 上一個測試收藏了「第一版」，已存進訂單紀錄
    click(q('[data-action=newVoice]'));
    click(q('[data-action=addFavsToVoice]'));
    assert.equal($('voice-input').value, '第一版');
    click(q('[data-action=addFavsToVoice]'));
    assert.equal($('voice-input').value, '第一版', '重複的不會再加');
    click(q('[data-action=closeVoiceModal]'));
});

test('店家查詢：多間分店先讓使用者選，選了才帶入，可以換一間', async () => {
    const K = await import(pathToFileURL(path.join(root, 'public', 'kitchen.js')).href);
    const candidates = K.normalizePlaceCandidates({ found: true, candidates: [
        { name: '老潮派', branch: '鳳山文龍店', location: '高雄市鳳山區文龍東路', source: 'https://example.com/a' },
        { name: '老潮派', branch: '左營店', location: '高雄市左營區' }
    ] }, 'store');
    core.state.apiKey = 'sk-ant-test';
    core.setClientForTest({ beta: { messages: { async create() { return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ found: true, candidates }) }], usage: { input_tokens: 1, output_tokens: 1 } }; } } } });
    type($('place-name'), '老潮派');
    await form.searchPlace();
    assert.equal(core.state.placeInfo, null);
    const options = [...document.querySelectorAll('[data-action=pickPlace]')];
    assert.equal(options.length, 2);
    assert.match(options[1].textContent, /老潮派 左營店/);
    assert.ok($('place-info-container').classList.contains('hidden'));
    click(options[1]);
    assert.equal(core.state.placeInfo.branch, '左營店');
    assert.equal($('place-display-name').textContent, '老潮派 左營店');
    assert.ok($('place-candidates').classList.contains('hidden'));
    assert.ok(!$('place-change-btn').classList.contains('hidden'));
    click($('place-change-btn'));
    assert.equal(core.state.placeInfo, null);
    click(document.querySelectorAll('[data-action=pickPlace]')[0]);
    assert.equal(core.state.placeInfo.branch, '鳳山文龍店');
    assert.ok(q('#place-details a[href="https://example.com/a"]'));
    click(q('[data-action=clearPlaceInfo]'));
    assert.equal(core.state.placeInfo, null);
    assert.ok($('place-change-btn').classList.contains('hidden'));
    core.setClientForTest(null);
});

test('設定：外觀、省錢模式、花費明細', () => {
    core.addSpend({ usd: 0.02, saved: 0.005, cacheReadTokens: 1000 }, '重做');
    click(q('[data-action=showKeyModal]'));
    assert.match($('spend-log-summary').textContent, /最近 \d+ 筆明細・快取省了 US\$0\.0050/);
    assert.match($('spend-log').textContent, /重做/);
    const select = $('theme-select');
    select.value = 'dark';
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(document.documentElement.dataset.theme, 'dark');
    assert.equal(JSON.parse(localStorage.getItem('post_creator_theme')), 'dark');
    select.value = 'system'; // 測試環境的系統是淺色
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(document.documentElement.dataset.theme, undefined);
    assert.deepEqual(errors, []);
});

test.after(() => window.close());
