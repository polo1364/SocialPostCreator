// 在畫面出現前先套用深色紙張，避免先亮後暗閃一下（CSP 不允許 inline script，所以獨立成檔）
try {
    if (JSON.parse(localStorage.getItem('post_creator_theme')) === 'dark') document.documentElement.dataset.theme = 'dark';
} catch (e) { /* 讀不到就用預設 */ }
