import { icon } from './icons.js';
import { tools } from './tools.js';

const $ = (selector) => document.querySelector(selector);

const navEl = $('#nav');
const viewEl = $('#view');
const metaEl = $('#app-meta');
const themeBtn = $('#theme-toggle');

/* Tauri 全局 API（tauri.conf.json 中已开启 withGlobalTauri） */
const tauri = window.__TAURI__;
const appWindow = tauri?.window?.getCurrentWindow?.() ?? null;

/* ---------------- 主题按钮 ---------------- */
const THEME_VIEW = {
  system: { icon: 'monitor', label: '跟随系统' },
  light: { icon: 'sun', label: '浅色模式' },
  dark: { icon: 'moon', label: '深色模式' },
};

function paintThemeButton() {
  const view = THEME_VIEW[window.AppTheme.mode()];
  themeBtn.innerHTML = `${icon(view.icon)}<span>${view.label}</span>`;
}

themeBtn.addEventListener('click', () => window.AppTheme.cycle());
document.addEventListener('themechange', paintThemeButton);

/* ---------------- 窗口控制 ---------------- */
$('#win-min').addEventListener('click', () => appWindow?.minimize());
$('#win-max').addEventListener('click', () => appWindow?.toggleMaximize());
$('#win-close').addEventListener('click', () => appWindow?.close());

/* ---------------- 导航 ---------------- */
function renderNav() {
  navEl.innerHTML = tools
    .map(
      (tool) =>
        `<a class="nav__item" href="#/${tool.id}" data-id="${tool.id}">${icon(tool.icon)}<span>${tool.name}</span></a>`,
    )
    .join('');
}

/* ---------------- 占位视图 ---------------- */
function toolView(tool) {
  return `
    <div class="stub">
      <span class="stub__icon">${icon(tool.icon, 24)}</span>
      <h2 class="stub__title">${tool.name} · 待实现</h2>
      <p class="stub__desc">
        基础框架已经就绪。在 <code>src/js/tools.js</code> 中为它补充视图函数，
        并在 <code>src/js/main.js</code> 挂载交互事件，即可在此渲染具体功能。
      </p>
      <code class="stub__route">#/${tool.id}</code>
    </div>
  `;
}

/* ---------------- 路由（基于 hash，默认打开 JSON 工具） ---------------- */
const DEFAULT_TOOL = tools[0].id;

function currentTool() {
  const id = decodeURIComponent(location.hash.replace(/^#\/?/, '')) || DEFAULT_TOOL;
  return tools.find((tool) => tool.id === id) ?? tools[0];
}

function render() {
  const tool = currentTool();

  document.body.dataset.page = tool.id;
  document.title = 'heapbox';

  navEl.querySelectorAll('.nav__item').forEach((item) => {
    item.classList.toggle('is-active', item.dataset.id === tool.id);
  });

  viewEl.innerHTML = tool.view ? tool.view() : toolView(tool);
  viewEl.scrollTop = 0;

  tool.mount?.(viewEl);
}

window.addEventListener('hashchange', render);

/* ---------------- 应用信息 ---------------- */
async function loadAppInfo() {
  if (!tauri?.core?.invoke) return;
  try {
    const info = await tauri.core.invoke('app_info');
    metaEl.textContent = `v${info.version}`;
    metaEl.title = `${info.name} · Tauri ${info.tauriVersion} · ${info.os}/${info.arch}`;
  } catch (error) {
    console.error('app_info failed:', error);
  }
}

/* ---------------- 启动 ---------------- */
if (!location.hash) {
  history.replaceState(null, '', `#/${DEFAULT_TOOL}`);
}
paintThemeButton();
renderNav();
render();
loadAppInfo();
