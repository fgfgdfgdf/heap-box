/**
 * 哈希计算工具：MD5 / SHA-1 / SHA-256 / SHA-512（文本与文件）
 * MD5 为纯 JS 实现，SHA 系列使用 Web Crypto；全部本地计算，无网络请求。
 */

const SAMPLE = 'heapbox · Hash\nHello, Tauri 2!';

const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000));
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const ALGOS = ['MD5', 'SHA-1', 'SHA-256', 'SHA-512'];

const state = {
  upper: false,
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

function toHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function md5(bytes) {
  const len = bytes.length;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  const bitLen = len * 8;
  dv.setUint32(paddedLen - 8, bitLen >>> 0, true);
  dv.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let off = 0; off < paddedLen; off += 64) {
    const m = new Uint32Array(16);
    for (let j = 0; j < 16; j++) m[j] = dv.getUint32(off + j * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      f = (f + a + MD5_K[i] + m[g]) >>> 0;
      a = d;
      d = c;
      c = b;
      const s = MD5_S[i];
      b = (b + ((f << s) | (f >>> (32 - s)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const out = new Uint8Array(16);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, a0, true);
  odv.setUint32(4, b0, true);
  odv.setUint32(8, c0, true);
  odv.setUint32(12, d0, true);
  return toHex(out);
}

async function sha(name, bytes) {
  const digest = await crypto.subtle.digest(name, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return toHex(new Uint8Array(digest));
}

async function computeAll(bytes) {
  const [sha1, sha256, sha512] = await Promise.all([
    sha('SHA-1', bytes),
    sha('SHA-256', bytes),
    sha('SHA-512', bytes),
  ]);
  return { MD5: md5(bytes), 'SHA-1': sha1, 'SHA-256': sha256, 'SHA-512': sha512 };
}

function formatSize(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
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

export function view() {
  return `
    <div class="tool-page hash-tool">
      <div class="toolbar">
        <div class="toolbar__group">
          <span class="toolbar__label">同时计算 MD5 / SHA-1 / SHA-256 / SHA-512</span>
          <label class="check">
            <input type="checkbox" id="hash-upper" /> 大写
          </label>
        </div>

        <div class="toolbar__actions">
          <button class="btn" type="button" data-action="file">选择文件</button>
          <input type="file" id="hash-file" hidden />
          <button class="btn" type="button" data-action="sample">示例</button>
          <button class="btn" type="button" data-action="clear">清空</button>
        </div>
      </div>

      <div class="status" id="hash-status" role="status">等待输入</div>

      <div class="split">
        <section class="pane">
          <div class="pane__head">
            <span>输入</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="hash-in-meta">0 字符</span>
              <button class="pane__copy" type="button" data-action="copy-input" title="复制输入">复制</button>
            </div>
          </div>
          <textarea class="pane__editor" id="hash-input" spellcheck="false" autocomplete="off"
            placeholder="输入待计算哈希的文本，或点击「选择文件」..."></textarea>
        </section>

        <section class="pane">
          <div class="pane__head">
            <span>输出</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="hash-out-meta">—</span>
              <button class="pane__copy" type="button" data-action="copy-output" title="复制输出">复制</button>
            </div>
          </div>
          <div class="pane__output" id="hash-output">
            <div class="pane__empty">输入内容后在此查看结果</div>
          </div>
        </section>
      </div>
    </div>
  `;
}

export function mount(root) {
  const input = root.querySelector('#hash-input');
  const fileInput = root.querySelector('#hash-file');
  const output = root.querySelector('#hash-output');
  const status = root.querySelector('#hash-status');
  const inMeta = root.querySelector('#hash-in-meta');
  const outMeta = root.querySelector('#hash-out-meta');
  const upper = root.querySelector('#hash-upper');
  const copyInputBtn = root.querySelector('[data-action="copy-input"]');
  const copyOutputBtn = root.querySelector('[data-action="copy-output"]');

  let lastOutput = '';
  let fileBytes = null;
  let seq = 0;
  let debounce = 0;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function syncCopyButtons() {
    copyInputBtn.disabled = !input.value;
    copyOutputBtn.disabled = !lastOutput;
  }

  function renderRows(hashes, label) {
    const values = ALGOS.map((algo) => {
      const v = state.upper ? hashes[algo].toUpperCase() : hashes[algo];
      return { algo, value: v };
    });
    lastOutput = values.map((row) => `${row.algo}: ${row.value}`).join('\n');
    outMeta.textContent = '4 项摘要';
    output.innerHTML = `<div class="result-rows">${values
      .map(
        (row) => `
        <div class="result-row">
          <span class="result-row__label">${row.algo}</span>
          <span class="result-row__value">${escapeHtml(row.value)}</span>
          <button class="pane__copy" type="button" data-hash-copy="${row.value}" title="复制">复制</button>
        </div>`,
      )
      .join('')}</div>`;
    setStatus(label);
    syncCopyButtons();
  }

  async function process() {
    const mySeq = ++seq;
    state.input = input.value;
    syncCopyButtons();

    if (!fileBytes && !input.value) {
      lastOutput = '';
      outMeta.textContent = '—';
      output.innerHTML = '<div class="pane__empty">输入内容后在此查看结果</div>';
      setStatus('等待输入');
      syncCopyButtons();
      return;
    }

    inMeta.textContent = fileBytes
      ? formatSize(fileBytes.length)
      : `${input.value.length} 字符`;

    try {
      const bytes = fileBytes ?? new TextEncoder().encode(input.value);
      const hashes = await computeAll(bytes);
      if (mySeq !== seq) return;
      renderRows(hashes, fileBytes
        ? `已计算文件摘要（${formatSize(fileBytes.length)}）`
        : '已计算文本摘要');
    } catch (error) {
      if (mySeq !== seq) return;
      lastOutput = '';
      outMeta.textContent = '计算失败';
      const msg = error instanceof Error ? error.message : String(error);
      output.innerHTML = `<div class="pane__error">${escapeHtml(msg)}</div>`;
      setStatus(`哈希计算失败 · ${msg}`, true);
      syncCopyButtons();
    }
  }

  upper.addEventListener('change', () => {
    state.upper = upper.checked;
    process();
  });

  input.addEventListener('input', () => {
    fileBytes = null;
    inMeta.textContent = `${input.value.length} 字符`;
    syncCopyButtons();
    clearTimeout(debounce);
    debounce = setTimeout(process, 100);
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      fileBytes = bytes;
      input.value = `[文件] ${file.name} (${formatSize(bytes.length)})`;
      inMeta.textContent = formatSize(bytes.length);
      process();
    } catch (error) {
      setStatus(`读取文件失败 · ${error instanceof Error ? error.message : String(error)}`, true);
    }
  });

  root.addEventListener('click', async (event) => {
    const copyRow = event.target.closest?.('[data-hash-copy]');
    if (copyRow) {
      const ok = await copyText(copyRow.dataset.hashCopy);
      copyRow.textContent = ok ? '已复制' : '复制失败';
      setTimeout(() => {
        copyRow.textContent = '复制';
      }, 1200);
      return;
    }

    const btn = event.target.closest?.('[data-action]');
    const action = btn?.dataset.action;
    if (!action) return;

    switch (action) {
      case 'file':
        fileInput.click();
        break;
      case 'sample':
        fileBytes = null;
        input.value = SAMPLE;
        process();
        break;
      case 'clear':
        fileBytes = null;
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

  upper.checked = state.upper;
  input.value = state.input;
  process();
}
