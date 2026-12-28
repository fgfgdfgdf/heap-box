/**
 * 正则测试工具：实时匹配、捕获组展示与替换测试
 * 纯本地处理，无网络请求。
 */

const MAX_MATCHES = 500;
const FLAG_LABELS = [
  { key: 'g', label: '全局' },
  { key: 'i', label: '忽略大小写' },
  { key: 'm', label: '多行' },
  { key: 's', label: '点匹配换行' },
  { key: 'u', label: 'Unicode' },
];

const SAMPLE = {
  pattern: '(\\w+)@(\\w+)\\.(\\w+)',
  flags: 'gi',
  text: '联系邮箱：alice@example.com 或 bob@test.org\n无效格式：foo@bar',
  replacement: '$1 [$2.$3]',
};

const state = {
  op: 'match', // 'match' | 'replace'
  pattern: '',
  flags: 'gi',
  text: '',
  replacement: '',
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
    <div class="tool-page regex-tool">
      <div class="toolbar">
        <div class="segmented" role="tablist" aria-label="操作类型">
          <button class="segmented__btn" type="button" role="tab" data-op="match">匹配测试</button>
          <button class="segmented__btn" type="button" role="tab" data-op="replace">替换测试</button>
        </div>

        <div class="toolbar__actions">
          <button class="btn" type="button" data-action="sample">示例</button>
          <button class="btn" type="button" data-action="clear">清空</button>
        </div>
      </div>

      <div class="regex-bar">
        <label class="toolbar__label" for="regex-pattern">表达式</label>
        <input class="input regex-bar__input" id="regex-pattern" type="text" spellcheck="false"
          autocomplete="off" placeholder="输入正则表达式，无需斜杠..." />
        <div class="regex-bar__flags" id="regex-flags">
          ${FLAG_LABELS.map(
            (f) => `<label class="check flag"><input type="checkbox" data-flag="${f.key}" /><span class="flag__char">${f.key}</span><span>${f.label}</span></label>`,
          ).join('')}
        </div>
      </div>

      <div class="regex-bar" data-replace-only hidden>
        <label class="toolbar__label" for="regex-replacement">替换为</label>
        <input class="input regex-bar__input" id="regex-replacement" type="text" spellcheck="false"
          autocomplete="off" placeholder="支持 $1、$& 等替换引用..." />
      </div>

      <div class="status" id="regex-status" role="status">等待输入</div>

      <div class="split">
        <section class="pane">
          <div class="pane__head">
            <span>输入</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="regex-in-meta">0 字符</span>
              <button class="pane__copy" type="button" data-action="copy-input" title="复制输入">复制</button>
            </div>
          </div>
          <textarea class="pane__editor" id="regex-text" spellcheck="false" autocomplete="off"
            placeholder="输入待匹配的文本..."></textarea>
        </section>

        <section class="pane">
          <div class="pane__head">
            <span>输出</span>
            <div class="pane__head-right">
              <span class="pane__meta" id="regex-out-meta">—</span>
              <button class="pane__copy" type="button" data-action="copy-output" title="复制输出">复制</button>
            </div>
          </div>
          <div class="pane__output" id="regex-output">
            <div class="pane__empty">输入内容后在此查看结果</div>
          </div>
        </section>
      </div>
    </div>
  `;
}

export function mount(root) {
  const input = root.querySelector('#regex-text');
  const patternInput = root.querySelector('#regex-pattern');
  const replacementInput = root.querySelector('#regex-replacement');
  const flagsBox = root.querySelector('#regex-flags');
  const replaceOnly = root.querySelector('[data-replace-only]');
  const output = root.querySelector('#regex-output');
  const status = root.querySelector('#regex-status');
  const inMeta = root.querySelector('#regex-in-meta');
  const outMeta = root.querySelector('#regex-out-meta');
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
    replaceOnly.hidden = state.op !== 'replace';
    flagsBox.querySelectorAll('[data-flag]').forEach((box) => {
      box.checked = state.flags.includes(box.dataset.flag);
    });
    patternInput.value = state.pattern;
    replacementInput.value = state.replacement;
    input.value = state.text;
    input.placeholder = state.op === 'match'
      ? '输入待匹配的文本...'
      : '输入待替换的文本...';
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
    outMeta.textContent = '表达式错误';
    output.innerHTML = `<div class="pane__error">${escapeHtml(message)}</div>`;
    setStatus(`正则表达式错误 · ${message}`, true);
    syncCopyButtons();
  }

  function collectMatches(re, text) {
    const matches = [];
    let m;
    let guard = 0;
    while ((m = re.exec(text)) !== null && matches.length < MAX_MATCHES) {
      matches.push(m);
      if (!re.global) break;
      if (m[0] === '') re.lastIndex += 1;
      if (++guard > MAX_MATCHES * 2) break;
    }
    return matches;
  }

  function highlight(text, matches) {
    let html = '';
    let cursor = 0;
    matches.forEach((m, i) => {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (start < cursor) return;
      html += escapeHtml(text.slice(cursor, start));
      html += `<mark class="regex-hit ${i % 2 ? 'regex-hit--alt' : ''}">${escapeHtml(m[0] || '∅')}</mark>`;
      cursor = end;
    });
    html += escapeHtml(text.slice(cursor));
    return `<div class="regex-preview">${html || '<span class="regex-preview__empty">（空文本）</span>'}</div>`;
  }

  function matchHtml(text, matches) {
    const list = matches
      .map((m, i) => {
        const numbered = m.slice(1).map((g, j) => ({ label: `$${j + 1}`, value: g }));
        const named = m.groups ? Object.entries(m.groups) : [];
        const groups = named.length
          ? [
              ...named.map(([k, v]) => ({ label: k, value: v })),
              ...numbered.slice(named.length),
            ]
          : numbered;
        const groupHtml = groups
          .map(
            (g) => `<div class="regex-group"><span>${escapeHtml(g.label)}</span><code>${escapeHtml(
              g.value === undefined ? '(未参与匹配)' : g.value,
            )}</code></div>`,
          )
          .join('');
        return `
          <div class="regex-item">
            <div class="regex-item__head">
              <span class="regex-item__no">#${i + 1}</span>
              <code class="regex-item__value">${escapeHtml(m[0] || '∅')}</code>
              <span class="regex-item__pos">${m.index}–${m.index + m[0].length}</span>
            </div>
            ${groupHtml ? `<div class="regex-item__groups">${groupHtml}</div>` : ''}
          </div>`;
      })
      .join('');
    return `${highlight(text, matches)}<div class="regex-results">${list}</div>`;
  }

  function process() {
    state.text = input.value;
    inMeta.textContent = `${input.value.length} 字符`;
    syncCopyButtons();

    const pattern = patternInput.value;
    state.pattern = pattern;
    const flags = Array.from(flagsBox.querySelectorAll('[data-flag]:checked'))
      .map((box) => box.dataset.flag)
      .join('');
    state.flags = flags;
    state.replacement = replacementInput.value;

    if (!pattern && !input.value) {
      lastOutput = '';
      outMeta.textContent = '—';
      output.innerHTML = '<div class="pane__empty">输入内容后在此查看结果</div>';
      setStatus('等待输入');
      syncCopyButtons();
      return;
    }

    let re;
    try {
      re = new RegExp(pattern, flags);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
      return;
    }

    const text = input.value;
    if (state.op === 'replace') {
      if (!pattern) {
        lastOutput = text;
        outMeta.textContent = `${text.length} 字符`;
        output.innerHTML = `<pre class="pane__code">${escapeHtml(text)}</pre>`;
        setStatus('未输入表达式，原文输出');
        syncCopyButtons();
        return;
      }
      const matches = collectMatches(new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`), text);
      const replaced = text.replace(re, state.replacement);
      lastOutput = replaced;
      outMeta.textContent = `${replaced.length} 字符`;
      output.innerHTML = `<pre class="pane__code">${escapeHtml(replaced)}</pre>`;
      setStatus(`已替换 ${matches.length} 处${matches.length >= MAX_MATCHES ? '（仅统计前 500 处）' : ''}`);
      syncCopyButtons();
      return;
    }

    const matches = collectMatches(re, text);
    lastOutput = matches.map((m) => m[0]).join('\n');
    outMeta.textContent = `${matches.length} 处匹配`;
    output.innerHTML = matches.length
      ? matchHtml(text, matches)
      : '<div class="pane__empty">无匹配结果</div>';
    setStatus(matches.length
      ? `找到 ${matches.length} 处匹配${matches.length >= MAX_MATCHES ? '（仅显示前 500 处）' : ''}`
      : '无匹配结果');
    syncCopyButtons();
  }

  function scheduleProcess() {
    clearTimeout(debounce);
    debounce = setTimeout(process, 100);
  }

  segmented.addEventListener('click', (event) => {
    const btn = event.target.closest('.segmented__btn');
    if (!btn) return;
    state.op = btn.dataset.op;
    syncControls();
    process();
  });

  [patternInput, replacementInput].forEach((el) => el.addEventListener('input', scheduleProcess));
  flagsBox.addEventListener('change', scheduleProcess);
  input.addEventListener('input', () => {
    state.text = input.value;
    inMeta.textContent = `${input.value.length} 字符`;
    syncCopyButtons();
    scheduleProcess();
  });

  root.addEventListener('click', async (event) => {
    const btn = event.target.closest?.('[data-action]');
    const action = btn?.dataset.action;
    if (!action) return;

    switch (action) {
      case 'sample':
        state.pattern = SAMPLE.pattern;
        state.flags = SAMPLE.flags;
        state.text = SAMPLE.text;
        state.replacement = SAMPLE.replacement;
        syncControls();
        process();
        break;
      case 'clear':
        state.pattern = '';
        state.text = '';
        state.replacement = '';
        syncControls();
        process();
        patternInput.focus();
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

  syncControls();
  process();
}
