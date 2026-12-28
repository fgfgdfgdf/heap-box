/**
 * 时间戳工具：时间戳（秒/毫秒）↔ 日期时间字符串
 * 纯本地计算，无网络请求。
 */

const SAMPLE_TS = '1735209600';
const SAMPLE_DATE = '2026-12-28 11:25:42';
const MS_THRESHOLD = 1e11; // 秒级到公元 5138 年，毫秒级到 1973 年

const state = {
  op: 'to-date', // 'to-date' | 'to-ts'
  unit: 'auto',  // 'auto' | 's' | 'ms'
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

const pad = (n, len = 2) => String(n).padStart(len, '0');

function formatLocal(date, withMs = false) {
  const base = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return withMs ? `${base}.${pad(date.getMilliseconds(), 3)}` : base;
}

function formatUtc(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

/** 解析日期时间字符串；无时区时按本地时间处理，带时区时按指定偏移处理 */
function parseDateString(raw) {
  let text = raw.trim().replace(/\//g, '-');
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?)?(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/i.exec(text);
  if (!match) return null;

  const [, y, mo, d, h = '0', mi = '0', s = '0', ms = '0', tz] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  const milli = Number(ms.padEnd(3, '0'));

  let date;
  if (tz) {
    let norm = tz.toUpperCase();
    if (norm !== 'Z' && norm.includes(':') === false) {
      norm = `${norm.slice(0, 3)}:${norm.slice(3)}`;
    }
    const iso = `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}.${pad(milli, 3)}${norm}`;
    date = new Date(iso);
  } else {
    date = new Date(year, month - 1, day, hour, minute, second, milli);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day ||
      date.getHours() !== hour ||
      date.getMinutes() !== minute ||
      date.getSeconds() !== second
    ) {
      return null;
    }
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

function rowsHtml(rows) {
  return `<div class="result-rows">${rows
    .map(
      (row) => `
      <div class="result-row">
        <span class="result-row__label">${escapeHtml(row.label)}</span>
        <span class="result-row__value">${escapeHtml(row.value)}</span>
        <button class="pane__copy" type="button" data-ts-copy="${escapeHtml(row.value)}" title="复制">复制</button>
      </div>`,
    )
    .join('')}</div>`;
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
    <div class="tool-page ts-tool">
      <div class="toolbar">
        <div class="segmented" role="tablist" aria-label="操作类型">
          <button class="segmented__btn" type="button" role="tab" data-op="to-date">时间戳 → 时间</button>
          <button class="segmented__btn" type="button" role="tab" data-op="to-ts">时间 → 时间戳</button>
        </div>

        <div class="toolbar__actions">
          <div class="toolbar__group" data-unit-only>
            <label class="toolbar__label" for="ts-unit">单位</label>
            <select class="select" id="ts-unit" aria-label="时间戳单位">
              <option value="auto">自动识别</option>
              <option value="s">秒</option>
              <option value="ms">毫秒</option>
            </select>
          </div>
          <button class="btn" type="button" data-action="now">当前时间</button>
          <button class="btn" type="button" data-action="sample">示例</button>
          <button class="btn" type="button" data-action="clear">清空</button>
        </div>
      </div>

      <div class="status" id="ts-status" role="status">等待输入</div>

      <div class="split">
        <section class="pane">
          <div class="pane__head">
            <span>输入</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="ts-in-meta">0 字符</span>
              <button class="pane__copy" type="button" data-action="copy-input" title="复制输入">复制</button>
            </div>
          </div>
          <textarea
            class="pane__editor"
            id="ts-input"
            spellcheck="false"
            autocomplete="off"
            placeholder="输入秒或毫秒时间戳..."
          ></textarea>
        </section>

        <section class="pane">
          <div class="pane__head">
            <span>输出</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="ts-out-meta">—</span>
              <button class="pane__copy" type="button" data-action="copy-output" title="复制输出">复制</button>
            </div>
          </div>
          <div class="pane__output" id="ts-output">
            <div class="pane__empty">输入内容后在此查看结果</div>
          </div>
        </section>
      </div>
    </div>
  `;
}

export function mount(root) {
  const input = root.querySelector('#ts-input');
  const output = root.querySelector('#ts-output');
  const status = root.querySelector('#ts-status');
  const inMeta = root.querySelector('#ts-in-meta');
  const outMeta = root.querySelector('#ts-out-meta');
  const unitSelect = root.querySelector('#ts-unit');
  const unitOnly = root.querySelector('[data-unit-only]');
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
    unitOnly.hidden = state.op !== 'to-date';
    unitSelect.value = state.unit;
    input.placeholder = state.op === 'to-date'
      ? '输入秒或毫秒时间戳，例如 1735209600...'
      : '输入日期时间字符串，例如 2026-12-28 11:25:42...';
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
    outMeta.textContent = '转换失败';
    output.innerHTML = `<div class="pane__error">${escapeHtml(message)}</div>`;
    setStatus(message, true);
    syncCopyButtons();
  }

  function rows(entries) {
    lastOutput = entries.map((row) => row.value).join('\n');
    outMeta.textContent = `${entries.length} 项结果`;
    output.innerHTML = rowsHtml(entries);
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

    if (state.op === 'to-date') {
      const text = raw.trim();
      if (!/^[+-]?\d+(\.\d+)?$/.test(text)) {
        showError('请输入有效数字时间戳（秒或毫秒）');
        return;
      }
      const num = Number(text);
      const unit = state.unit === 'auto'
        ? (Math.abs(num) >= MS_THRESHOLD ? 'ms' : 's')
        : state.unit;
      const ms = unit === 'ms' ? num : num * 1000;
      const date = new Date(ms);
      if (Number.isNaN(date.getTime())) {
        showError('时间戳超出有效日期范围');
        return;
      }
      setStatus(`已识别为${unit === 'ms' ? '毫秒' : '秒'}级时间戳`);
      rows([
        { label: '本地时间', value: formatLocal(date) },
        { label: '本地时间（毫秒）', value: formatLocal(date, true) },
        { label: 'UTC 时间', value: formatUtc(date) },
        { label: 'ISO 8601', value: date.toISOString() },
      ]);
      return;
    }

    const date = parseDateString(raw);
    if (!date) {
      showError('无法解析日期时间，支持 YYYY-MM-DD HH:mm:ss、ISO 8601 等格式');
      return;
    }
    setStatus('日期时间解析成功');
    const ms = date.getTime();
    rows([
      { label: '秒级时间戳', value: String(Math.floor(ms / 1000)) },
      { label: '毫秒级时间戳', value: String(ms) },
      { label: '本地时间', value: formatLocal(date, true) },
      { label: 'ISO 8601', value: date.toISOString() },
    ]);
  }

  segmented.addEventListener('click', (event) => {
    const btn = event.target.closest('.segmented__btn');
    if (!btn) return;
    state.op = btn.dataset.op;
    syncControls();
    process();
    input.focus();
  });

  unitSelect.addEventListener('change', () => {
    state.unit = unitSelect.value;
    process();
  });

  input.addEventListener('input', () => {
    inMeta.textContent = `${input.value.length} 字符`;
    syncCopyButtons();
    clearTimeout(debounce);
    debounce = setTimeout(process, 100);
  });

  root.addEventListener('click', async (event) => {
    const copyRow = event.target.closest?.('[data-ts-copy]');
    if (copyRow) {
      const ok = await copyText(copyRow.dataset.tsCopy);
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
      case 'now':
        input.value = state.op === 'to-date'
          ? String(Math.floor(Date.now() / 1000))
          : formatLocal(new Date());
        process();
        input.focus();
        break;
      case 'sample':
        input.value = state.op === 'to-date' ? SAMPLE_TS : SAMPLE_DATE;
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
