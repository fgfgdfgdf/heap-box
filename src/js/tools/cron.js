/**
 * Cron 计算工具：解析 5 字段 cron 表达式并计算接下来 N 次执行时间
 * 纯本地计算，无网络请求。
 */

const SAMPLE = '*/15 9-18 * * 1-5';
const MAX_MINUTES = 5 * 366 * 24 * 60;

const FIELDS = [
  { name: '分', min: 0, max: 59 },
  { name: '时', min: 0, max: 23 },
  { name: '日', min: 1, max: 31 },
  {
    name: '月', min: 1, max: 12,
    names: { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 },
  },
  {
    name: '周', min: 0, max: 7,
    names: { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 },
  },
];

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const PRESETS = [
  { expr: '*/5 * * * *', label: '每 5 分钟' },
  { expr: '0 * * * *', label: '每小时' },
  { expr: '0 9 * * *', label: '每天 9 点' },
  { expr: '0 9 * * 1-5', label: '工作日 9 点' },
  { expr: '0 0 1 * *', label: '每月 1 号' },
];

const state = {
  expr: '',
  start: '',
  count: '10',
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

function formatLocal(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function parseStart(text) {
  const raw = text.trim().replace(/\//g, '-').replace('T', ' ');
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(raw);
  if (!m) return null;
  const [, y, mo, d, h = '0', mi = '0', s = '0'] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  if (
    date.getFullYear() !== Number(y) ||
    date.getMonth() !== Number(mo) - 1 ||
    date.getDate() !== Number(d) ||
    date.getHours() !== Number(h) ||
    date.getMinutes() !== Number(mi) ||
    date.getSeconds() !== Number(s)
  ) {
    return null;
  }
  return date;
}

function resolveValue(token, spec) {
  const upper = token.toUpperCase();
  if (spec.names && upper in spec.names) return spec.names[upper];
  if (!/^\d+$/.test(token)) throw new Error(`无效数值「${token}」`);
  return Number(token);
}

function parseField(raw, spec) {
  const set = new Uint8Array(spec.max + 1);
  let full = true;

  for (const part of raw.split(',')) {
    const item = part.trim().toUpperCase();
    if (!item) throw new Error(`${spec.name} 字段存在空项`);
    const slash = item.indexOf('/');
    const rangePart = slash === -1 ? item : item.slice(0, slash);
    let step = 1;
    if (slash !== -1) {
      const stepPart = item.slice(slash + 1);
      if (!/^\d+$/.test(stepPart) || Number(stepPart) < 1) {
        throw new Error(`${spec.name} 字段步长「${stepPart}」无效`);
      }
      step = Number(stepPart);
      full = false;
    }

    let start;
    let end;
    if (rangePart === '*' || rangePart === '?') {
      start = spec.min;
      end = spec.max;
      if (step !== 1) full = false;
    } else if (rangePart.includes('-')) {
      const [a, b] = rangePart.split('-');
      start = resolveValue(a, spec);
      end = resolveValue(b, spec);
      full = false;
    } else {
      start = resolveValue(rangePart, spec);
      end = slash === -1 ? start : spec.max;
      full = false;
    }

    if (start < spec.min || end > spec.max || start > end) {
      throw new Error(`${spec.name} 字段范围「${rangePart}」超出 ${spec.min}–${spec.max}`);
    }
    for (let v = start; v <= end; v += step) {
      set[v] = 1;
      if (spec.name === '周' && v === 7) set[0] = 1;
    }
  }
  return { set, restricted: !full };
}

function parseCron(expr) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error('需要 5 个字段：分 时 日 月 周');
  }
  const [minute, hour, dom, month, dow] = parts.map((p, i) => parseField(p, FIELDS[i]));
  return { minute, hour, dom, month, dow, raw: parts };
}

function matches(parsed, date) {
  if (!parsed.month.set[date.getMonth() + 1]) return false;
  const domOk = Boolean(parsed.dom.set[date.getDate()]);
  const dowOk = Boolean(parsed.dow.set[date.getDay()]);
  const dayOk = parsed.dom.restricted && parsed.dow.restricted
    ? (domOk || dowOk)
    : (domOk && dowOk);
  if (!dayOk) return false;
  if (!parsed.hour.set[date.getHours()]) return false;
  return Boolean(parsed.minute.set[date.getMinutes()]);
}

function nextRuns(parsed, start, count) {
  const cur = new Date(start.getTime());
  cur.setSeconds(0, 0);
  cur.setMinutes(cur.getMinutes() + 1);
  const results = [];
  for (let i = 0; i < MAX_MINUTES && results.length < count; i++) {
    if (matches(parsed, cur)) results.push(new Date(cur));
    cur.setMinutes(cur.getMinutes() + 1);
  }
  return results;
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
    <div class="tool-page cron-tool">
      <div class="toolbar">
        <div class="toolbar__group">
          <span class="toolbar__label">常用</span>
          ${PRESETS.map((p) => `<button class="btn" type="button" data-cron="${p.expr}" title="${p.expr}">${p.label}</button>`).join('')}
        </div>

        <div class="toolbar__actions">
          <button class="btn" type="button" data-action="now">当前时间</button>
          <button class="btn" type="button" data-action="sample">示例</button>
          <button class="btn" type="button" data-action="clear">清空</button>
        </div>
      </div>

      <div class="status" id="cron-status" role="status">等待输入</div>

      <div class="split">
        <section class="pane">
          <div class="pane__head">
            <span>输入</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="cron-in-meta">0 字符</span>
              <button class="pane__copy" type="button" data-action="copy-input" title="复制表达式">复制</button>
            </div>
          </div>
          <div class="cron-form">
            <label class="cron-field">
              <span class="cron-field__label">Cron 表达式（5 字段）</span>
              <input class="input" id="cron-expr" type="text" spellcheck="false" autocomplete="off"
                placeholder="分 时 日 月 周，例如 */5 * * * *" />
            </label>
            <div class="cron-form__row">
              <label class="cron-field">
                <span class="cron-field__label">起始时间</span>
                <input class="input" id="cron-start" type="text" spellcheck="false" autocomplete="off"
                  placeholder="留空表示当前时间" />
              </label>
              <label class="cron-field cron-field--sm">
                <span class="cron-field__label">条数</span>
                <select class="select" id="cron-count">
                  <option value="5">5 条</option>
                  <option value="10" selected>10 条</option>
                  <option value="20">20 条</option>
                  <option value="50">50 条</option>
                </select>
              </label>
            </div>
            <div class="cron-chips" id="cron-chips"></div>
            <div class="cron-hints">支持 * , - / ? 及 JAN–DEC / MON–SUN；日与周同时限定时满足其一即可</div>
          </div>
        </section>

        <section class="pane">
          <div class="pane__head">
            <span>输出 · 接下来执行时间</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="cron-out-meta">—</span>
              <button class="pane__copy" type="button" data-action="copy-output" title="复制输出">复制</button>
            </div>
          </div>
          <div class="pane__output" id="cron-output">
            <div class="pane__empty">输入 Cron 表达式后在此查看结果</div>
          </div>
        </section>
      </div>
    </div>
  `;
}

export function mount(root) {
  const expr = root.querySelector('#cron-expr');
  const startInput = root.querySelector('#cron-start');
  const countSelect = root.querySelector('#cron-count');
  const chips = root.querySelector('#cron-chips');
  const output = root.querySelector('#cron-output');
  const status = root.querySelector('#cron-status');
  const inMeta = root.querySelector('#cron-in-meta');
  const outMeta = root.querySelector('#cron-out-meta');
  const copyInputBtn = root.querySelector('[data-action="copy-input"]');
  const copyOutputBtn = root.querySelector('[data-action="copy-output"]');

  let lastOutput = '';
  let debounce = 0;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function syncCopyButtons() {
    copyInputBtn.disabled = !expr.value;
    copyOutputBtn.disabled = !lastOutput;
  }

  function showError(message) {
    lastOutput = '';
    chips.innerHTML = '';
    outMeta.textContent = '解析失败';
    output.innerHTML = `<div class="pane__error">${escapeHtml(message)}</div>`;
    setStatus(`Cron 解析失败 · ${message}`, true);
    syncCopyButtons();
  }

  function process() {
    state.expr = expr.value;
    state.start = startInput.value;
    state.count = countSelect.value;
    inMeta.textContent = `${expr.value.length} 字符`;
    syncCopyButtons();

    if (!expr.value.trim()) {
      lastOutput = '';
      chips.innerHTML = '';
      outMeta.textContent = '—';
      output.innerHTML = '<div class="pane__empty">输入 Cron 表达式后在此查看结果</div>';
      setStatus('等待输入');
      syncCopyButtons();
      return;
    }

    let parsed;
    try {
      parsed = parseCron(expr.value);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
      return;
    }

    let start = new Date();
    if (startInput.value.trim()) {
      const custom = parseStart(startInput.value);
      if (!custom) {
        showError('起始时间格式无效，请使用 YYYY-MM-DD HH:mm:ss');
        return;
      }
      start = custom;
    }

    chips.innerHTML = FIELDS.map(
      (f, i) => `<span class="cron-chip">${f.name} <code>${escapeHtml(parsed.raw[i])}</code></span>`,
    ).join('');

    const runs = nextRuns(parsed, start, Number(state.count));
    if (!runs.length) {
      lastOutput = '';
      outMeta.textContent = '0 次';
      output.innerHTML = '<div class="pane__empty">未来 5 年内无匹配的执行时间</div>';
      setStatus('未来 5 年内无匹配时间');
      syncCopyButtons();
      return;
    }

    lastOutput = runs.map(formatLocal).join('\n');
    outMeta.textContent = `${runs.length} 条`;
    output.innerHTML = `<div class="result-rows">${runs
      .map(
        (d, i) => {
          const value = formatLocal(d);
          return `
            <div class="result-row">
              <span class="result-row__label">#${i + 1} ${WEEKDAYS[d.getDay()]}</span>
              <span class="result-row__value">${escapeHtml(value)}</span>
              <button class="pane__copy" type="button" data-cron-copy="${value}" title="复制">复制</button>
            </div>`;
        },
      )
      .join('')}</div>`;
    setStatus(`找到接下来 ${runs.length} 次执行时间 · 起始于 ${formatLocal(start)}`);
    syncCopyButtons();
  }

  function scheduleProcess() {
    clearTimeout(debounce);
    debounce = setTimeout(process, 100);
  }

  [expr, startInput].forEach((el) => el.addEventListener('input', scheduleProcess));
  countSelect.addEventListener('change', process);

  root.addEventListener('click', async (event) => {
    const copyRow = event.target.closest?.('[data-cron-copy]');
    if (copyRow) {
      const ok = await copyText(copyRow.dataset.cronCopy);
      copyRow.textContent = ok ? '已复制' : '复制失败';
      setTimeout(() => {
        copyRow.textContent = '复制';
      }, 1200);
      return;
    }

    const preset = event.target.closest?.('[data-cron]');
    if (preset) {
      expr.value = preset.dataset.cron;
      process();
      return;
    }

    const btn = event.target.closest?.('[data-action]');
    const action = btn?.dataset.action;
    if (!action) return;

    switch (action) {
      case 'now':
        startInput.value = formatLocal(new Date());
        process();
        break;
      case 'sample':
        expr.value = SAMPLE;
        startInput.value = '';
        process();
        break;
      case 'clear':
        expr.value = '';
        startInput.value = '';
        chips.innerHTML = '';
        process();
        expr.focus();
        break;
      case 'copy-input':
      case 'copy-output': {
        const text = action === 'copy-input' ? expr.value : lastOutput;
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

  expr.value = state.expr;
  startInput.value = state.start;
  countSelect.value = state.count;
  process();
}
