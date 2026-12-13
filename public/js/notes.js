// 貼文廚房 · 備註的輔助：語音輸入、常用片語
import { actions } from './base.js';
import { $, STORAGE_KEYS, escapeHtml, ic, load, save, saveInputs, toast } from './core.js';
import { updateDescCount } from './form.js';
import { checkBtnState } from './order.js';

const MAX_PHRASES = 12;
const MAX_PHRASE_LEN = 60;

function descChanged() {
    updateDescCount();
    checkBtnState();
    saveInputs();
}

// ===== 常用片語 =====
let phrases = [];

const cleanPhrases = list => [...new Set((Array.isArray(list) ? list : [])
    .filter(p => typeof p === 'string')
    .map(p => p.trim().slice(0, MAX_PHRASE_LEN))
    .filter(Boolean))].slice(0, MAX_PHRASES);

export const getPhrases = () => [...phrases];

export function mergePhrases(list) {
    const before = phrases.length;
    phrases = cleanPhrases([...phrases, ...cleanPhrases(list)]);
    if (phrases.length !== before) { save(STORAGE_KEYS.phrases, phrases); renderPhrases(); }
    return phrases.length - before;
}

export function renderPhrases() {
    $('phrase-chips').innerHTML = phrases.map((p, i) => `
        <span class="preset-chip" title="${escapeHtml(p)}">
            <button type="button" data-action="usePhrase" data-i="${i}">${escapeHtml(p.length > 14 ? p.slice(0, 14) + '…' : p)}</button>
            <button type="button" data-action="deletePhrase" data-i="${i}" aria-label="刪除片語「${escapeHtml(p)}」">${ic('x')}</button>
        </span>`).join('')
        + `<button type="button" data-action="savePhrase" class="btn-line px-2.5 py-1 text-xs" title="把備註裡選取的文字（沒選就是整段）存成片語">${ic('plus', 'mr-1')}存成片語</button>`;
}

actions.usePhrase = el => {
    const p = phrases[Number(el.dataset.i)];
    if (!p) return;
    const box = $('user-desc');
    const next = box.value && !/[\s，。！？、]$/.test(box.value) ? `${box.value}，${p}` : box.value + p;
    if (next.length > 1000) return toast('備註已經到 1000 字上限', 'error');
    box.value = next;
    descChanged();
};

actions.savePhrase = () => {
    const box = $('user-desc');
    const selected = box.value.slice(box.selectionStart, box.selectionEnd).trim();
    const text = (selected || box.value.trim());
    if (!text) return toast('先在備註打好要存的句子（也可以只選取其中一段）', 'info');
    if (text.length > MAX_PHRASE_LEN) return toast(`片語最多 ${MAX_PHRASE_LEN} 個字；可以先選取其中一段再按`, 'error');
    if (phrases.includes(text)) return toast('這句已經存過了', 'info');
    if (phrases.length >= MAX_PHRASES) return toast(`片語最多 ${MAX_PHRASES} 句，先刪掉用不到的`, 'error');
    phrases.push(text);
    save(STORAGE_KEYS.phrases, phrases);
    renderPhrases();
    toast('已存成片語，之後點一下就會帶入', 'success');
};

actions.deletePhrase = el => {
    const i = Number(el.dataset.i);
    if (!phrases[i]) return;
    phrases.splice(i, 1);
    save(STORAGE_KEYS.phrases, phrases);
    renderPhrases();
};

// ===== 語音輸入 =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;

function setMic(on) {
    const btn = $('mic-btn');
    btn.classList.toggle('recording', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = on ? `${ic('stop', 'mr-1')}停止` : `${ic('mic', 'mr-1')}用講的`;
}

export function stopMic() { if (rec) rec.stop(); }

actions.toggleMic = () => {
    if (rec) { rec.stop(); return; }
    if (!SR) return toast('這個瀏覽器不支援語音輸入', 'error');
    const box = $('user-desc');
    const base = box.value;
    let finals = '';
    rec = new SR();
    rec.lang = 'zh-TW';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = e => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
            const text = e.results[i][0].transcript;
            if (e.results[i].isFinal) finals += text; else interim += text;
        }
        box.value = (base + finals + interim).slice(0, 1000);
        updateDescCount();
    };
    rec.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('沒有麥克風權限，請在瀏覽器允許後再試', 'error');
        else if (e.error === 'no-speech') toast('沒聽到聲音，再按一次重試', 'info');
        else if (e.error !== 'aborted') toast('語音輸入中斷了，請再試一次', 'error');
    };
    rec.onend = () => {
        rec = null;
        setMic(false);
        box.value = (base + finals).slice(0, 1000);
        descChanged();
    };
    try {
        rec.start();
        setMic(true);
    } catch (e) {
        rec = null;
        toast('語音輸入無法啟動', 'error');
    }
};

export function setupNotes() {
    phrases = cleanPhrases(load(STORAGE_KEYS.phrases, []));
    renderPhrases();
    if (SR) { $('mic-btn').classList.remove('hidden'); setMic(false); }
}
