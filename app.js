/* ================= 存储 ================= */
const STORE_KEY = 'anytrend_v1';
const LAST_PROJECT_KEY = 'anytrend_last_project';

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { version: 1, projects: [] };
    const data = JSON.parse(raw);
    if (!Array.isArray(data.projects)) data.projects = [];
    data.projects.forEach(p => normalizeProject(p));
    return data;
  } catch (e) {
    console.error('读取失败', e);
    return { version: 1, projects: [] };
  }
}
function saveStore() { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }

function normalizeProject(p) {
  if (!Array.isArray(p.fields) || p.fields.length === 0) p.fields = ['数值'];
  if (!Array.isArray(p.points)) p.points = [];
  p.points.forEach(pt => {
    if (!Array.isArray(pt.values)) {
      pt.values = [Number(pt.value)];
      delete pt.value;
    }
    while (pt.values.length < p.fields.length) pt.values.push(null);
    if (pt.values.length > p.fields.length) pt.values = pt.values.slice(0, p.fields.length);
  });
}

let store = loadStore();
let currentTab = 'record';
let currentProjectName = localStorage.getItem(LAST_PROJECT_KEY) || null;
let chart = null;

/* ================= 工具 ================= */
function uid() { return 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8); }
function timeKey(t) { return String(t).slice(0, 16); }
function formatTime(t) { return String(t).replace('T', ' '); }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function nowLocal() {
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function getProject(name) { return store.projects.find(p => p.name === name); }
function sortPoints(points) { return [...points].sort((a, b) => a.time.localeCompare(b.time)); }
function ensureCurrentProject() {
  if (currentProjectName && getProject(currentProjectName)) return;
  currentProjectName = store.projects.length ? store.projects[0].name : null;
  if (currentProjectName) localStorage.setItem(LAST_PROJECT_KEY, currentProjectName);
}
function setCurrentProject(name) { currentProjectName = name; localStorage.setItem(LAST_PROJECT_KEY, name); }

// 解析多值：连续两个及以上点 / 全角点 / 中文句号 / 空格 / 逗号 / 斜杠 / 分号 均可作分隔符
function parseValues(str, fieldCount) {
  let s = String(str).trim();
  s = s.replace(/[．。]/g, '.');        // 全角点、中文句号 → 英文点
  s = s.replace(/\.{2,}/g, ' ');        // 连续两个及以上点 → 空格
  s = s.replace(/[,，;/；\t]+/g, ' ');   // 其他分隔符 → 空格
  const parts = s.split(/\s+/).filter(Boolean);

  if (parts.length !== fieldCount) {
    return {
      ok: false,
      msg: fieldCount === 1
        ? '请输入 1 个数字'
        : `需要输入 ${fieldCount} 个数字，用连续两个点（..）分隔`
    };
  }
  const values = parts.map(Number);
  if (values.some(v => !Number.isFinite(v))) {
    return { ok: false, msg: '请输入有效数字（小数用单点，多个值用连续两个点分隔）' };
  }
  return { ok: true, values };
}

/* ================= 确认弹层 ================= */
function showConfirm(title, text, onOk) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmText').textContent = text;
  const modal = document.getElementById('confirmModal');
  modal.classList.add('open');
  document.getElementById('confirmCancel').onclick = () => modal.classList.remove('open');
  document.getElementById('confirmOk').onclick = () => { modal.classList.remove('open'); onOk(); };
}

/* ================= 项目选择器 ================= */
function openPicker() {
  const modal = document.getElementById('pickerModal');
  const list = document.getElementById('pickerList');
  if (store.projects.length === 0) {
    list.innerHTML = `<div class="empty">还没有项目，点击下方“新建项目”。</div>`;
  } else {
    list.innerHTML = store.projects.map(p => {
      const pts = sortPoints(p.points || []);
      const last = pts.length ? formatTime(pts[pts.length - 1].time) : '暂无数据';
      const active = p.name === currentProjectName ? ' style="color:var(--primary);font-weight:700;"' : '';
      const fields = p.fields.join(' / ');
      return `<div class="modal-list-item" data-name="${encodeURIComponent(p.name)}">
        <div><div${active}>${escapeHtml(p.name)}</div>
        <div class="meta">${escapeHtml(fields)} · ${pts.length} 条 · 最近：${last}</div></div>
        <div>${p.name === currentProjectName ? '✓' : ''}</div>
      </div>`;
    }).join('');
  }
  modal.classList.add('open');
  list.querySelectorAll('.modal-list-item').forEach(el => {
    el.onclick = () => {
      setCurrentProject(decodeURIComponent(el.dataset.name));
      modal.classList.remove('open');
      render();
    };
  });
}
document.getElementById('pickerCancel').onclick = () => document.getElementById('pickerModal').classList.remove('open');
document.getElementById('pickerNew').onclick = () => {
  document.getElementById('pickerModal').classList.remove('open');
  openProjectModal('new');
};

