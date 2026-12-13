// 貼文廚房 · 外觀：夜間紙張（深色）／一般紙張（淺色）
// 開啟頁面時由 public/theme-init.js 先套用，避免閃一下
import { $, STORAGE_KEYS, load, save } from './core.js';

export function applyTheme(theme) {
    if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
}

export function setupTheme() {
    const box = $('theme-dark');
    const theme = load(STORAGE_KEYS.theme, 'light') === 'dark' ? 'dark' : 'light';
    applyTheme(theme);
    box.checked = theme === 'dark';
    box.addEventListener('change', () => {
        const next = box.checked ? 'dark' : 'light';
        applyTheme(next);
        save(STORAGE_KEYS.theme, next);
    });
}
