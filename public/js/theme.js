// 貼文廚房 · 外觀：一般紙張（淺色）／夜間紙張（深色）／跟隨系統
// 開啟頁面時由 public/theme-init.js 先套用，避免閃一下
import { $, STORAGE_KEYS, load, save } from './core.js';

const MODES = ['light', 'dark', 'system'];
const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme(mode) {
    const dark = mode === 'dark' || (mode === 'system' && systemDark().matches);
    if (dark) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
}

export function setupTheme() {
    const select = $('theme-select');
    const stored = load(STORAGE_KEYS.theme, 'light');
    let mode = MODES.includes(stored) ? stored : 'light';
    applyTheme(mode);
    select.value = mode;
    select.addEventListener('change', () => {
        mode = MODES.includes(select.value) ? select.value : 'light';
        applyTheme(mode);
        save(STORAGE_KEYS.theme, mode);
    });
    // 跟隨系統時，系統切換深淺色就跟著變
    systemDark().addEventListener('change', () => { if (mode === 'system') applyTheme(mode); });
}
