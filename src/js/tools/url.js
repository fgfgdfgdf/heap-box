/**
 * URL 编解码工具：encodeURIComponent / encodeURI ↔ decodeURIComponent
 * 纯本地处理，无网络请求。
 */

const SAMPLE_TEXT = 'https://example.com/search?q=heapbox & 时间=2026-12-28 11:25:42#结果';

const state = {
  op: 'encode', // 'encode' | 'decode'
  preserveStructure: false,
  plusAsSpace: false,
  input: '',
};

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

const SAMPLE_ENCODED = encodeURIComponent(SAMPLE_TEXT);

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

export function view() {
  return `
    <div class="tool-page url-tool">
      <div class="toolbar">
        <div class="segmented" role="tablist" aria-label="操作类型">
          <button class="segmented__btn" type="button" role="tab" data-op="encode">URL 编码</button>
          <button class="segmented__btn" type="button" role="tab" data-op="decode">URL 解码</button>
        </div>

        <div class="toolbar__actions">
          <label class="check" data-encode-only>
            <input type="checkbox" id="url-preserve" /> 保留 URL 结构
          </label>
          <label class="check" data-decode-only hidden>
            <input type="checkbox" id="url-plus" /> 将 + 视为空格
          </label>
          <button class="btn" type="button" data-action="sample">示例</button>
          <button class="btn" type="button" data-action="clear">清空</button>
        </div>
      </div>

      <div class="status" id="url-status" role="status">等待输入</div>

      <div class="split">
        <section class="pane">
          <div class="pane__head">
            <span>输入</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="url-in-meta">0 字符</span>
              <button class="pane__copy" type="button" data-action="copy-input" title="复制输入">复制</button>
            </div>
          </div>
          <textarea
            class="pane__editor"
            id="url-input"
            spellcheck="false"
            autocomplete="off"
            placeholder="输入待编码的 URL 或参数值..."
          ></textarea>
        </section>

        <section class="pane">
          <div class="pane__head">
            <span>输出</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="url-out-meta">—</span>
              <button class="pane__copy" type="button" data-action="copy-output" title="复制输出">复制</button>
            </div>
          </div>
          <div class="pane__output" id="url-output">
            <div class="pane__empty">输入内容后在此查看结果</div>
          </div>
        </section>
      </div>
    </div>
  `;
}

export function mount(root) {
  const input = root.querySelector('#url-input');
  const output = root.querySelector('#url-output');
  const status = root.querySelector('#url-status');
  const inMeta = root.querySelector('#url-in-meta');
  const outMeta = root.querySelector('#url-out-meta');
  const preserve = root.querySelector('#url-preserve');
  const plus = root.querySelector('#url-plus');
  const encodeOnly = root.querySelector('[data-encode-only]');
  const decodeOnly = root.querySelector('[data-decode-only]');
  const segmented = root.querySelector('.segmented');
  const copyInputBtn = root.querySelector('[data-action="copy-input"]');
  const copyOutputBtn = root.querySelector('[data-action="copy-output"]');

  let lastOutput = '';
  let debounce = 0;

  function syncControls() {
    segmented.querySelectorAll('.segmented__btn').forEach((btn) => {
      const active = btn.dataset.op === state.op;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    encodeOnly.hidden = state.op !== 'encode';
    decodeOnly.hidden = state.op !== 'decode';
    preserve.checked = state.preserveStructure;
    plus.checked = state.plusAsSpace;
    input.placeholder = state.op === 'encode'
      ? '输入待编码的 URL 或参数值...'
      : '输入含 %XX 的 URL 编码字符串...';
  }

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function syncCopyButtons() {
    copyInputBtn.disabled = !input.value;
    copyOutputBtn.disabled = !lastOutput;
  }

  function showError(message) {
    lastOutput = '';
    outMeta.textContent = '解码失败';
    output.innerHTML = `<div class="pane__error">${escapeHtml(message)}</div>`;
    setStatus(`URL 解码失败 · ${message}`, true);
    syncCopyButtons();
  }

  function process() {
    const raw = input.value;
    state.input = raw;
    inMeta.textContent = `${raw.length} 字符`;
    syncCopyButtons();

    if (!raw) {
      lastOutput = '';
      outMeta.textContent = '—';
      output.innerHTML = '<div class="pane__empty">输入内容后在此查看结果</div>';
      setStatus('等待输入');
      syncCopyButtons();
      return;
    }

    try {
      lastOutput = state.op === 'encode'
        ? (state.preserveStructure ? encodeURI(raw) : encodeURIComponent(raw))
        : decodeURIComponent(state.plusAsSpace ? raw.replace(/\+/g, ' ') : raw);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
      return;
    }

    outMeta.textContent = `${lastOutput.length} 字符`;
    output.innerHTML = `<pre class="pane__code">${escapeHtml(lastOutput)}</pre>`;
    setStatus(state.op === 'encode'
      ? (state.preserveStructure ? '已按完整 URL 编码' : '已按参数值编码')
      : 'URL 解码成功');
    syncCopyButtons();
  }

  segmented.addEventListener('click', (event) => {
    const btn = event.target.closest('.segmented__btn');
    if (!btn) return;
    state.op = btn.dataset.op;
    syncControls();
    process();
    input.focus();
  });

  preserve.addEventListener('change', () => {
    state.preserveStructure = preserve.checked;
    process();
  });

  plus.addEventListener('change', () => {
    state.plusAsSpace = plus.checked;
    process();
  });

  input.addEventListener('input', () => {
    inMeta.textContent = `${input.value.length} 字符`;
    syncCopyButtons();
    clearTimeout(debounce);
    debounce = setTimeout(process, 100);
  });

  root.addEventListener('click', async (event) => {
    const btn = event.target.closest?.('[data-action]');
    const action = btn?.dataset.action;
    if (!action) return;

    switch (action) {
      case 'sample':
        input.value = state.op === 'encode' ? SAMPLE_TEXT : SAMPLE_ENCODED;
        process();
        input.focus();
        break;
      case 'clear':
        input.value = '';
        process();
        input.focus();
        break;
      case 'copy-input':
      case 'copy-output': {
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
