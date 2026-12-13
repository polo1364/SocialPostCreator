// 貼文廚房 · 收據：畫出一張收據、版本切換、收藏、聊天草稿
import { $, LANGUAGES, PLATFORMS, QUICK_REFINES, STORAGE_KEYS, actions, allStyles, escapeHtml, ic, load, save, state, toast } from './core.js';
import { saveOrder } from './history.js';

export function charCountHtml(text, platform) {
    const len = [...text].length;
    const limit = PLATFORMS[platform || state.order?.platform]?.limit;
    if (!limit) return `字數 ${len}`;
    return `<span class="${len > limit ? 'over-limit' : ''}">字數 ${len}/${limit}${len > limit ? ' 超過上限' : ''}</span>`;
}

export function updateTicketBody(i) {
    const item = state.order?.items[i];
    const wrap = $(`ticket-${i}`);
    if (!item || !wrap) return;
    const v = item.versions[item.idx];
    const body = wrap.querySelector('.body');
    if (body) body.innerHTML = escapeHtml(v.caption) + (item.streaming ? '<span class="caret"></span>' : '');
    const tr = wrap.querySelector('.translation');
    if (tr) tr.textContent = v.translation || '';
    const count = wrap.querySelector('.char-count');
    if (count) count.innerHTML = charCountHtml(v.caption, v.platform);
    const styleEl = wrap.querySelector('.style-name');
    if (styleEl) styleEl.textContent = item.style || '…';
}

export function chatDraftKey(i) { return `${state.order?.historyId}-${i}`; }
export function getChatDraft(i) { return (load(STORAGE_KEYS.chatDrafts, {}) || {})[chatDraftKey(i)] || ''; }
export function setChatDraft(i, text) {
    const all = load(STORAGE_KEYS.chatDrafts, {}) || {};
    if (text) all[chatDraftKey(i)] = text; else delete all[chatDraftKey(i)];
    const keys = Object.keys(all);
    if (keys.length > 50) keys.slice(0, keys.length - 50).forEach(k => delete all[k]);
    save(STORAGE_KEYS.chatDrafts, all);
}

