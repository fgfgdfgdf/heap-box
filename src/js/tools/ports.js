/* 端口占用：调用 Rust 命令 list_ports 只读查询，提供复制关闭命令 */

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

const state = {
  rows: [],
  query: '',
  listenOnly: false,
  loading: false,
  error: '',
  updatedAt: '',
};

export function view() {
  return `
    <div class="tool-page ports-page">
      <div class="toolbar">
        <div class="toolbar__group">
          <input class="ports-search" id="ports-search" type="search"
            placeholder="搜索端口、进程名、PID 或地址..." spellcheck="false" />
          <label class="check"><input type="checkbox" id="ports-listen-only" />仅监听</label>
        </div>
        <div class="toolbar__actions">
          <label class="check"><input type="checkbox" id="ports-auto" />自动刷新 5s</label>
          <button class="btn" id="ports-refresh" type="button">刷新</button>
          <span class="status" id="ports-status"></span>
        </div>
      </div>
      <div class="ports-hint">
        只读查询。需要结束进程时点击行尾「复制命令」，在 CMD 或 PowerShell 中自行执行；结束系统进程可能需要管理员权限。
      </div>
      <div class="ports-grid">
        <table class="ports-table">
          <thead>
            <tr>
              <th class="ports-col-proto">协议</th>
              <th class="ports-col-addr">本地地址</th>
              <th class="ports-col-port">端口</th>
              <th class="ports-col-state">状态</th>
              <th class="ports-col-pid">PID</th>
              <th class="ports-col-name">进程名</th>
              <th class="ports-col-action">操作</th>
            </tr>
          </thead>
          <tbody id="ports-body"></tbody>
        </table>
        <div class="ports-empty" id="ports-empty" hidden></div>
      </div>
    </div>
  `;
}

export function mount(root) {
  const searchEl = root.querySelector('#ports-search');
  const listenEl = root.querySelector('#ports-listen-only');
  const autoEl = root.querySelector('#ports-auto');
  const refreshEl = root.querySelector('#ports-refresh');
  const statusEl = root.querySelector('#ports-status');
  const bodyEl = root.querySelector('#ports-body');
  const emptyEl = root.querySelector('#ports-empty');
  const invoke = window.__TAURI__?.core?.invoke;

  const renderStatus = () => {
    if (state.error) {
      statusEl.textContent = state.error;
      statusEl.classList.add('is-error');
    } else {
      statusEl.classList.remove('is-error');
      statusEl.textContent = state.loading
        ? '正在读取...'
        : `共 ${state.rows.length} 条${state.updatedAt ? ` · 更新于 ${state.updatedAt}` : ''}`;
    }
  };

  const renderRows = () => {
    const q = state.query.trim().toLowerCase();
    const list = state.rows.filter((row) => {
      if (state.listenOnly && row.state !== 'LISTENING' && row.state !== '') return false;
      if (!q) return true;
      return [row.protocol, row.localAddress, row.port, row.state, row.pid, row.processName]
        .some((field) => String(field).toLowerCase().includes(q));
    });

    bodyEl.innerHTML = list
      .map((row) => {
        const stateHtml = row.state
          ? row.state === 'LISTENING'
            ? '<span class="ports-state ports-state--listen">LISTENING</span>'
            : `<span class="ports-state">${escapeHtml(row.state)}</span>`
          : '<span class="ports-state ports-state--udp">UDP</span>';
        return `
          <tr>
            <td class="ports-mono">${escapeHtml(row.protocol)}</td>
            <td class="ports-mono">${escapeHtml(row.localAddress)}</td>
            <td class="ports-mono ports-port">${escapeHtml(row.port)}</td>
            <td>${stateHtml}</td>
            <td class="ports-mono">${escapeHtml(row.pid)}</td>
            <td class="ports-name" title="${escapeHtml(row.processName)}">${escapeHtml(row.processName)}</td>
            <td>
              <button class="pane__copy ports-kill-copy" type="button"
                data-cmd="taskkill /PID ${escapeHtml(row.pid)} /F"
                title="复制 taskkill /PID ${escapeHtml(row.pid)} /F">复制命令</button>
            </td>
          </tr>
        `;
      })
      .join('');

    emptyEl.hidden = list.length > 0;
    emptyEl.textContent = state.loading
      ? '正在读取端口占用...'
      : state.error
        ? state.error
        : state.rows.length
          ? '没有匹配的端口记录'
          : '暂无端口数据';
    renderStatus();
  };

  const refresh = async () => {
    if (!invoke) {
      state.error = '请在 heapbox 桌面应用中运行此功能';
      state.rows = [];
      renderRows();
      return;
    }
    state.loading = true;
    state.error = '';
    renderStatus();
    try {
      const rows = await invoke('list_ports');
      state.rows = Array.isArray(rows) ? rows : [];
      const now = new Date();
      state.updatedAt = now.toTimeString().slice(0, 8);
    } catch (err) {
      state.error = `读取失败：${err?.message ?? err}`;
      state.rows = [];
    } finally {
      state.loading = false;
      renderRows();
    }
  };

  let searchTimer = null;
  searchEl.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = searchEl.value;
      renderRows();
    }, 100);
  });

  listenEl.addEventListener('change', () => {
    state.listenOnly = listenEl.checked;
    renderRows();
  });

  refreshEl.addEventListener('click', refresh);

  autoEl.addEventListener('change', () => {
    if (autoEl.checked) {
      refresh();
      autoEl._timer = setInterval(() => {
        if (!root.isConnected) {
          clearInterval(autoEl._timer);
          autoEl._timer = null;
          return;
        }
        refresh();
      }, 5000);
    } else if (autoEl._timer) {
      clearInterval(autoEl._timer);
      autoEl._timer = null;
    }
  });

  bodyEl.addEventListener('click', async (event) => {
    const btn = event.target.closest('.ports-kill-copy');
    if (!btn) return;
    const ok = await copyText(btn.dataset.cmd);
    const label = btn.textContent;
    btn.textContent = ok ? '已复制' : '复制失败';
    setTimeout(() => {
      btn.textContent = label;
    }, 1200);
  });

  refresh();
}
