// 貼文廚房 · 留言回覆小幫手：貼上留言，用你的口吻給幾個回覆選項
import * as K from '../kitchen.js';
import { actions } from './base.js';
import { $, CHEAP_MODEL, addSpend, copyText, escapeHtml, fmtUsd, ic, state, toast, withClaude } from './core.js';
import { requireKey, showKeyModal } from './settings.js';
import { activeVoice } from './profiles.js';

let busy = false;
let replies = [];

const currentCaption = () => {
    const item = state.order?.items?.[0];
    return item ? item.versions[item.idx]?.caption || '' : '';
};

actions.showReply = () => {
    const has = !!currentCaption();
    $('reply-post-wrap').classList.toggle('hidden', !has);
    $('reply-use-post').checked = has;
    $('reply-modal').classList.remove('hidden');
    setTimeout(() => $('reply-comment').focus(), 50);
};
export function closeReply() { $('reply-modal').classList.add('hidden'); }
actions.closeReply = closeReply;

function renderReplies(cost) {
    $('reply-results').innerHTML = replies.map((r, i) => `
        <li class="border-[1.5px] border-[color:var(--rule)] rounded-lg p-3">
            <div class="flex items-center justify-between gap-2 mb-1">
                <span class="text-xs font-bold px-2 py-0.5 rounded bg-[color:var(--paper-2)]">${escapeHtml(r.tone || `選項 ${i + 1}`)}</span>
                <button type="button" data-action="copyReply" data-i="${i}" class="btn-line px-3 py-1.5 text-xs">${ic('copy', 'mr-1')}複製</button>
            </div>
            <p class="text-sm whitespace-pre-wrap break-words">${escapeHtml(r.text)}</p>
        </li>`).join('')
        + (cost ? `<li class="mono text-[10px] text-[color:var(--ink-3)] text-right">這次約 ${fmtUsd(cost.usd)}</li>` : '');
}

actions.copyReply = async el => {
    const r = replies[Number(el.dataset.i)];
    if (!r) return;
    const ok = await copyText(r.text);
    toast(ok ? '已複製回覆' : '複製失敗，請手動選取', ok ? 'success' : 'error');
};

actions.generateReplies = async () => {
    if (busy) return;
    const comment = $('reply-comment').value.trim();
    if (!comment) return toast('請先貼上要回覆的留言', 'error');
    if (!requireKey()) return;
    busy = true;
    const btn = $('reply-go');
    const label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `${ic('spinner', 'spin mr-1')}小編正在想…`;
    try {
        const r = await withClaude(client => K.suggestReplies(client, {
            model: state.cheapRefine ? CHEAP_MODEL : state.model,
            comment,
            note: $('reply-note').value.trim(),
            caption: $('reply-use-post').checked ? currentCaption() : '',
            voiceSamples: activeVoice()
        }));
        addSpend(r.cost, '回留言');
        replies = r.replies;
        renderReplies(r.cost);
    } catch (e) {
        console.error(e);
        toast(e.message || '產生回覆失敗，請稍後再試', 'error');
        if (/API Key/.test(e.message || '')) showKeyModal();
    } finally {
        busy = false;
        btn.disabled = false;
        btn.innerHTML = label;
    }
};