export function renderTicket(i) {
    const o = state.order;
    const item = o?.items[i];
    const wrap = $(`ticket-${i}`);
    if (!wrap || !item) return;
    const keepInput = wrap.querySelector('.chat-input')?.value || getChatDraft(i);
    const v = item.versions[item.idx];
    const total = item.versions.length;
    const styleEntry = Object.values(allStyles()).find(st => st.name === item.style);
    const locked = item.busy || item.streaming || o.streaming;
    const photo = o.photoUrls && o.photoUrls[0];
    const hasImages = !!(o.images && o.images.length);

    const thread = item.versions.slice(1).map((ver, k) => `
        <div class="bubble me">${escapeHtml(ver.instruction || '')}</div>
        <div class="bubble bot">${escapeHtml(ver.reply || '改好了！')} <button type="button" data-action="setVersion" data-i="${i}" data-v="${k + 1}">看 v${k + 2}</button></div>`).join('');

    wrap.innerHTML = `
        <div class="ticket">
        <div class="ticket-main">
        <div class="paper-wrap ticket-paper">
            <div class="paper receipt">
                <div class="hdr relative">
                    <p class="font-bold tracking-[.2em]">★ 貼文廚房 ★</p>
                    <p class="text-xs text-[color:var(--ink-3)]">POST KITCHEN · 內用</p>
                    <button type="button" class="fav-btn ${item.fav ? 'on' : ''} absolute right-0 top-0 text-xl" data-action="toggleFav" data-i="${i}" data-export-hide title="${item.fav ? '取消收藏' : '收藏'}" aria-pressed="${!!item.fav}">${ic(item.fav ? 'star' : 'star-o')}</button>
                </div>
                <hr class="rule">
                <div class="row"><span>單號 #${escapeHtml(o.orderNo)}-${i + 1}</span><span>${escapeHtml(o.timestamp || '')}</span></div>
                ${photo ? `<img src="${photo}" class="receipt-photo mt-3" alt="${escapeHtml(o.altTexts?.[0] || '主照片')}">` : ''}
                <hr class="rule">
                <div class="flex items-center justify-between gap-2">
                    <p class="font-black">${styleEntry ? styleEntry.emoji + ' ' : ''}<span class="style-name">${escapeHtml(item.style || '…')}</span> <span class="mono font-normal text-[color:var(--ink-3)]">×1</span></p>
                    <div class="flex items-center gap-1 mono text-xs text-[color:var(--ink-2)]" data-export-hide>
                        ${total > 1 ? `<button class="ver-btn" data-action="setVersion" data-i="${i}" data-v="${item.idx - 1}" ${item.idx === 0 || locked ? 'disabled' : ''} title="上一版">${ic('left')}</button>` : ''}
                        <span>v${item.idx + 1}${total > 1 ? `/${total}` : ''}</span>
                        ${total > 1 ? `<button class="ver-btn !w-auto px-1.5" data-action="openCompare" data-i="${i}" ${locked ? 'disabled' : ''} title="兩個版本並排比較">比較</button>` : ''}
                        ${total > 1 ? `<button class="ver-btn" data-action="setVersion" data-i="${i}" data-v="${item.idx + 1}" ${item.idx === total - 1 || locked ? 'disabled' : ''} title="下一版">${ic('right')}</button>` : ''}
                    </div>
                </div>
                <hr class="rule">
                <p class="body">${escapeHtml(v.caption)}${item.streaming ? '<span class="caret"></span>' : ''}</p>
                <div class="${o.language ? '' : 'hidden'}">
                    <p class="mono text-[10px] text-[color:var(--ink-3)] tracking-[.3em] text-center my-3">— ${escapeHtml(LANGUAGES[o.language] || '外語')} —</p>
                    <p class="translation">${escapeHtml(v.translation || '')}</p>
                </div>
                <hr class="rule">
                <div class="row">
                    <span class="char-count">${charCountHtml(v.caption, v.platform)}</span>
                    ${v.platform && v.platform !== o.platform && PLATFORMS[v.platform] ? `<span class="stamp">${PLATFORMS[v.platform].name}版</span>` : item.idx > 0 ? '<span class="stamp">已改單</span>' : ''}
                    <button type="button" data-action="copyCaption" data-i="${i}" class="btn-line px-3 py-1.5 text-xs" data-export-hide ${item.streaming ? 'disabled' : ''}>${ic('copy', 'mr-1')}<span>複製</span></button>
                </div>
                <div class="barcode mt-4"></div>
                <p class="text-center mono text-[10px] text-[color:var(--ink-3)] mt-1 tracking-[.3em]">THANK YOU · 謝謝光臨</p>
            </div>
        </div>
        </div>

        <div class="ticket-side">
        <div class="ticket-actions">
            <button type="button" data-action="openPublish" data-i="${i}" ${locked ? 'disabled' : ''}>${ic('facebook', 'mr-1')}準備發文</button>
            <button type="button" data-action="redoTicket" data-i="${i}" ${locked || !hasImages ? 'disabled' : ''} title="${hasImages ? '只重寫這一則' : '這張舊單沒有照片，無法重做'}">${ic('redo', 'mr-1')}重做這道</button>
            <button type="button" data-action="checkTicket" data-i="${i}" ${locked ? 'disabled' : ''} title="檢查錯字、容易過時的資訊與平台限制">${ic('check', 'mr-1')}發文前檢查</button>
            <button type="button" data-action="saveTicketImage" data-i="${i}" ${item.streaming ? 'disabled' : ''}>${ic('image', 'mr-1')}存成圖片</button>
        </div>
        <div class="adapt ${item.streaming ? 'hidden' : ''}">
            <span>改寫成</span>
            ${Object.entries(PLATFORMS).filter(([k]) => k !== 'general' && k !== (v.platform || o.platform)).map(([k, p]) => `<button type="button" data-action="adaptPlatform" data-i="${i}" data-v="${k}" ${locked ? 'disabled' : ''} title="把這一版改寫成適合${p.name}的寫法（存成新版本）">${ic(p.icon, 'mr-1')}${p.name}</button>`).join('')}
        </div>

        <div class="chat ${item.streaming ? 'hidden' : ''}">
            <div class="chat-head"><span class="avatar">編</span><span class="font-bold">小編阿文</span><span class="text-white/40">· 想怎麼改直接說</span></div>
            <div class="thread ${thread || item.busy ? '' : 'hidden'}">
                ${thread}
                ${item.busy && item.pending ? `<div class="bubble me">${escapeHtml(item.pending)}</div>` : ''}
                ${item.busy ? '<div class="bubble bot typing"><span></span><span></span><span></span></div>' : ''}
            </div>
            <div class="quick mb-2">${QUICK_REFINES.map(q => `<button type="button" data-action="quickRefine" data-i="${i}" data-v="${q}" ${locked ? 'disabled' : ''}>${q}</button>`).join('')}</div>
            <form class="flex gap-2" data-submit="sendRefine" data-i="${i}">
                <input class="chat-input" placeholder="例如：把冰淇淋寫進去、語氣再嗆一點" maxlength="300" aria-label="跟小編說想怎麼改" ${locked ? 'disabled' : ''}>
                <button type="submit" class="chat-send" ${locked ? 'disabled' : ''} title="送出">${ic('send', 'text-sm')}</button>
            </form>
        </div>
        </div>
        </div>`;
    const input = wrap.querySelector('.chat-input');
    if (input && keepInput && !locked) input.value = keepInput;
}

actions.setVersion = el => {
    const i = Number(el.dataset.i);
    const idx = Number(el.dataset.v);
    const item = state.order?.items[i];
    if (!item || idx < 0 || idx >= item.versions.length) return;
    item.idx = idx;
    renderTicket(i);
    saveOrder(state.order);
};

actions.toggleFav = el => {
    const i = Number(el.dataset.i);
    const item = state.order?.items[i];
    if (!item) return;
    item.fav = !item.fav;
    renderTicket(i);
    saveOrder(state.order);
    toast(item.fav ? '已收藏' : '已取消收藏', 'success');
};

