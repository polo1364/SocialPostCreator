// 貼文廚房 · 出單與出餐區：串流、收據、微調、重做
import * as K from '../kitchen.js';
import { budgetAllows } from './profiles.js';
import { $, CHEAP_MODEL, LANGUAGES, MODELS, PLATFORMS, STORAGE_KEYS, actions, addSpend, escapeHtml, fmtUsd, ic, imagePayload, load, renderOrderCost, save, state, styleKeyByName, toast, withClaude } from './core.js';
import { requireKey, showKeyModal } from './settings.js';
import { activeHashtags, prepareImage } from './form.js';
import { activeVoice } from './profiles.js';
import { openPublish } from './publish.js';
import { forgetOrder, persistPhotos, rememberOrder, rememberOrderSoon, saveOrder } from './history.js';
import { renderTicket, setChatDraft, updateTicketBody } from './ticket.js';

// ===== 串流 =====
export async function streamCaption(opts, onPartial) {
    return withClaude(client => K.streamCaptions(client, { ...opts, model: state.model }, onPartial));
}

// ===== 出單 =====
export function checkBtnState() {
    const missing = [];
    if (!state.apiKey) missing.push('設定 API Key');
    if (!state.files.length) missing.push('照片');
    if (!$('user-desc').value.trim()) missing.push('備註');
    if (!navigator.onLine) missing.unshift('網路連線');
    $('generate-btn').disabled = state.generating || missing.length > 0;
    $('generate-label').textContent = state.generating ? '出單中…' : '送出點單';
    $('generate-hint').textContent = missing.length ? `還缺：${missing.join('、')}` : '';
    $('regen-btn').disabled = $('generate-btn').disabled;
}

// 出單完成時在收據蓋一個「出餐」章（重新渲染後就消失，不會存進圖片）
function stampDone() {
    const receipt = $('ticket-0')?.querySelector('.receipt');
    if (!receipt) return;
    const s = document.createElement('span');
    s.className = 'stamp stamp-done';
    s.dataset.exportHide = '';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = '出餐';
    receipt.appendChild(s);
}

export function nextOrderNo() {
    const n = (Number(load(STORAGE_KEYS.orderNo, 0)) || 0) + 1;
    save(STORAGE_KEYS.orderNo, n);
    return String(n).padStart(4, '0');
}

export function releaseOrder(o) { (o?.photoUrls || []).forEach(u => URL.revokeObjectURL(u)); }

export function commonOpts(o) {
    return {
        platform: o.platform,
        language: o.language || '',
        voiceSamples: activeVoice(),
        hashtags: activeHashtags(),
        placeInfo: o.context.placeInfo || null,
        rating: o.context.rating || 0,
        customStyles: state.customStyles,
        cacheImages: true
    };
}

export async function generateCaption() {
    if (state.generating) return;
    if (!requireKey()) return;
    if (!state.files.length) return toast('請先放照片', 'error');
    const desc = $('user-desc').value.trim();
    if (!desc) return toast('請寫一下備註', 'error');
    if (!budgetAllows()) return;

    state.generating = true;
    checkBtnState();
    const model = MODELS.find(m => m.id === state.model);
    $('loading-title').textContent = '主廚正在看照片…';
    $('loading-sub').textContent = `主廚 ${model ? model.label : state.model}，看完就開始邊寫邊印`;
    $('loading').classList.remove('hidden');
    $('result-area').classList.add('hidden');
    $('loading').scrollIntoView({ behavior: 'smooth', block: 'center' });

    let order = null;
    try {
        const images = await Promise.all(state.files.map(({ file }) => prepareImage(file)));
        releaseOrder(state.order);
        order = {
            historyId: Date.now(),
            orderNo: nextOrderNo(),
            model: state.model,
            platform: state.platform,
            language: state.language,
            timestamp: new Date().toLocaleString('zh-TW', { hour12: false }),
            analysis: null,
            altTexts: [],
            context: { description: desc, placeInfo: state.placeInfo, rating: state.rating },
            cost: 0,
            images,
            photoUrls: images.map(b => URL.createObjectURL(b)),
            items: [],
            streaming: true
        };
        state.order = order;
        rememberOrder(order, true);
        persistPhotos(order);

        const opts = {
            images: await imagePayload(images),
            description: desc,
            styles: state.styles,
            ...commonOpts(order)
        };

        let shown = false;
        const final = await streamCaption(opts, partial => {
            if (state.order !== order) return;
            if (!shown && ((partial.captions || []).length || partial.analysis?.summary)) {
                shown = true;
                $('loading').classList.add('hidden');
                renderOrder(false);
            }
            applyPartial(order, partial);
        });

        order.model = final.model || order.model;
        order.analysis = final.imageAnalysis || order.analysis;
        order.altTexts = final.altTexts || [];
        order.items = final.captions.map(c => ({ style: c.style || '', versions: [{ caption: c.caption, translation: c.translation || '' }], idx: 0, busy: false, streaming: false, fav: false }));
        order.streaming = false;
        if (state.order === order) { renderOrder(!shown, !shown); stampDone(); }
        addSpend(final.cost, '出單');
        saveOrder(order, true);
        rememberOrder(order);
        toast(`出單完成${final.cost ? `（${fmtUsd(final.cost.usd)}）` : ''}`, 'success');
    } catch (e) {
        console.error(e);
        toast(e.message || '出單失敗，請稍後再試', 'error');
        if (order && state.order === order) {
            if (!order.items.some(it => it.versions[0].caption)) {
                $('result-area').classList.add('hidden');
                forgetOrder(order);
            } else {
                // 印到一半失敗：保留已印好的部分，存進訂單紀錄
                order.streaming = false;
                order.items.forEach(it => { it.streaming = false; });
                renderOrder(false, false);
                saveOrder(order, true);
                rememberOrder(order);
            }
        }
        if (/API Key/.test(e.message || '')) showKeyModal();
    } finally {
        state.generating = false;
        $('loading').classList.add('hidden');
        checkBtnState();
    }
}
actions.generateCaption = generateCaption;