/* ================= 项目弹层 ================= */
let projectModalMode = 'new', projectRenameOld = null;

function openProjectModal(mode, oldName) {
  projectModalMode = mode;
  projectRenameOld = oldName || null;
  document.getElementById('projectModalTitle').textContent = mode === 'new' ? '新建项目' : '编辑项目';
  const nameInput = document.getElementById('projectNameInput');
  const fieldsInput = document.getElementById('projectFieldsInput');
  if (mode === 'rename') {
    const p = getProject(oldName);
    nameInput.value = oldName;
    fieldsInput.value = p.fields.join(' ');
  } else {
    nameInput.value = '';
    fieldsInput.value = '';
  }
  document.getElementById('projectModal').classList.add('open');
  setTimeout(() => nameInput.focus(), 60);
}
document.getElementById('projectCancel').onclick = () => document.getElementById('projectModal').classList.remove('open');
document.getElementById('projectSave').onclick = () => {
  const name = document.getElementById('projectNameInput').value.trim();
  const fieldsRaw = document.getElementById('projectFieldsInput').value.trim();
  if (!name) { alert('请输入项目名称'); return; }
  const fields = fieldsRaw ? fieldsRaw.split(/\s+/).filter(Boolean) : ['数值'];

  if (projectModalMode === 'new') {
    if (getProject(name)) { alert('已存在同名项目'); return; }
    store.projects.push({ id: uid(), name, fields, createdAt: new Date().toISOString(), points: [] });
    saveStore();
    setCurrentProject(name);
  } else {
    if (name !== projectRenameOld && getProject(name)) { alert('已存在同名项目'); return; }
    const p = getProject(projectRenameOld);
    if (p) {
      const oldCount = p.fields.length;
      if (fields.length !== oldCount && p.points.length > 0) {
        if (!confirm('字段数量变化后，旧数据字段对应关系会按位置调整，可能不准确。继续？')) return;
        p.points.forEach(pt => {
          while (pt.values.length < fields.length) pt.values.push(null);
          if (pt.values.length > fields.length) pt.values = pt.values.slice(0, fields.length);
        });
      }
      p.name = name;
      p.fields = fields;
      if (currentProjectName === projectRenameOld) setCurrentProject(name);
    }
    saveStore();
  }
  document.getElementById('projectModal').classList.remove('open');
  render();
};

/* ================= 主渲染 ================= */
function render() {
  ensureCurrentProject();
  document.querySelectorAll('#tabbar button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === currentTab);
  });
  if (currentTab === 'record') renderRecord();
  else if (currentTab === 'trend') renderTrend();
  else renderData();
}

