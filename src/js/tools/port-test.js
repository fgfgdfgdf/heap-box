/* 端口测试：开放 TCP/UDP 端口，显示收到的所有字符并原样回显给发送方 */

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);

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

const nowTime = () => new Date().toTimeString().slice(0, 8);

const state = {
  active: null,
  lines: [],
  raw: [],
  bytes: 0,
  busy: false,
  error: '',
};

let unlisten = null;

export function view() {
  return `
    <div class="tool-page pt-page">
      <div class="toolbar">
        <div class="toolbar__group">
          <span class="toolbar__label">端口</span>
          <input class="pt-input" id="pt-port" type="number" min="1" max="65535" value="9000" spellcheck="false" />
          <select class="select" id="pt-protocol" aria-label="协议">
            <option value="TCP" selected>TCP</option>
            <option value="UDP">UDP</option>
          </select>
          <select class="select" id="pt-bind" aria-label="监听地址">
            <option value="127.0.0.1" selected>127.0.0.1（仅本机）</option>
            <option value="0.0.0.0">0.0.0.0（所有网卡）</option>
          </select>
          <button class="btn pt-primary" id="pt-toggle" type="button">开放端口</button>
        </div>
        <div class="toolbar__actions">
          <button class="pane__copy" id="pt-copy" type="button">复制记录</button>
          <button class="pane__copy" id="pt-clear" type="button">清空</button>
          <span class="status" id="pt-status"></span>
        </div>
      </div>
      <div class="ports-hint">
        收到的数据会实时显示在下方并原样回显给发送方。监听 0.0.0.0 时 Windows 可能弹出防火墙提示；1–1024 端口需管理员权限。
      </div>
      <div class="pt-log" id="pt-log" aria-live="polite"></div>
    </div>
  `;
}

export function mount(root) {
  const portEl = root.querySelector('#pt-port');
  const protocolEl = root.querySelector('#pt-protocol');
  const bindEl = root.querySelector('#pt-bind');
  const toggleEl = root.querySelector('#pt-toggle');
  const copyEl = root.querySelector('#pt-copy');
  const clearEl = root.querySelector('#pt-clear');
  const statusEl = root.querySelector('#pt-status');
  const logEl = root.querySelector('#pt-log');
  const tauri = window.__TAURI__;
  const invoke = tauri?.core?.invoke;

  const renderStatus = () => {
    statusEl.classList.toggle('is-error', Boolean(state.error));
    if (state.error) {
      statusEl.textContent = state.error;
    } else if (state.active) {
      const a = state.active;
      statusEl.textContent = `${a.protocol} ${a.bind}:${a.port} 监听中 · 已收 ${state.bytes} 字节`;
    } else {
      statusEl.textContent = `未监听 · 已收 ${state.bytes} 字节`;
    }
  };

  const renderLog = () => {
    logEl.innerHTML = state.lines
      .map((line) => `<div class="pt-line pt-line--${line.kind}"><span class="pt-time">[${line.time}]</span><span class="pt-meta">${escapeHtml(line.meta)}</span><span class="pt-text">${escapeHtml(line.text)}</span></div>`)
      .join('');
    logEl.scrollTop = logEl.scrollHeight;
    renderStatus();
  };

  const append = (event) => {
    const kind = event.kind || 'info';
    const meta = kind === 'recv' ? `← ${event.peer || ''} (${event.bytes} B)` : event.peer || '';
    const text = event.text ?? '';
    state.lines.push({ kind, meta, text, time: nowTime() });
    if (state.lines.length > 1000) state.lines.shift();
    if (kind === 'recv') {
      state.bytes += Number(event.bytes) || 0;
      state.raw.push(text);
      if (state.raw.length > 1000) state.raw.shift();
    }
    renderLog();
  };

  const syncControls = () => {
    const active = state.active;
    portEl.disabled = Boolean(active);
    protocolEl.disabled = Boolean(active);
    bindEl.disabled = Boolean(active);
    toggleEl.textContent = active ? '停止监听' : '开放端口';
    toggleEl.classList.toggle('is-running', Boolean(active));
    renderStatus();
  };

  const bindEvents = async () => {
    if (unlisten) {
      unlisten();
      unlisten = null;
    }
    if (!tauri?.event?.listen) return;
    unlisten = await tauri.event.listen('port-test-data', ({ payload }) => {
      if (!root.isConnected) {
        unlisten?.();
        unlisten = null;
        return;
      }
      append(payload);
    });
  };

  const start = async () => {
    const port = Number(portEl.value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      state.error = '请输入 1–65535 之间的端口号';
      renderStatus();
      return;
    }
    state.error = '';
    state.busy = true;
    renderStatus();
    try {
      await invoke('start_port_test', {
        port,
        protocol: protocolEl.value,
        bind: bindEl.value,
      });
      state.active = { port, protocol: protocolEl.value, bind: bindEl.value };
    } catch (err) {
      state.error = `开放失败：${err?.message ?? err}`;
    } finally {
      state.busy = false;
      syncControls();
    }
  };

  const stop = async () => {
    if (!state.active) return;
    try {
      await invoke('stop_port_test', {
        port: state.active.port,
        protocol: state.active.protocol,
      });
      append({
        kind: 'info',
        peer: `${state.active.protocol} ${state.active.bind}:${state.active.port}`,
        text: '已停止监听',
      });
    } catch (err) {
      state.error = `停止失败：${err?.message ?? err}`;
    } finally {
      state.active = null;
      syncControls();
    }
  };

  toggleEl.addEventListener('click', () => (state.active ? stop() : start()));

  copyEl.addEventListener('click', async () => {
    const ok = await copyText(state.raw.join(''));
    const label = copyEl.textContent;
    copyEl.textContent = ok ? '已复制' : '复制失败';
    setTimeout(() => {
      copyEl.textContent = label;
    }, 1200);
  });

  clearEl.addEventListener('click', () => {
    state.lines = [];
    state.raw = [];
    state.bytes = 0;
    state.error = '';
    renderLog();
  });

  bindEvents();
  if (!invoke) {
    state.error = '请在 heapbox 桌面应用中运行此功能';
    renderStatus();
    return;
  }

  invoke('active_port_tests')
    .then((list) => {
      if (!root.isConnected || !Array.isArray(list) || !list.length) return;
      const a = list[0];
      state.active = { port: a.port, protocol: a.protocol, bind: a.bind };
      portEl.value = a.port;
      protocolEl.value = a.protocol;
      bindEl.value = a.bind;
      append({ kind: 'info', peer: `${a.protocol} ${a.bind}:${a.port}`, text: '恢复已有监听' });
      syncControls();
    })
    .catch(() => {});

  renderLog();
  syncControls();
}