export function applyPartial(order, partial) {
    rememberOrderSoon(order);
    if (partial.analysis?.summary) {
        order.analysis = partial.analysis;
        renderAnalysis(order.analysis);
    }
    const caps = partial.captions || [];
    if (caps.length < order.items.length) {
        order.items = [];
        $('captions-container').innerHTML = '';
    }
    caps.forEach((c, i) => {
        let item = order.items[i];
        if (!item) {
            item = order.items[i] = { style: c.style || '', versions: [{ caption: c.caption || '', translation: c.translation || '' }], idx: 0, busy: false, streaming: true, fav: false };
            order.items.forEach((it, k) => { if (k < i && it.streaming) { it.streaming = false; renderTicket(k); } });
            const wrap = document.createElement('div');
            wrap.id = `ticket-${i}`;
            wrap.className = 'print-in';
            $('captions-container').appendChild(wrap);
            renderTicket(i);
        } else {
            item.style = c.style || item.style;
            item.versions[0].caption = c.caption || '';
            item.versions[0].translation = c.translation || '';
            updateTicketBody(i);
        }
    });
    $('result-title').textContent = caps.length ? `出單中…已印 ${caps.length} 張` : '主廚看完照片了，準備出單…';
}

// ===== 出餐區 =====
actions.clearResult = () => {
    const o = state.order;
    if (!o) return;
    if (o.streaming || state.generating) return toast("出單中，等印完再清除", "info");
    releaseOrder(o);
    forgetOrder(o);
    state.order = null;
    $("result-area").classList.add("hidden");
    $("captions-container").innerHTML = "";
    $("analysis-container").classList.add("hidden");
    toast("已清除出餐區，這張單還在訂單紀錄裡", "success");
    $("order-form").scrollIntoView({ behavior: "smooth", block: "start" });
};