/* ---------- 记录页 ---------- */
function renderRecord() {
  document.getElementById('headerTitle').textContent = '任意趋势';
  const app = document.getElementById('app');

  if (store.projects.length === 0) {
    app.innerHTML = `
      <div class="card">
        <div class="empty">还没有项目。先新建一个项目。</div>
        <button class="btn block" id="btnFirstProject">＋ 新建项目</button>
      </div>`;
    document.getElementById('btnFirstProject').onclick = () => openProjectModal('new');
    return;
  }

  const project = getProject(currentProjectName);
  const pts = sortPoints(project.points || []);
  const recent = [...pts].reverse().slice(0, 5);
  const fieldsHint = project.fields.length > 1
    ? `按顺序输入 ${project.fields.length} 个数字，用 .. 分隔：${project.fields.join(' / ')}`
    : `输入数值（${project.fields[0]}）`;

  app.innerHTML = `
    <div class="card">
      <div class="project-picker" id="projectPicker">
        <div>
          <div class="name">${escapeHtml(project.name)}</div>
          <div class="hint">字段：${escapeHtml(project.fields.join(' / '))} · 点击切换项目</div>
        </div>
        <div style="font-size:20px;color:var(--muted);">▾</div>
      </div>
    </div>

    <div class="card">
      <div class="field">
        <label>时间</label>
        <input type="datetime-local" id="entryTime">
      </div>
      <div class="field">
        <label>数值</label>
        <input type="text" inputmode="decimal" id="entryValue" placeholder="例如 131.5..28.3">
        <div class="muted-tip" style="margin-top:4px;">${escapeHtml(fieldsHint)}</div>
      </div>
      <div class="field">
        <label>备注（可选）</label>
        <textarea id="entryNote" placeholder="例如 早上量"></textarea>
      </div>
      <button class="btn block" id="entrySave">保存记录</button>
    </div>

    <div class="card">
      <div style="font-weight:600;margin-bottom:6px;">最近记录（${escapeHtml(project.name)}）</div>
      ${recent.length === 0 ? '<div class="empty">暂无数据</div>' :
        recent.map(pt => `
          <div class="recent-item">
            <div>
              <div class="time">${formatTime(pt.time)}</div>
              ${pt.note ? `<div class="note">${escapeHtml(pt.note)}</div>` : ''}
            </div>
            <div style="text-align:right;">
              <div class="vals">
                ${pt.values.map((v, i) => `<span>${escapeHtml(project.fields[i] || '')}: ${v === null ? '-' : v}</span>`).join('')}
              </div>
            </div>
          </div>`).join('')}
      <div class="muted-tip" style="margin-top:8px;">完整列表和编辑/删除在“趋势”页。</div>
    </div>
  `;

  document.getElementById('projectPicker').onclick = openPicker;

  const timeInput = document.getElementById('entryTime');
  const valueInput = document.getElementById('entryValue');
  const noteInput = document.getElementById('entryNote');
  timeInput.value = nowLocal();

  document.getElementById('entrySave').onclick = () => {
    const time = timeInput.value;
    const valueStr = valueInput.value.trim();
    const note = noteInput.value.trim();
    if (!time) { alert('请选择时间'); return; }
    const parsed = parseValues(valueStr, project.fields.length);
    if (!parsed.ok) { alert(parsed.msg); return; }

    const key = timeKey(time);
    const existing = project.points.find(p => timeKey(p.time) === key);
    const doSave = () => {
      if (existing) {
        existing.time = key;
        existing.values = parsed.values;
        existing.note = note;
      } else {
        project.points.push({ time: key, values: parsed.values, note });
      }
      saveStore();
      timeInput.value = nowLocal();
      valueInput.value = '';
      noteInput.value = '';
      renderRecord();
    };

    if (existing) {
      showConfirm('覆盖确认', `“${formatTime(key)}”已有数据，是否用新值覆盖？`, doSave);
    } else {
      doSave();
    }
  };
}

/* ---------- 趋势页 ---------- */
function renderTrend() {
  document.getElementById('headerTitle').textContent = currentProjectName ? `趋势 · ${currentProjectName}` : '趋势';
  const app = document.getElementById('app');

  if (!currentProjectName || !getProject(currentProjectName)) {
    app.innerHTML = `<div class="card"><div class="empty">请先在“记录”页选择或新建项目。</div></div>`;
    return;
  }
  const project = getProject(currentProjectName);
  const pts = sortPoints(project.points || []);

  app.innerHTML = `
    <div class="card">
      <div class="project-picker" id="projectPicker">
        <div>
          <div class="name">${escapeHtml(project.name)}</div>
          <div class="hint">字段：${escapeHtml(project.fields.join(' / '))} · 点击切换项目</div>
        </div>
        <div style="font-size:20px;color:var(--muted);">▾</div>
      </div>
    </div>

    <div class="card">
      <div class="chart-wrap"><canvas id="chart"></canvas></div>
      ${pts.length === 0 ? '<div class="empty">暂无数据，去“记录”页添加。</div>' : ''}
    </div>

    <div class="card">
      <div style="font-weight:600;margin-bottom:6px;">全部数据（按时间倒序）</div>
      ${pts.length === 0 ? '<div class="empty">暂无数据</div>' :
        [...pts].reverse().map(pt => `
          <div class="recent-item">
            <div>
              <div class="time">${formatTime(pt.time)}</div>
              ${pt.note ? `<div class="note">${escapeHtml(pt.note)}</div>` : ''}
            </div>
            <div style="text-align:right;">
              <div class="vals">
                ${pt.values.map((v, i) => `<span>${escapeHtml(project.fields[i] || '')}: ${v === null ? '-' : v}</span>`).join('')}
              </div>
              <div style="margin-top:6px;display:flex;gap:6px;justify-content:flex-end;">
                <button class="btn small secondary" data-edit="${pt.time}">编辑</button>
                <button class="btn small danger" data-del="${pt.time}">删除</button>
              </div>
            </div>
          </div>`).join('')}
    </div>
  `;

  document.getElementById('projectPicker').onclick = openPicker;

  app.querySelectorAll('[data-edit]').forEach(btn => {
    btn.onclick = () => openEditModal(project, btn.dataset.edit);
  });
  app.querySelectorAll('[data-del]').forEach(btn => {
    btn.onclick = () => {
      const t = btn.dataset.del;
      showConfirm('删除确认', `确定删除 ${formatTime(t)} 的数据？`, () => {
        project.points = project.points.filter(p => p.time !== t);
        saveStore();
        renderTrend();
      });
    };
  });

  if (pts.length > 0) drawChart(project, pts); else if (chart) { chart.destroy(); chart = null; }
}

