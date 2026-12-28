/* 主题管理：system / light / dark，首帧绘制前生效，避免闪烁 */
(function () {
  'use strict';

  const KEY = 'heapbox.theme';
  const MODES = ['system', 'light', 'dark'];
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  let mode = 'system';
  try {
    const saved = localStorage.getItem(KEY);
    if (MODES.includes(saved)) mode = saved;
  } catch (_) {
    /* 存储不可用时退回默认值 */
  }

  const effective = () => (mode === 'system' ? (media.matches ? 'dark' : 'light') : mode);

  function apply() {
    root.dataset.theme = effective();
  }

  function emit() {
    document.dispatchEvent(new CustomEvent('themechange'));
  }

  apply();

  // 跟随系统时，实时响应系统深浅色切换
  media.addEventListener('change', () => {
    if (mode === 'system') {
      apply();
      emit();
    }
  });

  function set(next) {
    if (!MODES.includes(next)) return;
    mode = next;
    try {
      localStorage.setItem(KEY, next);
    } catch (_) {
      /* ignore */
    }
    apply();
    emit();
  }

  window.AppTheme = {
    mode: () => mode,
    effective,
    set,
    /** 依次切换：跟随系统 → 浅色 → 深色 → 跟随系统 */
    cycle() {
      set(MODES[(MODES.indexOf(mode) + 1) % MODES.length]);
    },
  };
})();
