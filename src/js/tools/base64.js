/**
 * Base64 编解码工具：文本 ↔ Base64（UTF-8），支持 URL 安全变体
 * 纯本地处理，无网络请求。
 */

const SAMPLE_TEXT = 'heapbox · Base64 编解码\nHello, Tauri 2!';

const state = {
  op: 'encode', // 'encode' | 'decode'
  urlSafe: false,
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

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeText(text, urlSafe) {
  let out = bytesToBase64(new TextEncoder().encode(text));
  if (urlSafe) {
    out = out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return out;
}

function decodeText(text, urlSafe) {
  let clean = text.replace(/\s+/g, '');
  if (urlSafe) {
    clean = clean.replace(/-/g, '+').replace(/_/g, '/');
  } else if (/[-_]/.test(clean)) {
    clean = clean.replace(/-/g, '+').replace(/_/g, '/');
  }
  const mod = clean.length % 4;
  if (mod === 1) throw new Error('Base64 长度不合法');
  if (mod > 1) clean += '='.repeat(4 - mod);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new Error('包含非法 Base64 字符');
  }
  const bytes = base64ToBytes(clean);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

const SAMPLE_BASE64 = encodeText(SAMPLE_TEXT, false);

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
    <div class="tool-page b64-tool">
      <div class="toolbar">
        <div class="segmented" role="tablist" aria-label="操作类型">
          <button class="segmented__btn" type="button" role="tab" data-op="encode">Base64 编码</button>
          <button class="segmented__btn" type="button" role="tab" data-op="decode">Base64 解码</button>
        </div>

        <div class="toolbar__actions">
          <label class="check">
            <input type="checkbox" id="b64-urlsafe" /> URL 安全
          </label>
          <button class="btn" type="button" data-action="sample">示例</button>
          <button class="btn" type="button" data-action="clear">清空</button>
        </div>
      </div>

      <div class="status" id="b64-status" role="status">等待输入</div>

      <div class="split">
        <section class="pane">
          <div class="pane__head">
            <span>输入</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="b64-in-meta">0 字符</span>
              <button class="pane__copy" type="button" data-action="copy-input" title="复制输入">复制</button>
            </div>
          </div>
          <textarea
            class="pane__editor"
            id="b64-input"
            spellcheck="false"
            autocomplete="off"
            placeholder="输入待编码的文本..."
          ></textarea>
        </section>

        <section class="pane">
          <div class="pane__head">
            <span>输出</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="b64-out-meta">—</span>
              <button class="pane__copy" type="button" data-action="copy-output" title="复制输出">复制</button>
            </div>
          </div>
          <div class="pane__output" id="b64-output">
            <div class="pane__empty">输入内容后在此查看结果</div>
          </div>
        </section>
      </div>
    </div>
  `;
}

export function mount(root) {
  const input = root.querySelector('#b64-input');
  const output = root.querySelector('#b64-output');
  const status = root.querySelector('#b64-status');
  const inMeta = root.querySelector('#b64-in-meta');
  const outMeta = root.querySelector('#b64-out-meta');
  const urlSafe = root.querySelector('#b64-urlsafe');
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
    urlSafe.checked = state.urlSafe;
    input.placeholder = state.op === 'encode'
      ? '输入待编码的文本（支持中文与多行）...'
      : '输入 Base64 字符串（可含换行）...';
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
    setStatus(`Base64 解码失败 · ${message}`, true);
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
        ? encodeText(raw, state.urlSafe)
        : decodeText(raw, state.urlSafe);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
      return;
    }

    outMeta.textContent = `${lastOutput.length} 字符`;
    output.innerHTML = `<pre class="pane__code">${escapeHtml(lastOutput)}</pre>`;
    setStatus(state.op === 'encode' ? '已编码为 Base64' : '已解码为文本');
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

  urlSafe.addEventListener('change', () => {
    state.urlSafe = urlSafe.checked;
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
        input.value = state.op === 'encode' ? SAMPLE_TEXT : SAMPLE_BASE64;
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