function openEditModal(project, time) {
  const pt = project.points.find(p => p.time === time);
  if (!pt) return;
  const modal = document.getElementById('confirmModal');
  document.getElementById('confirmTitle').textContent = '编辑数据';
  const box = document.getElementById('confirmText');
  const valStr = pt.values.map(v => v === null ? '' : v).join('..');
  box.innerHTML = `
    <div class="field"><label>时间</label><input type="datetime-local" id="editTime" value="${pt.time}"></div>
    <div class="field"><label>数值（${escapeHtml(project.fields.join(' / '))}，用 .. 分隔）</label>
      <input type="text" inputmode="decimal" id="editValue" value="${escapeHtml(valStr)}"></div>
    <div class="field"><label>备注</label><textarea id="editNote">${escapeHtml(pt.note || '')}</textarea></div>
  `;
  modal.classList.add('open');
  document.getElementById('confirmCancel').onclick = () => modal.classList.remove('open');
  document.getElementById('confirmOk').onclick = () => {
    const newTime = document.getElementById('editTime').value;
    const newValStr = document.getElementById('editValue').value.trim();
    const newNote = document.getElementById('editNote').value.trim();
    if (!newTime) { alert('请选择时间'); return; }
    const parsed = parseValues(newValStr, project.fields.length);
    if (!parsed.ok) { alert(parsed.msg); return; }
    const newKey = timeKey(newTime);
    const conflict = project.points.find(p => timeKey(p.time) === newKey && p.time !== pt.time);
    if (conflict) {
      showConfirm('覆盖确认', `“${formatTime(newKey)}”已有数据，是否覆盖？`, () => {
        project.points = project.points.filter(p => p.time !== pt.time && p.time !== conflict.time);
        project.points.push({ time: newKey, values: parsed.values, note: newNote });
        saveStore();
        modal.classList.remove('open');
        renderTrend();
      });
      return;
    }
    pt.time = newKey; pt.values = parsed.values; pt.note = newNote;
    saveStore();
    modal.classList.remove('open');
    renderTrend();
  };
}

/* ---------- 图表 ---------- */
const COLORS = ['#2f6fed', '#e5484d', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#4b5563'];

function drawChart(project, points) {
  const canvas = document.getElementById('chart');
  if (!canvas) return;
  if (chart) chart.destroy();

  const labels = points.map((_, i) => `#${i + 1}`);
  const datasets = project.fields.map((field, idx) => ({
    label: field,
    data: points.map(p => p.values[idx] === null ? null : p.values[idx]),
    borderColor: COLORS[idx % COLORS.length],
    backgroundColor: COLORS[idx % COLORS.length] + '22',
    pointRadius: 4,
    pointHoverRadius: 7,
    tension: 0.25,
    spanGaps: true,
    fill: project.fields.length === 1
  }));

  chart = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: true },
      plugins: {
        legend: { display: project.fields.length > 1, position: 'bottom' },
        tooltip: {
          callbacks: {
            title: items => formatTime(points[items[0].dataIndex].time),
            label: item => {
              const p = points[item.dataIndex];
              const arr = [];
              project.fields.forEach((f, i) => {
                if (p.values[i] !== null) arr.push(`${f}: ${p.values[i]}`);
              });
              if (p.note) arr.push(`备注: ${p.note}`);
              return arr;
            }
          }
        }
      },
      scales: {
        x: { title: { display: true, text: '记录顺序' }, ticks: { maxRotation: 0, autoSkip: true } },
        y: { title: { display: false }, beginAtZero: false }
      }
    }
  });
}