export function renderOrder(animate = false, scroll = true) {
    const o = state.order;
    if (!o) return;
    const model = MODELS.find(m => m.id === o.model);
    const platform = PLATFORMS[o.platform];
    $('result-title').textContent = o.streaming ? '出單中…' : '你的貼文好了';
    $('result-meta').textContent = [`#${o.orderNo}`, model && model.label, platform && o.platform !== 'general' ? platform.name : null, o.language ? `附${LANGUAGES[o.language]}` : null, o.context?.placeInfo?.name, o.timestamp].filter(Boolean).join(' · ');
    renderOrderCost();
    renderAnalysis(o.analysis);
    $('captions-container').innerHTML = o.items.map((_, i) => `<div id="ticket-${i}" class="${animate ? 'print-in' : ''}"></div>`).join('');
    o.items.forEach((_, i) => {
        if (animate) $(`ticket-${i}`).style.animationDelay = `${i * 0.18}s`;
        renderTicket(i);
    });
    $('copyall-btn').disabled = !!o.streaming;
    $('clear-result-btn').disabled = !!o.streaming;
    $('result-area').classList.remove('hidden');
    if (scroll) setTimeout(() => $('result-area').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

export function renderAnalysis(a) {
    const box = $('analysis-container');
    if (!a || !a.summary) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const chips = arr => (Array.isArray(arr) ? arr : []).filter(Boolean).map(t => `<span class="note-chip">${escapeHtml(t)}</span>`).join(' ');
    const row = (label, content) => (content ? `<div class="flex gap-2 items-start"><span class="mono text-xs font-bold w-10 shrink-0 pt-0.5">${label}</span><div class="flex flex-wrap gap-1.5">${content}</div></div>` : '');
    box.innerHTML = `
        <div class="note">
            <div class="flex items-center justify-between gap-2 mb-2">
                <p class="font-black">${ic('eye', 'mr-1')}主廚筆記：照片裡看到的</p>
                <span class="mono text-[10px] opacity-60">看錯了？補進備註後整單重做</span>
            </div>
            <p class="text-sm mb-2">${escapeHtml(a.summary)}</p>
            <div class="space-y-1.5 text-sm">
                ${row('主體', chips(a.subjects))}
                ${row('文字', chips(a.visible_text))}
                ${row('場景', a.setting ? chips([a.setting]) : '')}
                ${row('氛圍', a.mood ? chips([a.mood]) : '')}
                ${row('細節', chips(a.details))}
            </div>
        </div>`;
    box.classList.remove('hidden');
}

actions.quickRefine = el => refineCaption(Number(el.dataset.i), el.dataset.v);
actions.sendRefine = form => {
    const input = form.querySelector('.chat-input');
    const text = (input?.value || '').trim();
    if (!text) return toast('先跟小編說想怎麼改', 'error');
    input.value = '';
    setChatDraft(Number(form.dataset.i), '');
    refineCaption(Number(form.dataset.i), text);
};

// 把目前這一版改寫成另一個平台的寫法（存成新版本，原本的還在）
actions.adaptPlatform = el => {
    const p = PLATFORMS[el.dataset.v];
    if (!p) return;
    refineCaption(Number(el.dataset.i), `改寫成適合${p.name}的版本：依這個平台的長度、換行與 Hashtag 習慣調整，內容與事實不變`, el.dataset.v);
};

export async function refineCaption(i, instruction, targetPlatform) {
    const o = state.order;
    const item = o?.items[i];
    if (!item || item.busy || item.streaming) return;
    if (!requireKey()) return;
    const base = item.versions[item.idx];
    const historySteps = item.versions.slice(1, item.idx + 1).filter(v => v.instruction && v.instruction !== '重做這道').map(v => ({ instruction: v.instruction }));
    item.busy = true;
    item.pending = instruction;
    renderTicket(i);
    try {
        const data = await withClaude(client => K.refineCaption(client, {
            model: state.cheapRefine ? CHEAP_MODEL : state.model,
            caption: base.caption,
            style: item.style,
            instruction,
            description: o.context?.description || '',
            imageAnalysis: o.analysis,
            placeInfo: o.context?.placeInfo || null,
            rating: o.context?.rating || 0,
            platform: targetPlatform || base.platform || o.platform,
            language: o.language || '',
            voiceSamples: activeVoice(),
            hashtags: activeHashtags(),
            history: historySteps
        }));
        addSpend(data.cost, targetPlatform ? '改寫平台' : '微調');
        const platform = targetPlatform || base.platform;
        item.versions.push({ caption: data.caption, translation: data.translation || '', instruction: targetPlatform ? `改寫成${PLATFORMS[targetPlatform].name}版` : instruction, reply: data.reply, ...(platform ? { platform } : {}) });
        item.idx = item.versions.length - 1;
        saveOrder(o);
    } catch (e) {
        console.error(e);
        toast(e.message || '修改失敗，請稍後再試', 'error');
        if (/API Key/.test(e.message || '')) showKeyModal();
    } finally {
        item.busy = false;
        item.pending = null;
        if (state.order === o) renderTicket(i);
    }
}

actions.redoTicket = async el => {
    const i = Number(el.dataset.i);
    const o = state.order;
    const item = o?.items[i];
    if (!item || item.busy || item.streaming || !o.images?.length) return;
    if (!requireKey()) return;
    // 融合的風格名稱是「幽默搞笑＋溫馨感性」，拆回各自的 key
    const styleKeys = String(item.style || '').split(K.STYLE_JOINER).map(n => styleKeyByName(n.trim()));
    if (!styleKeys.length || styleKeys.some(k => !k)) return toast('這道的風格無法辨識，請用整單重做', 'error');

    const opts = {
        images: await imagePayload(o.images),
        description: o.context?.description || '',
        redoStyle: styleKeys,
        avoidCaption: item.versions[item.idx].caption,
        ...commonOpts(o)
    };

    const prevIdx = item.idx;
    item.versions.push({ caption: '', translation: '', instruction: '重做這道', reply: '重新出了一張新的' });
    item.idx = item.versions.length - 1;
    item.streaming = true;
    renderTicket(i);
    try {
        const final = await streamCaption(opts, partial => {
            const c = (partial.captions || [])[0];
            item.versions[item.idx].caption = c?.caption || '';
            item.versions[item.idx].translation = c?.translation || '';
            if (state.order === o) updateTicketBody(i);
        });
        const c = final.captions[0];
        item.versions[item.idx].caption = c.caption;
        item.versions[item.idx].translation = c.translation || '';
        addSpend(final.cost, '重做');
        saveOrder(o);
        toast(`重做好了${final.cost ? `（${fmtUsd(final.cost.usd)}）` : ''}`, 'success');
    } catch (e) {
        console.error(e);
        item.versions.pop();
        item.idx = prevIdx;
        toast(e.message || '重做失敗，請稍後再試', 'error');
        if (/API Key/.test(e.message || '')) showKeyModal();
    } finally {
        item.streaming = false;
        if (state.order === o) renderTicket(i);
    }
};
