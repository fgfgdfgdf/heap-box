/**
 * JSON 工具：格式化（可折叠节点）/ 压缩 / 转义 / 反转义
 * 左侧输入、右侧输出，纯本地处理，无网络请求。
 */

const MAX_TREE_CHARS = 150_000;

const SAMPLE = `{
  "name": "heapbox",
  "version": "0.1.0",
  "active": true,
  "release": 1735209600,
  "metadata": {
    "platform": "Windows",
    "framework": "Tauri 2 + Rust",
    "tags": ["json", "timestamp", "base64"]
  },
  "tools": [
    { "id": "json", "name": "JSON 工具", "enabled": true },
    { "id": "timestamp", "name": "时间戳转换", "enabled": false }
  ],
  "note": null
}`;

// 模块级状态：在工具页之间切换时保留输入与选项
const state = {
  op: 'format',
  indent: '2',
  unquoted: false,
  input: '',
};

export function view() {
  return `
    <div class="tool-page">
      <div class="toolbar">
        <div class="segmented" role="tablist" aria-label="操作类型">
          <button class="segmented__btn" type="button" role="tab" data-op="format">JSON 格式化</button>
          <button class="segmented__btn" type="button" role="tab" data-op="minify">JSON 压缩</button>
          <button class="segmented__btn" type="button" role="tab" data-op="escape">JSON 转义</button>
          <button class="segmented__btn" type="button" role="tab" data-op="unescape">JSON 反转义</button>
        </div>

        <div class="toolbar__actions">
          <div class="toolbar__group" data-format-only>
            <label class="toolbar__label" for="json-indent">缩进</label>
            <select class="select" id="json-indent" aria-label="缩进方式">
              <option value="2">2 空格</option>
              <option value="4">4 空格</option>
              <option value="tab">Tab</option>
            </select>
            <button class="btn" type="button" data-action="expand-all">展开全部</button>
            <button class="btn" type="button" data-action="collapse-all">折叠全部</button>
          </div>

          <label class="check" data-escape-only hidden>
            <input type="checkbox" id="json-unquoted" /> 不含外侧引号
          </label>

          <button class="btn" type="button" data-action="sample">示例</button>
          <button class="btn" type="button" data-action="clear">清空</button>
        </div>
      </div>

      <div class="status" id="json-status" role="status">等待输入</div>

      <div class="split">
        <section class="pane">
          <div class="pane__head">
            <span>输入</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="json-in-meta">0 字符</span>
              <button class="pane__copy" type="button" data-action="copy-input" title="复制输入">复制</button>
            </div>
          </div>
          <textarea
            class="pane__editor"
            id="json-input"
            spellcheck="false"
            autocomplete="off"
            placeholder="粘贴 JSON 字符串或任意文本..."
          ></textarea>
        </section>

        <section class="pane">
          <div class="pane__head">
            <span>输出</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="json-out-meta">—</span>
              <button class="pane__copy" type="button" data-action="copy-output" title="复制输出">复制</button>
            </div>
          </div>
          <div class="pane__output" id="json-output">
            <div class="pane__empty">输入内容后在此查看结果</div>
          </div>
        </section>
      </div>
    </div>
  `;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function renderPrimitive(value, keyLabel, comma) {
  const type = typeof value;
  const cls = value === null
    ? 'j-null'
    : type === 'string'
      ? 'j-string'
      : type === 'number'
        ? 'j-number'
        : 'j-boolean';
  const key = keyLabel == null
    ? ''
    : `<span class="jkey">${escapeHtml(keyLabel)}</span><span class="jpunct">: </span>`;
  return `${key}<span class="jval ${cls}">${escapeHtml(JSON.stringify(value))}</span>${
    comma ? '<span class="jpunct">,</span>' : ''
  }`;
}

/** 构建可折叠、带语法着色的 JSON 节点树 */
function renderNode(value, keyLabel, comma) {
  if (value === null || typeof value !== 'object') {
    return renderPrimitive(value, keyLabel, comma);
  }

  const isArray = Array.isArray(value);
  const entries = isArray ? value : Object.entries(value);
  const open = isArray ? '[' : '{';
  const close = isArray ? ']' : '}';
  const key = keyLabel == null
    ? ''
    : `<span class="jkey">${escapeHtml(keyLabel)}</span><span class="jpunct">: </span>`;

  if (entries.length === 0) {
    return `${key}<span class="jbrace">${open}${close}</span>${
      comma ? '<span class="jpunct">,</span>' : ''
    }`;
  }

  const rows = entries
    .map((item, index) => {
      const childKey = isArray ? null : JSON.stringify(item[0]);
      const childValue = isArray ? item : item[1];
      return `<div class="jrow">${renderNode(childValue, childKey, index < entries.length - 1)}</div>`;
    })
    .join('');

  return `<div class="jnode">
    <div class="jhead">
      <button class="jtoggle" type="button" aria-label="折叠或展开节点" aria-expanded="true" title="折叠/展开">▾</button>
      ${key}<span class="jbrace">${open}</span><span class="jsummary">… ${entries.length} 项 ${close}${comma ? ',' : ''}</span>
    </div>
    <div class="jbody">${rows}</div>
    <div class="jclose"><span class="jbrace">${close}</span>${comma ? '<span class="jpunct">,</span>' : ''}</div>
  </div>`;
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {
    /* 回退到 execCommand */
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.className = 'clipboard-tmp';
  document.body.appendChild(helper);
  helper.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    /* ignore */
  }
  helper.remove();
  return ok;
}

export function mount(root) {
  const input = root.querySelector('#json-input');
  const output = root.querySelector('#json-output');
  const status = root.querySelector('#json-status');
  const inMeta = root.querySelector('#json-in-meta');
  const outMeta = root.querySelector('#json-out-meta');
  const indentSelect = root.querySelector('#json-indent');
  const unquoted = root.querySelector('#json-unquoted');
  const formatOnly = root.querySelector('[data-format-only]');
  const escapeOnly = root.querySelector('[data-escape-only]');
  const segmented = root.querySelector('.segmented');
  const copyInputBtn = root.querySelector('[data-action="copy-input"]');
  const copyOutputBtn = root.querySelector('[data-action="copy-output"]');

  let lastOutput = '';
  let debounce = 0;

  const indentUnit = () => (state.indent === 'tab' ? '\t' : Number(state.indent));

  function syncControls() {
    segmented.querySelectorAll('.segmented__btn').forEach((btn) => {
      const active = btn.dataset.op === state.op;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    formatOnly.hidden = state.op !== 'format';
    escapeOnly.hidden = state.op !== 'escape';
    indentSelect.value = state.indent;
    unquoted.checked = state.unquoted;
  }

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function syncCopyButtons() {
    copyInputBtn.disabled = !input.value;
    copyOutputBtn.disabled = !lastOutput;
  }

  function showError(message, hint, failLabel) {
    lastOutput = '';
    outMeta.textContent = failLabel;
    output.innerHTML = `<div class="pane__error">${escapeHtml(message)}${
      hint ? `<br>${escapeHtml(hint)}` : ''
    }</div>`;
    setStatus(`${failLabel}${hint}`, true);
    syncCopyButtons();
  }

  function process() {
    const raw = input.value;
    state.input = raw;
    inMeta.textContent = `${raw.length} 字符`;
    syncCopyButtons();

    if (!raw.trim()) {
      lastOutput = '';
      outMeta.textContent = '—';
      output.innerHTML = '<div class="pane__empty">输入内容后在此查看结果</div>';
      setStatus('等待输入');
      syncCopyButtons();
      return;
    }

    // 转义模式：把任意文本转成可嵌入 JSON 的字符串字面量
    if (state.op === 'escape') {
      let text = JSON.stringify(raw);
      if (state.unquoted) text = text.slice(1, -1);
      lastOutput = text;
      outMeta.textContent = `${text.length} 字符`;
      output.innerHTML = `<pre class="pane__code">${escapeHtml(text)}</pre>`;
      setStatus('已转义为 JSON 字符串');
      syncCopyButtons();
      return;
    }

    // 反转义模式：把 JSON 字符串字面量（含或不含外侧引号）还原为原始文本
    if (state.op === 'unescape') {
      const trimmed = raw.trim();
      let text;
      try {
        if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
          const parsed = JSON.parse(trimmed);
          if (typeof parsed !== 'string') throw new Error('输入不是 JSON 字符串字面量');
          text = parsed;
        } else {
          text = JSON.parse(`"${trimmed}"`);
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        showError(msg.replace(/\s*\(line\s+\d+\s+column\s+\d+\)/i, ''), '', 'JSON 反转义失败');
        return;
      }
      lastOutput = text;
      outMeta.textContent = `${text.length} 字符`;
      output.innerHTML = `<pre class="pane__code">${escapeHtml(text)}</pre>`;
      setStatus('已反转义为原始文本');
      syncCopyButtons();
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const cleanMsg = msg.replace(/\s*\(line\s+\d+\s+column\s+\d+\)/i, '');
      const match = /position\s+(\d+)/i.exec(cleanMsg);
      let hint = '';
      if (match) {
        const before = raw.slice(0, Number(match[1]));
        const line = before.split('\n').length;
        const col = before.length - before.lastIndexOf('\n');
        hint = `（第 ${line} 行，第 ${col} 列）`;
      }
      showError(cleanMsg, hint, 'JSON 解析失败');
      return;
    }

    if (state.op === 'minify') {
      lastOutput = JSON.stringify(parsed);
      outMeta.textContent = `${lastOutput.length} 字符`;
      output.innerHTML = `<pre class="pane__code">${escapeHtml(lastOutput)}</pre>`;
      setStatus('JSON 语法正确 · 已压缩');
      syncCopyButtons();
      return;
    }

    // 格式化模式：可折叠的语法高亮树；超大输入退化为纯文本以保证流畅
    lastOutput = JSON.stringify(parsed, null, indentUnit());
    outMeta.textContent = `${lastOutput.length} 字符`;
    if (raw.length > MAX_TREE_CHARS) {
      output.innerHTML = `<pre class="pane__code">${escapeHtml(lastOutput)}</pre>`;
      setStatus('JSON 语法正确 · 内容较大，已切换为纯文本视图');
    } else {
      output.innerHTML = `<div class="jtree">${renderNode(parsed, null, false)}</div>`;
      setStatus('JSON 语法正确 · 点击节点左侧箭头可折叠');
    }
    syncCopyButtons();
  }

  function setCollapsedAll(collapsed) {
    output.querySelectorAll('.jnode').forEach((node) => {
      node.classList.toggle('is-collapsed', collapsed);
      const toggle = node.querySelector(':scope > .jhead > .jtoggle');
      if (toggle) toggle.setAttribute('aria-expanded', String(!collapsed));
    });
  }

  segmented.addEventListener('click', (event) => {
    const btn = event.target.closest('.segmented__btn');
    if (!btn) return;
    state.op = btn.dataset.op;
    syncControls();
    process();
  });

  indentSelect.addEventListener('change', () => {
    state.indent = indentSelect.value;
    process();
  });

  unquoted.addEventListener('change', () => {
    state.unquoted = unquoted.checked;
    process();
  });

  input.addEventListener('input', () => {
    inMeta.textContent = `${input.value.length} 字符`;
    syncCopyButtons();
    clearTimeout(debounce);
    debounce = setTimeout(process, 100);
  });

  output.addEventListener('click', (event) => {
    const toggle = event.target.closest?.('.jtoggle');
    if (!toggle) return;
    const node = toggle.closest('.jnode');
    if (!node) return;
    const collapsed = node.classList.toggle('is-collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
  });

  root.addEventListener('click', async (event) => {
    const action = event.target.closest?.('[data-action]')?.dataset.action;
    if (!action) return;

    switch (action) {
      case 'sample':
        input.value = SAMPLE;
        process();
        input.focus();
        break;
      case 'clear':
        input.value = '';
        process();
        input.focus();
        break;
      case 'expand-all':
        setCollapsedAll(false);
        break;
      case 'collapse-all':
        setCollapsedAll(true);
        break;
      case 'copy-input':
      case 'copy-output': {
        const btn = event.target.closest('[data-action]');
        const text = action === 'copy-input' ? input.value : lastOutput;
        if (!text) break;
        const ok = await copyText(text);
        btn.textContent = ok ? '已复制' : '复制失败';
        setTimeout(() => {
          btn.textContent = '复制';
        }, 1200);
        break;
      }
      default:
        break;
    }
  });

  input.value = state.input;
  syncControls();
  process();
  input.focus();
}