/* ---------- 数据页 ---------- */
function renderData() {
  document.getElementById('headerTitle').textContent = '数据';
  const app = document.getElementById('app');

  app.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <div style="font-weight:600;">项目管理</div>
        <button class="btn small" id="btnNewProject">＋ 新建</button>
      </div>
      ${store.projects.length === 0 ? '<div class="empty">暂无项目</div>' :
        store.projects.map(p => {
          const pts = sortPoints(p.points || []);
          const last = pts.length ? formatTime(pts[pts.length - 1].time) : '暂无数据';
          return `<div class="project-row">
            <div>
              <div class="name">${escapeHtml(p.name)}</div>
              <div class="meta">${escapeHtml(p.fields.join(' / '))} · ${pts.length} 条 · 最近：${last}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button class="btn small secondary" data-rename="${encodeURIComponent(p.name)}">编辑</button>
              <button class="btn small danger" data-delete="${encodeURIComponent(p.name)}">删除</button>
            </div>
          </div>`;
        }).join('')}
    </div>

    <div class="card">
      <div style="font-weight:600;margin-bottom:8px;">备份与同步</div>
      <div class="row" style="margin-bottom:10px;">
        <button class="btn secondary" id="btnExport">导出 JSON</button>
        <button class="btn secondary" id="btnImport">导入 JSON</button>
      </div>
      <input type="file" id="fileInput" accept=".json,application/json" class="hidden">
      <div class="muted-tip">
        导出文件可传到电脑备份。导入时：同名项目合并；同一时间点以导入数据为准覆盖；不同名项目新建。
        换设备或清缓存前请先导出备份。
      </div>
    </div>

    <div class="card">
      <button class="btn danger block" id="btnClearAll">清空所有数据</button>
    </div>
  `;

  document.getElementById('btnNewProject').onclick = () => openProjectModal('new');
  app.querySelectorAll('[data-rename]').forEach(btn => {
    btn.onclick = () => openProjectModal('rename', decodeURIComponent(btn.dataset.rename));
  });
  app.querySelectorAll('[data-delete]').forEach(btn => {
    btn.onclick = () => {
      const name = decodeURIComponent(btn.dataset.delete);
      showConfirm('删除项目', `确定删除项目“${name}”及其所有数据？`, () => {
        store.projects = store.projects.filter(p => p.name !== name);
        if (currentProjectName === name) currentProjectName = null;
        saveStore();
        render();
      });
    };
  });

  document.getElementById('btnExport').onclick = exportData;
  document.getElementById('btnImport').onclick = () => document.getElementById('fileInput').click();
  document.getElementById('fileInput').onchange = e => {
    const f = e.target.files[0];
    if (f) importData(f);
    e.target.value = '';
  };
  document.getElementById('btnClearAll').onclick = () => {
    showConfirm('清空所有数据', '此操作不可恢复，建议先导出备份。确定清空？', () => {
      store = { version: 1, projects: [] };
      currentProjectName = null;
      localStorage.removeItem(LAST_PROJECT_KEY);
      saveStore();
      render();
    });
  };
}

/* ---------- 导入导出 ---------- */
function exportData() {
  const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  a.href = url;
  a.download = `任意趋势-${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const incoming = JSON.parse(reader.result);
      if (!incoming || !Array.isArray(incoming.projects)) throw new Error('文件格式不正确');
      let newProjects = 0, newPoints = 0, overwritten = 0;

      incoming.projects.forEach(ip => {
        if (!ip || typeof ip.name !== 'string' || !ip.name.trim()) return;
        const name = ip.name.trim();
        let local = getProject(name);
        if (!local) {
          const fields = Array.isArray(ip.fields) && ip.fields.length ? ip.fields : ['数值'];
          local = { id: ip.id || uid(), name, fields, createdAt: ip.createdAt || new Date().toISOString(), points: [] };
          store.projects.push(local);
          newProjects++;
        }
        if (!Array.isArray(ip.points)) return;
        ip.points.forEach(pt => {
          if (!pt || !pt.time) return;
          let vals;
          if (Array.isArray(pt.values)) vals = pt.values.map(v => Number.isFinite(Number(v)) ? Number(v) : null);
          else if (pt.value !== undefined) vals = [Number(pt.value)];
          else return;
          while (vals.length < local.fields.length) vals.push(null);
          if (vals.length > local.fields.length) vals = vals.slice(0, local.fields.length);

          const key = timeKey(pt.time);
          const note = typeof pt.note === 'string' ? pt.note : '';
          const existing = local.points.find(p => timeKey(p.time) === key);
          if (existing) {
            existing.time = key;
            existing.values = vals;
            existing.note = note;
            overwritten++;
          } else {
            local.points.push({ time: key, values: vals, note });
            newPoints++;
          }
        });
      });

      saveStore();
      alert(`导入完成：\n新增项目 ${newProjects} 个\n新增数据 ${newPoints} 条\n覆盖数据 ${overwritten} 条`);
      render();
    } catch (e) {
      alert('导入失败：' + e.message);
    }
  };
  reader.readAsText(file);
}

/* ================= 底部 Tab ================= */
document.querySelectorAll('#tabbar button').forEach(btn => {
  btn.onclick = () => {
    currentTab = btn.dataset.tab;
    render();
  };
});

/* ================= 启动 ================= */
render();