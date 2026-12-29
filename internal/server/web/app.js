// ─────────────────────────────────────────────────────────────
//  OperatorLM settings · client logic
// ─────────────────────────────────────────────────────────────

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// ── Theme toggle ────────────────────────────────────────────
(function initTheme() {
  const KEY = 'operatorlm.theme';
  const apply = (t) => document.documentElement.setAttribute('data-theme', t);
  const current = () => document.documentElement.getAttribute('data-theme') || 'dark';
  const wire = () => {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = current() === 'light' ? 'dark' : 'light';
      apply(next);
      try { localStorage.setItem(KEY, next); } catch (_) {}
    });
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire, { once: true });
  } else {
    wire();
  }
})();

// ── HTTP helper ─────────────────────────────────────────────
async function api(method, url, body) {
  // X-OperatorLM-Admin is a CSRF marker: the server requires it on
  // state-changing admin endpoints. Sending it unconditionally is harmless
  // for other routes.
  const opts = { method, headers: { 'X-OperatorLM-Admin': '1' } };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || (text && text.trim()) || res.statusText;
    throw new Error(msg);
  }
  return data;
}

const kindOf = (p, model) => p?.model_kinds?.[model] || 'chat';
const modelLabel = (model, kind) => kind && kind !== 'chat' ? `${model} (${kind})` : model;
const pickKinds = (models, kinds) => Object.fromEntries(models.filter(m => kinds[m]).map(m => [m, kinds[m]]));

// ── Toasts ──────────────────────────────────────────────────
function toast(message, type = 'info') {
  const host = $('#toast-host');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, 3500);
}

// ── Tabs ────────────────────────────────────────────────────
const navItems = $$('.nav-item');
const panes    = $$('.tab-pane');
function activate(tab) {
  navItems.forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  panes   .forEach(p => p.classList.toggle('active', p.dataset.pane === tab));
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
}
navItems.forEach(b => b.addEventListener('click', () => {
  activate(b.dataset.tab);
  if (b.dataset.tab === 'tryit' && typeof loadLocalAuth === 'function') loadLocalAuth();
  if (b.dataset.tab === 'localmodels' && typeof loadLocalModels === 'function') loadLocalModels();
  if (b.dataset.tab === 'about' && typeof loadAbout === 'function') loadAbout();
}));
const initial = location.hash.replace('#','') || 'providers';
if ($$(`.nav-item[data-tab="${initial}"]`).length) activate(initial);

// ── Defaults ────────────────────────────────────────────────
const DEFAULTS = {
  openai:          { prefix: 'openai/',     base_url: 'https://api.openai.com/v1' },
  openrouter:      { prefix: 'openrouter/', base_url: 'https://openrouter.ai/api/v1' },
  groq:            { prefix: 'groq/',       base_url: 'https://api.groq.com/openai/v1' },
  gemini:          { prefix: 'gemini/',     base_url: 'https://generativelanguage.googleapis.com/v1beta' },
  'chatgpt-codex': { prefix: 'chatgpt/',    base_url: '' },
  'opencode-zen':  { prefix: 'zen/',        base_url: 'https://opencode.ai/zen/v1' },
  'nvidia-nim':    { prefix: 'nvidia/',     base_url: 'https://integrate.api.nvidia.com/v1' },
  mistral:         { prefix: 'mistral/',    base_url: 'https://api.mistral.ai/v1' },
  bedrock:         { prefix: 'bedrock/',    base_url: 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1' },
  'azure-openai':  { prefix: 'azure/',      base_url: 'https://YOUR-RESOURCE.openai.azure.com', api_version: '2024-10-21' },
  antigravity:     { prefix: 'antigravity/', base_url: '' },
  custom:          { prefix: 'custom/',     base_url: 'http://localhost:8080/v1' },
};

// in-memory snapshots
let providers = [];
let aliases   = [];
let discoveredProjects = [];

function populateProjectSelect(sel, filterVal = '') {
  if (!sel) return;
  const currentVal = sel.value;
  sel.innerHTML = '<option value="">-- Auto-detect (recommended) --</option>';
  const lowerFilter = filterVal.toLowerCase();
  discoveredProjects.forEach(p => {
    if (!lowerFilter || p.path.toLowerCase().includes(lowerFilter) || p.id.toLowerCase().includes(lowerFilter)) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = `${p.path} (${p.id.slice(0, 8)})`;
      sel.appendChild(o);
    }
  });
  sel.value = currentVal;
}

async function loadAntigravityProjects() {
  try {
    discoveredProjects = await api('GET', '/admin/antigravity/projects') || [];
    const mainSel = document.getElementById('antigravity-project-select');
    const editSel = document.getElementById('edit-project-id');
    const mainSearch = document.getElementById('antigravity-project-search');
    const editSearch = document.getElementById('edit-project-search');

    populateProjectSelect(mainSel);
    populateProjectSelect(editSel);

    if (mainSearch && mainSel && !mainSearch.dataset.wired) {
      mainSearch.dataset.wired = 'true';
      mainSearch.addEventListener('input', () => populateProjectSelect(mainSel, mainSearch.value));
    }
    if (editSearch && editSel && !editSearch.dataset.wired) {
      editSearch.dataset.wired = 'true';
      editSearch.addEventListener('input', () => populateProjectSelect(editSel, editSearch.value));
    }
  } catch (e) {
    console.error('Failed to load Antigravity projects:', e);
  }
}

// ─────────────────────────────────────────────────────────────
//  Providers tab
// ─────────────────────────────────────────────────────────────

const provForm = $('#provider-form');
const provFields = {
  name:    $('[name=name]',        provForm),
  type:    $('[name=type]',        provForm),
  prefix:  $('[name=prefix]',      provForm),
  base:    $('[name=base_url]',    provForm),
  apiKey:  $('[name=api_key]',     provForm),
  apiVer:  $('[name=api_version]', provForm),
};
const probeBtn     = $('#probe-btn');
const probeStatus  = $('#probe-status');
const modelsBlock  = $('#models-block');
const modelsSelect = $('#models-select');
const saveBtn      = $('#save-btn');
const apikeyBlock      = $('#apikey-block');
const apikeyField      = $('#apikey-field');
const chatgptBlock     = $('#chatgpt-block');
const chatgptLoginBtn  = $('#chatgpt-login-btn');
const chatgptStatus    = $('#chatgpt-status');
const chatgptModelsSel = $('#chatgpt-models-select');

function autocompleteByType() {
  const t = provFields.type.value;
  const d = DEFAULTS[t];
  if (d) {
    if (!provFields.prefix.value) provFields.prefix.value = d.prefix;
    if (!provFields.base  .value) provFields.base  .value = d.base_url;
    if (provFields.apiVer && d.api_version && !provFields.apiVer.value) {
      provFields.apiVer.value = d.api_version;
    }
  }
  const isChatGPT = t === 'chatgpt-codex';
  const isAntigravity = t === 'antigravity';
  const isAzure   = t === 'azure-openai';
  const isCustom  = t === 'custom';
  apikeyBlock.hidden = isChatGPT;
  if (apikeyField) apikeyField.hidden = isAntigravity;
  chatgptBlock.hidden = !isChatGPT;
  provFields.apiKey.required = !isChatGPT && !isCustom && !isAntigravity;
  provFields.base.required = !isChatGPT && !isAntigravity;
  provFields.base.disabled = isChatGPT || isAntigravity;
  if (isChatGPT || isAntigravity) provFields.base.value = '';
  const apiVerField = document.getElementById('api-version-field');
  if (apiVerField) apiVerField.hidden = !isAzure;
  const baseField = document.getElementById('base-url-field');
  if (baseField) baseField.hidden = isChatGPT || isAntigravity;
  const antProjField = document.getElementById('antigravity-project-field');
  if (antProjField) antProjField.hidden = !isAntigravity;
  const mainSearch = document.getElementById('antigravity-project-search');
  if (mainSearch) {
    mainSearch.value = '';
  }
  const mainSel = document.getElementById('antigravity-project-select');

  if (mainSel) {
    populateProjectSelect(mainSel);
  }
  if (isChatGPT) {
    chatgptStatus.textContent = '';
    chatgptStatus.className = 'status';
  } else {
    const cust = document.getElementById('chatgpt-models-custom');
    if (cust) cust.value = '';
  }
}
provFields.type.addEventListener('change', () => {
  for (const t in DEFAULTS) {
    if (provFields.prefix.value === DEFAULTS[t].prefix)   provFields.prefix.value = '';
    if (provFields.base  .value === DEFAULTS[t].base_url) provFields.base  .value = '';
    if (provFields.apiVer && DEFAULTS[t].api_version &&
        provFields.apiVer.value === DEFAULTS[t].api_version) provFields.apiVer.value = '';
  }
  autocompleteByType();
  resetProbe();
});
[provFields.apiKey, provFields.base, provFields.prefix].forEach(el =>
  el.addEventListener('input', resetProbe));
autocompleteByType();

let probedKinds = {};

function resetProbe() {
  probedKinds = {};
  modelsBlock.hidden = true;
  modelsSelect.innerHTML = '';
  saveBtn.disabled = true;
  probeStatus.textContent = '';
  probeStatus.className = 'status';
}

probeBtn.addEventListener('click', async () => {
  const payload = {
    type: provFields.type.value,
    base_url: provFields.base.value,
    api_key: provFields.apiKey.value,
    api_version: (provFields.apiVer && provFields.apiVer.value) || '',
  };
  const keyOptional = payload.type === 'custom' || payload.type === 'antigravity';
  const baseOptional = payload.type === 'antigravity';
  if ((!payload.base_url && !baseOptional) || (!payload.api_key && !keyOptional)) {
    probeStatus.textContent = baseOptional
      ? 'Fill prefix first'
      : (keyOptional ? 'Fill base URL first' : 'Fill base URL and API key first');
    probeStatus.className = 'status err';
    return;
  }
  probeBtn.disabled = true;
  probeStatus.textContent = 'Validating…';
  probeStatus.className = 'status pending';
  try {
    const body = await api('POST', '/admin/providers/probe', payload);
    const models = body.models || [];
    if (!models.length) {
      probeStatus.textContent = 'No models returned';
      probeStatus.className = 'status err';
      return;
    }
    probedKinds = body.model_kinds || {};
    modelsSelect.innerHTML = '';
    for (const m of models) {
      const o = document.createElement('option');
      o.value = m; o.textContent = modelLabel(m, probedKinds[m]);
      modelsSelect.appendChild(o);
    }
    modelsBlock.hidden = false;
    saveBtn.disabled = false;
    probeStatus.textContent = `${models.length} models found`;
    probeStatus.className = 'status ok';
  } catch (e) {
    probeStatus.textContent = 'Invalid: ' + e.message;
    probeStatus.className = 'status err';
  } finally {
    probeBtn.disabled = false;
  }
});

provForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (saveBtn.disabled) return;
  const selected = Array.from(modelsSelect.selectedOptions).map(o => o.value);
  const payload = {
    name:        provFields.name.value,
    type:        provFields.type.value,
    prefix:      provFields.prefix.value,
    base_url:    (provFields.type.value === 'chatgpt-codex' || provFields.type.value === 'antigravity') ? '' : provFields.base.value,
    api_key:     provFields.apiKey.value,
    api_version: (provFields.apiVer && provFields.apiVer.value) || '',
    project_id:  (provFields.type.value === 'antigravity') ? document.getElementById('antigravity-project-select').value : '',
    models:      selected,
    model_kinds: pickKinds(selected, probedKinds),
  };
  try {
    const saved = await api('POST', '/admin/providers', payload);
    provForm.reset();
    autocompleteByType();
    resetProbe();
    await loadAll();
    toast('Provider saved', 'success');
    if (saved?.warning) toast(saved.warning, 'warning');
  } catch (e) {
    toast(e.message, 'error');
  }
});

// ── ChatGPT (OAuth) login ──────────────────────────────────
chatgptLoginBtn.addEventListener('click', async () => {
  const name = (provFields.name.value || '').trim();
  if (!name) {
    chatgptStatus.textContent = 'Provider name required';
    chatgptStatus.className = 'status err';
    return;
  }
  const picked = Array.from(chatgptModelsSel.selectedOptions).map(o => o.value);
  const customRaw = (document.getElementById('chatgpt-models-custom')?.value || '');
  const custom = customRaw.split(/[\n,]/).map(s => s.trim()).filter(Boolean);
  const models = Array.from(new Set([...picked, ...custom]));
  if (!models.length) {
    chatgptStatus.textContent = 'Pick at least one model';
    chatgptStatus.className = 'status err';
    return;
  }

  chatgptLoginBtn.disabled = true;
  chatgptStatus.textContent = 'Saving provider…';
  chatgptStatus.className = 'status pending';

  try {
    await api('POST', '/admin/providers', {
      name,
      type: 'chatgpt-codex',
      prefix: provFields.prefix.value || 'chatgpt/',
      base_url: '',
      api_key_ref: `operatorlm:chatgpt-${name}`,
      models,
    });
  } catch (e) {
    chatgptStatus.textContent = 'Save failed: ' + e.message;
    chatgptStatus.className = 'status err';
    chatgptLoginBtn.disabled = false;
    return;
  }

  chatgptStatus.textContent = 'Opening browser…';
  try {
    await api('POST', '/admin/auth/chatgpt/start', { provider: name });
  } catch (e) {
    chatgptStatus.textContent = 'Login start failed: ' + e.message;
    chatgptStatus.className = 'status err';
    chatgptLoginBtn.disabled = false;
    return;
  }

  chatgptStatus.textContent = 'Waiting for browser login…';

  const deadline = Date.now() + 5 * 60 * 1000; // 5 min
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 1500));
    let st;
    try {
      st = await api('GET', '/admin/auth/chatgpt/status');
    } catch { continue; }
    if (st.status === 'success') {
      chatgptStatus.textContent = 'Logged in';
      chatgptStatus.className = 'status ok';
      const cust = document.getElementById('chatgpt-models-custom');
      if (cust) cust.value = '';
      provForm.reset();
      autocompleteByType();
      await loadAll();
      toast('ChatGPT login successful', 'success');
      chatgptLoginBtn.disabled = false;
      return;
    }
    if (st.status === 'error') {
      chatgptStatus.textContent = 'Login failed: ' + (st.error || 'unknown');
      chatgptStatus.className = 'status err';
      chatgptLoginBtn.disabled = false;
      return;
    }
  }
  chatgptStatus.textContent = 'Timed out waiting for login';
  chatgptStatus.className = 'status err';
  chatgptLoginBtn.disabled = false;
});

// ── Edit provider dialog ───────────────────────────────────
const editDialog      = $('#provider-edit-dialog');
const editForm        = $('#provider-edit-form');
const editName        = $('#edit-name');
const editType        = $('#edit-type');
const editPrefix      = $('#edit-prefix');
const editBase        = $('#edit-base');
const editBaseFld     = $('#edit-base-field');
const editModelsSel   = $('#edit-models-select');
const editModelsCust  = $('#edit-models-custom');
const editFetchBlock  = $('#edit-fetch-block');
const editProbeBtn    = $('#edit-probe-btn');
const editProbeStatus = $('#edit-probe-status');
const editDisabled    = $('#edit-disabled');
const editCancel      = $('#edit-cancel');

let editOriginalDisabled = false;
let editKinds = {};

function renderModelOptions(selectEl, models, preselected, kinds = {}) {
  const sel = new Set(preselected || []);
  const seen = new Set();
  selectEl.innerHTML = '';
  for (const m of models) {
    if (seen.has(m)) continue;
    seen.add(m);
    const o = document.createElement('option');
    o.value = m;
    o.textContent = modelLabel(m, kinds[m]);
    if (sel.has(m)) o.selected = true;
    selectEl.appendChild(o);
  }
  // Preserve any preselected entries that weren't in the upstream list
  for (const m of sel) {
    if (seen.has(m)) continue;
    const o = document.createElement('option');
    o.value = m;
    o.textContent = modelLabel(m, kinds[m]);
    o.selected = true;
    selectEl.appendChild(o);
  }
}

function openEditDialog(p) {
  editName.value     = p.name;
  editType.value     = p.type;
  editPrefix.value   = p.prefix || '';
  editBase.value     = p.base_url || '';
  const current = p.models || [];
  editKinds = { ...(p.model_kinds || {}) };
  renderModelOptions(editModelsSel, current, current, editKinds);
  editModelsCust.value = '';
  editProbeStatus.textContent = '';
  editProbeStatus.className = 'status';
  editDisabled.checked = !!p.disabled;
  editOriginalDisabled = !!p.disabled;
  editBaseFld.hidden = (p.type === 'chatgpt-codex' || p.type === 'antigravity');
  editFetchBlock.hidden = (p.type === 'chatgpt-codex');
  const editProjFld = document.getElementById('edit-antigravity-project-field');
  const editProjSel = document.getElementById('edit-project-id');
  const editProjSearch = document.getElementById('edit-project-search');
  if (editProjSearch) {
    editProjSearch.value = '';
  }
  if (editProjSel) {
    populateProjectSelect(editProjSel);
    editProjSel.value = p.project_id || '';
  }
  if (editProjFld) {
    editProjFld.hidden = (p.type !== 'antigravity');
  }
  if (typeof editDialog.showModal === 'function') {
    editDialog.showModal();
  } else {
    editDialog.setAttribute('open', '');
  }
}

editCancel.addEventListener('click', () => editDialog.close());

editProbeBtn.addEventListener('click', async () => {
  const name = editName.value;
  if (!name) return;
  const currentlySelected = Array.from(editModelsSel.selectedOptions).map(o => o.value);
  editProbeBtn.disabled = true;
  editProbeStatus.textContent = 'Validating…';
  editProbeStatus.className = 'status pending';
  try {
    const payload = { provider: name };
    const body = await api('POST', '/admin/providers/probe', payload);
    const models = body.models || [];
    if (!models.length) {
      editProbeStatus.textContent = 'No models returned';
      editProbeStatus.className = 'status err';
      return;
    }
    Object.assign(editKinds, body.model_kinds || {});
    renderModelOptions(editModelsSel, models, currentlySelected, editKinds);
    editProbeStatus.textContent = `${models.length} models found`;
    editProbeStatus.className = 'status ok';
  } catch (e) {
    editProbeStatus.textContent = 'Failed: ' + e.message;
    editProbeStatus.className = 'status err';
  } finally {
    editProbeBtn.disabled = false;
  }
});

editForm.addEventListener('submit', async e => {
  e.preventDefault();
  const name = editName.value;
  const type = editType.value;
  const picked = Array.from(editModelsSel.selectedOptions).map(o => o.value);
  const custom = editModelsCust.value.split(/[\n,]/).map(s => s.trim()).filter(Boolean);
  const models = Array.from(new Set([...picked, ...custom]));

  const payload = {
    name,
    type,
    prefix:   editPrefix.value,
    base_url: (type === 'chatgpt-codex' || type === 'antigravity') ? '' : editBase.value,
    project_id: (type === 'antigravity') ? document.getElementById('edit-project-id').value : '',
    models,
    model_kinds: pickKinds(models, editKinds),
  };

  try {
    const saved = await api('POST', '/admin/providers', payload);
    if (editDisabled.checked !== editOriginalDisabled) {
      await api('PATCH', '/admin/providers/' + encodeURIComponent(name), {
        disabled: editDisabled.checked,
      });
    }
    editDialog.close();
    await loadAll();
    toast('Provider updated', 'success');
    if (saved?.warning) toast(saved.warning, 'warning');
  } catch (err) {
    toast(err.message, 'error');
  }
});

// ─────────────────────────────────────────────────────────────
//  Keys tab
// ─────────────────────────────────────────────────────────────

const keyForm        = $('#key-form');
const keyProviderSel = $('#key-provider');

keyForm.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(keyForm);
  try {
    await api('POST', `/admin/providers/${encodeURIComponent(fd.get('provider'))}/keys`, {
      name: fd.get('name'),
      api_key: fd.get('api_key'),
    });
    keyForm.reset();
    await loadAll();
    toast('Key added', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

// ─────────────────────────────────────────────────────────────
//  Aliases tab
// ─────────────────────────────────────────────────────────────

const aliasForm    = $('#alias-form');
const targetsTbody = $('#targets-table tbody');
const addTargetBtn = $('#add-target-btn');
const aliasKindSel = $('[name=kind]', aliasForm);

function addTargetRow(t = {}) {
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td class="idx"></td>
    <td><select class="t-provider"></select></td>
    <td><select class="t-key"></select></td>
    <td><select class="t-model"></select></td>
    <td><input class="t-order" type="number" min="0" value="${t.order ?? 1}" style="width:5rem" /></td>
    <td><input class="t-rpm"   type="number" min="0" value="${t.rpm   ?? 0}" style="width:5rem" /></td>
    <td><input class="t-maxout" type="number" min="0" value="${t.max_output_tokens ?? 0}" style="width:6rem" title="Clamp max_tokens / max_completion_tokens to this value. 0 = no clamp." /></td>
    <td><button type="button" class="danger t-del">✕</button></td>`;
  targetsTbody.appendChild(tr);

  const provSel  = $('.t-provider', tr);
  const keySel   = $('.t-key',      tr);
  const modelSel = $('.t-model',    tr);

  function refreshProviders() {
    const kind = aliasKindSel.value;
    const wanted = provSel.value || t.provider;
    const serves = p => kind === 'chat'
      ? !p.models.length || p.models.some(m => kindOf(p, m) === kind)
      : p.models.some(m => kindOf(p, m) === kind);
    provSel.innerHTML = '';
    for (const p of providers.filter(p => serves(p) && (!p.disabled || p.name === t.provider))) {
      const o = document.createElement('option');
      o.value = p.name; o.textContent = p.name;
      if (p.name === wanted) o.selected = true;
      provSel.appendChild(o);
    }
    refresh();
  }

  function refresh() {
    const p = providers.find(x => x.name === provSel.value);
    keySel.innerHTML = '';
    const def = document.createElement('option');
    def.value = ''; def.textContent = 'default';
    keySel.appendChild(def);
    for (const k of (p?.keys || [])) {
      const o = document.createElement('option');
      o.value = k.name; o.textContent = k.name;
      keySel.appendChild(o);
    }
    if (t.key) keySel.value = t.key;

    modelSel.innerHTML = '';
    const kind = aliasKindSel.value;
    // Providers without a model list accept any model: keep the saved one
    const known = !p?.models.length && p?.name === t.provider && t.upstream_model ? [t.upstream_model] : (p?.models || []);
    const models = known.filter(m => kindOf(p, m) === kind);
    if (!models.length) {
      const o = document.createElement('option');
      o.value = ''; o.textContent = `(no ${kind} models: fetch and select them on the provider)`;
      modelSel.appendChild(o);
    } else {
      for (const m of models) {
        const o = document.createElement('option');
        o.value = m; o.textContent = m;
        modelSel.appendChild(o);
      }
    }
    if (models.includes(t.upstream_model)) modelSel.value = t.upstream_model;
  }
  tr.refreshProviders = refreshProviders;
  refreshProviders();
  provSel.addEventListener('change', refresh);

  $('.t-del', tr).addEventListener('click', () => { tr.remove(); renumber(); });
  renumber();
}

function renumber() {
  $$('#targets-table tbody tr').forEach((tr, i) => $('.idx', tr).textContent = i + 1);
}

addTargetBtn.addEventListener('click', () => addTargetRow());
aliasKindSel.addEventListener('change', () => $$('#targets-table tbody tr').forEach(tr => tr.refreshProviders()));

aliasForm.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(aliasForm);
  const targets = $$('#targets-table tbody tr').map(tr => ({
    provider:          $('.t-provider', tr).value,
    key:               $('.t-key',      tr).value,
    upstream_model:    $('.t-model',    tr).value,
    order:             Number($('.t-order',  tr).value) || 0,
    rpm:               Number($('.t-rpm',    tr).value) || 0,
    max_output_tokens: Number($('.t-maxout', tr).value) || 0,
  })).filter(t => t.upstream_model);
  if (!targets.length) {
    toast('Add at least one target with a model selected.', 'warning');
    return;
  }
  try {
    await api('POST', '/admin/aliases', {
      name: fd.get('name'),
      strategy: fd.get('strategy') || 'order',
      kind: fd.get('kind') || 'chat',
      targets,
    });
    aliasForm.reset();
    targetsTbody.innerHTML = '';
    await loadAll();
    toast('Alias saved', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

function editAlias(name) {
  const a = aliases.find(x => x.name === name);
  if (!a) return;
  $('[name=name]',     aliasForm).value = a.name;
  $('[name=strategy]', aliasForm).value = a.strategy || 'order';
  aliasKindSel.value = a.kind || 'chat';
  targetsTbody.innerHTML = '';
  for (const t of (a.targets || [])) addTargetRow(t);
  activate('aliases');
  aliasForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ─────────────────────────────────────────────────────────────
//  Try it tab (playground)
// ─────────────────────────────────────────────────────────────

const tryStream    = $('#tryit-stream');
const tryPromptIn  = $('#tryit-prompt');
const slugsHost    = $('#tryit-slugs');
const aliasesHost  = $('#tryit-aliases');
const slugsCount   = $('#tryit-slugs-count');
const aliasesCount = $('#tryit-aliases-count');
const slugsEmpty   = $('#tryit-slugs-empty');
const aliasesEmpty = $('#tryit-aliases-empty');

const resultMeta = $('#result-meta');
const resultBody = $('#result-body');
const resultTabs = $('.result-tabs');
$('#tryit-clear').addEventListener('click', clearResult);

// Last-result store, shown via the tabs (Content / Raw / Request)
let lastResult = null;

function clearResult() {
  lastResult = null;
  resultMeta.innerHTML = '<span class="muted small">No request yet. Click <strong>Run</strong> on any example.</span>';
  resultBody.textContent = '';
  resultTabs.hidden = true;
}

resultTabs.addEventListener('click', e => {
  const btn = e.target.closest('.result-tab');
  if (!btn) return;
  $$('.result-tab').forEach(b => b.classList.toggle('active', b === btn));
  renderResultBody(btn.dataset.rt);
});

function renderResultBody(view) {
  if (!lastResult) { resultBody.textContent = ''; return; }
  const { content, raw, curl, answers } = lastResult;
  if (view === 'content' && answers) resultBody.replaceChildren(answers);
  else if (view === 'content') resultBody.textContent = content || '(no text content)';
  else if (view === 'raw') resultBody.textContent = raw || '(empty)';
  else if (view === 'curl') resultBody.textContent = curl || '';
}

function buildPayload(model, stream) {
  return {
    model,
    messages: [{ role: 'user', content: tryPromptIn.value || 'hi' }],
    stream: !!stream,
  };
}

function buildCurl(model, stream) {
  const payload = buildPayload(model, stream);
  // Pretty-print the body for readability in the curl preview.
  const body = JSON.stringify(payload);
  const escaped = body.replace(/'/g, "'\\''");
  const url = `${location.protocol}//${location.host}/v1/chat/completions`;
  return `curl ${url} \\
  -H "Content-Type: application/json" \\
  -d '${escaped}'`;
}

async function copyCurl(model, stream, btn) {
  const cmd = buildCurl(model, stream);
  try {
    await navigator.clipboard.writeText(cmd);
    const original = btn.textContent;
    btn.textContent = 'Copied';
    setTimeout(() => { btn.textContent = original; }, 1400);
  } catch (e) {
    toast('Clipboard failed: ' + e.message, 'error');
  }
}

// ─────────────────────────────────────────────────────────────
//  Help → Example requests (cURL / Python / TypeScript tabs)
// ─────────────────────────────────────────────────────────────
function buildHelpSnippets(baseURL) {
  const v1 = `${baseURL}/v1`;
  const curl = (model, stream) => {
    const body = JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'hi' }],
      ...(stream ? { stream: true } : {}),
    });
    return `curl ${v1}/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '${body}'`;
  };
  const py = (model, stream) => stream
    ? `from openai import OpenAI

client = OpenAI(base_url="${v1}", api_key="not-needed")

stream = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "hi"}],
    stream=True,
)
for chunk in stream:
    delta = chunk.choices[0].delta.content or ""
    print(delta, end="", flush=True)`
    : `from openai import OpenAI

client = OpenAI(base_url="${v1}", api_key="not-needed")

resp = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "hi"}],
)
print(resp.choices[0].message.content)`;
  const ts = (model, stream) => stream
    ? `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${v1}",
  apiKey: "not-needed",
});

const stream = await client.chat.completions.create({
  model: "${model}",
  messages: [{ role: "user", content: "hi" }],
  stream: true,
});
for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? "");
}`
    : `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${v1}",
  apiKey: "not-needed",
});

const resp = await client.chat.completions.create({
  model: "${model}",
  messages: [{ role: "user", content: "hi" }],
});
console.log(resp.choices[0].message.content);`;

  return {
    slug:   { curl: curl('openai/gpt-4o-mini', false), python: py('openai/gpt-4o-mini', false), ts: ts('openai/gpt-4o-mini', false) },
    alias:  { curl: curl('model-hub', false),          python: py('model-hub', false),          ts: ts('model-hub', false) },
    stream: { curl: curl('model-hub', true),           python: py('model-hub', true),           ts: ts('model-hub', true) },
  };
}

function renderHelpExamples(baseURL) {
  const snippets = buildHelpSnippets(baseURL);
  $$('.example-block').forEach(block => {
    const key = block.dataset.example;
    const set = snippets[key];
    if (!set) return;
    const body = $('.snippet-body', block);
    const tabs = $$('.snippet-tab', block);
    const copyBtn = $('.snippet-copy', block);

    const langOf = t => t.dataset.lang === 'ts' ? 'ts' : t.dataset.lang === 'python' ? 'python' : 'curl';
    const show = lang => {
      body.textContent = set[lang];
      tabs.forEach(t => t.classList.toggle('active', langOf(t) === lang));
    };
    show('curl');

    tabs.forEach(t => {
      t.onclick = () => show(langOf(t));
    });

    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(body.textContent);
        const original = copyBtn.textContent;
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = original; }, 1400);
      } catch (e) {
        toast('Clipboard failed: ' + e.message, 'error');
      }
    };
  });
}

function setRunningMeta(model, stream) {
  resultTabs.hidden = false;
  resultMeta.innerHTML = `
    <span class="pill run">running…</span>
    <code class="small">${model}</code>
    ${stream ? '<span class="muted small">stream</span>' : ''}
  `;
  resultBody.textContent = '';
}

function setDoneMeta(model, stream, status, ms) {
  const ok = status >= 200 && status < 300;
  resultMeta.innerHTML = `
    <span class="pill ${ok ? 'ok' : 'err'}">${status}</span>
    <code class="small">${model}</code>
    ${stream ? '<span class="muted small">stream</span>' : ''}
    <span class="muted small">${ms} ms</span>
  `;
}

// Extract plain text content from the response (handles non-stream and SSE).
function extractContent(rawText, stream) {
  if (!stream) {
    try {
      const obj = JSON.parse(rawText);
      const c = obj?.choices?.[0]?.message?.content;
      if (typeof c === 'string') return c;
      // Errors come as { error: {...} } or string body
      if (obj?.error) return JSON.stringify(obj.error, null, 2);
      return JSON.stringify(obj, null, 2);
    } catch (_) { return rawText; }
  }
  // Stream: parse SSE lines
  let out = '';
  for (const line of rawText.split('\n')) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const obj = JSON.parse(payload);
      const delta = obj?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string') out += delta;
    } catch (_) { /* ignore */ }
  }
  return out || rawText;
}

async function runExample(model, stream) {
  const curl = buildCurl(model, stream);
  setRunningMeta(model, stream);
  // Switch to Content view by default for new runs
  $$('.result-tab').forEach(b => b.classList.toggle('active', b.dataset.rt === 'content'));

  const t0 = performance.now();
  let raw = '';
  try {
    const res = await fetch('/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(model, stream)),
    });

    if (stream && res.body && res.headers.get('content-type')?.includes('event-stream')) {
      // Stream chunks into the body as they arrive.
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let liveText = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        raw += chunk;
        // Live update: parse what we have and re-render Content view
        liveText = extractContent(raw, true);
        const view = $$('.result-tab').find(b => b.classList.contains('active'))?.dataset.rt || 'content';
        if (view === 'content') resultBody.textContent = liveText;
        else if (view === 'raw') resultBody.textContent = raw;
      }
    } else {
      raw = await res.text();
    }

    const ms = Math.round(performance.now() - t0);
    setDoneMeta(model, stream, res.status, ms);
    const content = extractContent(raw, stream);
    lastResult = { content, raw, curl };
    const view = $$('.result-tab').find(b => b.classList.contains('active'))?.dataset.rt || 'content';
    renderResultBody(view);
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    resultMeta.innerHTML = `
      <span class="pill err">network</span>
      <code class="small">${model}</code>
      <span class="muted small">${ms} ms</span>
    `;
    lastResult = { content: e.message, raw: e.message, curl };
    renderResultBody('content');
  }
}

function exampleCard(model, badgeText, badgeClass) {
  const card = document.createElement('div');
  card.className = 'example';
  const stream = tryStream.checked;
  card.innerHTML = `
    <div class="example-head">
      <div class="example-name">${model}</div>
      <div class="example-meta">
        <span class="tag ${badgeClass || ''}">${badgeText}</span>
      </div>
    </div>
    <pre class="curl-pre"></pre>
    <div class="example-actions">
      <button type="button" class="btn-secondary copy-btn">Copy</button>
      <button type="button" class="btn-primary run-btn">Run</button>
    </div>`;
  const updateCurl = () => $('.curl-pre', card).textContent = buildCurl(model, tryStream.checked);
  updateCurl();
  tryPromptIn.addEventListener('input', updateCurl);
  tryStream.addEventListener('change', updateCurl);

  $('.copy-btn', card).addEventListener('click', e => copyCurl(model, tryStream.checked, e.currentTarget));
  $('.run-btn',  card).addEventListener('click', () => runExample(model, tryStream.checked));
  return card;
}

// ── Local audio examples (tts-1 / whisper-1 / realtime) ─────
let lastTtsBlob = null; // last TTS output, reusable as whisper input

// PcmStreamPlayer schedules raw 16-bit LE mono PCM chunks for gapless playback
// as they arrive over the network. Each chunk becomes an AudioBuffer that
// starts exactly where the previous one ends, so streamed audio plays while
// the rest is still being synthesized. Construct it synchronously in the
// click handler (autoplay policy: the AudioContext needs a user gesture).
class PcmStreamPlayer {
  constructor(sampleRate = 22050) {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx.resume?.();
    this.sampleRate = sampleRate;
    this.nextTime = 0;
    this.carry = null; // odd trailing byte awaiting its int16 partner
  }
  setSampleRate(sr) { if (sr > 0) this.sampleRate = sr; }
  push(bytes) {
    let data = bytes;
    if (this.carry) {
      const merged = new Uint8Array(this.carry.length + bytes.length);
      merged.set(this.carry); merged.set(bytes, this.carry.length);
      data = merged; this.carry = null;
    }
    const usable = data.length - (data.length % 2);
    if (data.length % 2) this.carry = data.slice(usable);
    if (!usable) return;
    const aligned = data.slice(0, usable); // fresh buffer → even byteOffset
    const int16 = new Int16Array(aligned.buffer, 0, usable / 2);
    const f32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) f32[i] = int16[i] / 32768;
    const buf = this.ctx.createBuffer(1, f32.length, this.sampleRate);
    buf.copyToChannel(f32, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.ctx.destination);
    const now = this.ctx.currentTime;
    if (this.nextTime < now + 0.05) this.nextTime = now + 0.05;
    src.start(this.nextTime);
    this.nextTime += buf.duration;
  }
  // close() releases the AudioContext once everything scheduled has played.
  close() {
    const ctx = this.ctx;
    const waitMs = Math.max(0, (this.nextTime - ctx.currentTime) * 1000) + 250;
    setTimeout(() => ctx.close().catch(() => {}), waitMs);
  }
}

function concatChunks(chunks) {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

// pcmToWavBlob wraps raw PCM in a WAV header so the inline <audio> replay and
// the whisper-1 reuse path keep working after a streamed (headerless) run.
function pcmToWavBlob(pcm, sampleRate) {
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); writeStr(8, 'WAVE');
  writeStr(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  writeStr(36, 'data'); v.setUint32(40, pcm.length, true);
  return new Blob([header, pcm], { type: 'audio/wav' });
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const original = btn.textContent;
    btn.textContent = 'Copied';
    setTimeout(() => { btn.textContent = original; }, 1400);
  } catch (e) {
    toast('Clipboard failed: ' + e.message, 'error');
  }
}

function ttsExampleCard() {
  const card = document.createElement('div');
  card.className = 'example';
  const lmc = localModelsConfig || {};
  const defVoice = (lmc.piper_model || '').replace(/\.onnx$/i, '');
  const voices = lmc.piper_voices || [];
  const voiceOptions =
    `<option value="">default${defVoice ? ` (${defVoice})` : ''}</option>` +
    voices.filter(v => v !== defVoice)
          .map(v => `<option value="${v}">${v}</option>`).join('');
  card.innerHTML = `
    <div class="example-head">
      <div class="example-name">tts-1</div>
      <div class="example-meta"><span class="tag">speech · Piper</span></div>
    </div>
    <pre class="curl-pre"></pre>
    <select class="tts-voice" style="width:100%; margin:.4rem 0;" title="Voice (installed Piper voices; download more in Local models)">${voiceOptions}</select>
    <label class="small" style="display:flex; align-items:center; gap:.35rem; margin:.2rem 0;" title="response_format=pcm: playback starts on the first synthesized chunk instead of waiting for the whole WAV">
      <input type="checkbox" class="tts-stream" /> Stream (play while synthesizing)
    </label>
    <audio class="tts-audio" controls style="width:100%; margin:.4rem 0; display:none;"></audio>
    <div class="example-actions">
      <button type="button" class="btn-secondary copy-btn">Copy</button>
      <button type="button" class="btn-primary run-btn">Run</button>
    </div>`;
  const buildTtsPayload = () => {
    const p = { model: 'tts-1', input: tryPromptIn.value || 'Hola, esto es una prueba.' };
    p.voice = $('.tts-voice', card).value || 'default';
    if ($('.tts-stream', card).checked) p.response_format = 'pcm';
    return p;
  };
  const buildTtsCurl = () => {
    const payload = buildTtsPayload();
    const body = JSON.stringify(payload);
    const streaming = payload.response_format === 'pcm';
    return `curl${streaming ? ' -N' : ''} ${location.protocol}//${location.host}/v1/audio/speech \\
  -H "Content-Type: application/json" \\
  -d '${body.replace(/'/g, "'\\''")}' \\
  -o speech.${streaming ? 'pcm' : 'wav'}`;
  };
  const updateCurl = () => $('.curl-pre', card).textContent = buildTtsCurl();
  updateCurl();
  tryPromptIn.addEventListener('input', updateCurl);
  $('.tts-voice', card).addEventListener('change', updateCurl);
  $('.tts-stream', card).addEventListener('change', updateCurl);
  $('.copy-btn', card).addEventListener('click', e => copyText(buildTtsCurl(), e.currentTarget));
  $('.run-btn',  card).addEventListener('click', () => {
    const payload = buildTtsPayload();
    if (payload.response_format === 'pcm') runTTSStream(card, buildTtsCurl(), payload);
    else runTTS(card, buildTtsCurl(), payload);
  });
  return card;
}

// runTTSStream plays the response while it downloads (PCM + PcmStreamPlayer)
// and reports first-audio latency vs total, which is the whole point of the
// streaming mode. The full PCM is still collected to rebuild a WAV for the
// inline replay player and the whisper-1 reuse path.
async function runTTSStream(card, curl, payload) {
  const model = 'tts-1';
  setRunningMeta(model, true);
  $$('.result-tab').forEach(b => b.classList.toggle('active', b.dataset.rt === 'content'));
  const player = new PcmStreamPlayer(); // sync: needs the click's user gesture
  const t0 = performance.now();
  try {
    const res = await fetch('/v1/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      player.close();
      const err = await res.text();
      setDoneMeta(model, true, res.status, Math.round(performance.now() - t0));
      lastResult = { content: err, raw: err, curl };
      renderResultBody('content');
      return;
    }
    const sr = parseInt(res.headers.get('X-Sample-Rate') || '22050', 10);
    player.setSampleRate(sr);
    let firstMs = 0;
    const chunks = [];
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!firstMs) firstMs = Math.round(performance.now() - t0);
      chunks.push(value);
      player.push(value);
    }
    const totalMs = Math.round(performance.now() - t0);
    player.close();
    setDoneMeta(model, true, res.status, totalMs);
    const pcm = concatChunks(chunks);
    lastTtsBlob = pcmToWavBlob(pcm, sr);
    const audio = $('.tts-audio', card);
    if (audio.src) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(lastTtsBlob);
    audio.style.display = 'block';
    const content = `Streamed ${(pcm.length / 1024).toFixed(0)} KiB PCM @ ${sr} Hz.\n` +
      `First audio: ${firstMs} ms · download complete: ${totalMs} ms.\n` +
      `Playback started while synthesis was still running; the inline player has the full take. ` +
      `whisper-1 will reuse it as input when no file is chosen.`;
    lastResult = { content, raw: `(binary audio, ${pcm.length} bytes PCM)`, curl };
    renderResultBody('content');
  } catch (e) {
    player.close();
    const ms = Math.round(performance.now() - t0);
    resultMeta.innerHTML = `
      <span class="pill err">network</span>
      <code class="small">${model}</code>
      <span class="muted small">${ms} ms</span>
    `;
    lastResult = { content: e.message, raw: e.message, curl };
    renderResultBody('content');
  }
}

async function runTTS(card, curl, payload) {
  const model = 'tts-1';
  setRunningMeta(model, false);
  $$('.result-tab').forEach(b => b.classList.toggle('active', b.dataset.rt === 'content'));
  const t0 = performance.now();
  try {
    const res = await fetch('/v1/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const ms = Math.round(performance.now() - t0);
    setDoneMeta(model, false, res.status, ms);
    if (!res.ok) {
      const err = await res.text();
      lastResult = { content: err, raw: err, curl };
      renderResultBody('content');
      return;
    }
    const blob = await res.blob();
    lastTtsBlob = blob;
    const audio = $('.tts-audio', card);
    if (audio.src) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(blob);
    audio.style.display = 'block';
    const content = `Audio generated (${(blob.size / 1024).toFixed(0)} KiB WAV). ` +
      `Press play on the tts-1 card. whisper-1 will reuse it as input when no file is chosen.`;
    lastResult = { content, raw: `(binary audio, ${blob.size} bytes)`, curl };
    renderResultBody('content');
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    resultMeta.innerHTML = `
      <span class="pill err">network</span>
      <code class="small">${model}</code>
      <span class="muted small">${ms} ms</span>
    `;
    lastResult = { content: e.message, raw: e.message, curl };
    renderResultBody('content');
  }
}

// realtimeExampleCard exercises /v1/audio/speech/realtime: one SSE stream
// with the model's text deltas and the spoken audio, sentence by sentence.
function realtimeExampleCard() {
  const card = document.createElement('div');
  card.className = 'example';
  const lmc = localModelsConfig || {};

  // Any routed chat model works for the text leg; list local models first
  // (they pair naturally with the local TTS), then aliases, then slugs.
  const modelOpts = [];
  if (lmc.enabled) {
    const prefix = lmc.prefix || 'local/';
    for (const m of (lmc.models || [])) modelOpts.push(prefix + m.id);
  }
  for (const a of aliases) if (a.kind !== 'decision') modelOpts.push(a.name);
  for (const p of providers) if (!p.disabled) for (const m of p.models.filter(m => kindOf(p, m) === 'chat')) modelOpts.push((p.prefix || '') + m);

  const defVoice = (lmc.piper_model || '').replace(/\.onnx$/i, '');
  const voices = lmc.piper_voices || [];
  const voiceOptions =
    `<option value="">default${defVoice ? ` (${defVoice})` : ''}</option>` +
    voices.filter(v => v !== defVoice)
          .map(v => `<option value="${v}">${v}</option>`).join('');

  card.innerHTML = `
    <div class="example-head">
      <div class="example-name">realtime</div>
      <div class="example-meta"><span class="tag">chat → speech · SSE</span></div>
    </div>
    <pre class="curl-pre"></pre>
    <select class="rt-model" style="width:100%; margin:.4rem 0;" title="Chat model for the text leg (any routed model)">
      ${modelOpts.map(m => `<option value="${m}">${m}</option>`).join('')}
    </select>
    <select class="rt-voice" style="width:100%; margin:.4rem 0;" title="Piper voice for the audio leg">${voiceOptions}</select>
    <div class="example-actions">
      <button type="button" class="btn-secondary copy-btn">Copy</button>
      <button type="button" class="btn-primary run-btn"${modelOpts.length ? '' : ' disabled title="No chat models available"'}>Run</button>
    </div>`;
  const buildPayload = () => ({
    model: $('.rt-model', card).value,
    voice: $('.rt-voice', card).value || 'default',
    input: tryPromptIn.value || 'Contame en dos oraciones qué es un proxy.',
  });
  const buildCurl = () => {
    const body = JSON.stringify(buildPayload());
    return `curl -N ${location.protocol}//${location.host}/v1/audio/speech/realtime \\
  -H "Content-Type: application/json" \\
  -d '${body.replace(/'/g, "'\\''")}'`;
  };
  const updateCurl = () => $('.curl-pre', card).textContent = buildCurl();
  updateCurl();
  tryPromptIn.addEventListener('input', updateCurl);
  $('.rt-model', card).addEventListener('change', updateCurl);
  $('.rt-voice', card).addEventListener('change', updateCurl);
  $('.copy-btn', card).addEventListener('click', e => copyText(buildCurl(), e.currentTarget));
  $('.run-btn',  card).addEventListener('click', () => runRealtime(buildCurl(), buildPayload()));
  return card;
}

async function runRealtime(curl, payload) {
  setRunningMeta(payload.model, true);
  $$('.result-tab').forEach(b => b.classList.toggle('active', b.dataset.rt === 'content'));
  const player = new PcmStreamPlayer(); // sync: needs the click's user gesture
  const t0 = performance.now();
  let text = '', errors = '', firstTextMs = 0, firstAudioMs = 0, audioBytes = 0;
  const rawEvents = [];
  const liveRender = (footer = '') => {
    lastResult = { content: text + (errors ? `\n\n${errors}` : '') + (footer ? `\n\n${footer}` : ''), raw: rawEvents.join('\n'), curl };
    renderResultBody('content');
  };
  try {
    const res = await fetch('/v1/audio/speech/realtime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok || !res.headers.get('Content-Type')?.includes('text/event-stream')) {
      player.close();
      const err = await res.text();
      setDoneMeta(payload.model, true, res.status, Math.round(performance.now() - t0));
      lastResult = { content: err, raw: err, curl };
      renderResultBody('content');
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        for (const line of frame.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          let ev;
          try { ev = JSON.parse(line.slice(6)); } catch (_) { continue; }
          if (ev.type !== 'speech.audio.delta') rawEvents.push(line.slice(6));
          switch (ev.type) {
            case 'speech.audio.start':
              player.setSampleRate(ev.sample_rate || 22050);
              break;
            case 'response.text.delta':
              if (!firstTextMs) firstTextMs = Math.round(performance.now() - t0);
              text += ev.delta;
              liveRender();
              break;
            case 'speech.audio.delta': {
              if (!firstAudioMs) firstAudioMs = Math.round(performance.now() - t0);
              const bytes = b64ToBytes(ev.audio);
              audioBytes += bytes.length;
              player.push(bytes);
              break;
            }
            case 'error':
              errors += `${errors ? '\n' : ''}[error] ${ev.message}`;
              liveRender();
              break;
          }
        }
      }
    }
    const totalMs = Math.round(performance.now() - t0);
    player.close();
    setDoneMeta(payload.model, true, 200, totalMs);
    liveRender(`⏱ first text ${firstTextMs} ms · first audio ${firstAudioMs} ms · done ${totalMs} ms · ${(audioBytes / 1024).toFixed(0)} KiB audio`);
  } catch (e) {
    player.close();
    const ms = Math.round(performance.now() - t0);
    resultMeta.innerHTML = `
      <span class="pill err">network</span>
      <code class="small">${payload.model}</code>
      <span class="muted small">${ms} ms</span>
    `;
    lastResult = { content: (text ? text + '\n\n' : '') + e.message, raw: e.message, curl };
    renderResultBody('content');
  }
}

function sttExampleCard() {
  const card = document.createElement('div');
  card.className = 'example';
  card.innerHTML = `
    <div class="example-head">
      <div class="example-name">whisper-1</div>
      <div class="example-meta"><span class="tag">transcription · whisper.cpp</span></div>
    </div>
    <pre class="curl-pre"></pre>
    <input type="file" class="stt-file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" style="margin:.4rem 0; width:100%;" />
    <div class="example-actions">
      <button type="button" class="btn-secondary copy-btn">Copy</button>
      <button type="button" class="btn-primary run-btn">Run</button>
    </div>`;
  const sttCurl = `curl ${location.protocol}//${location.host}/v1/audio/transcriptions \\
  -F model=whisper-1 \\
  -F file=@audio.wav`;
  $('.curl-pre', card).textContent = sttCurl;
  $('.copy-btn', card).addEventListener('click', e => copyText(sttCurl, e.currentTarget));
  $('.run-btn',  card).addEventListener('click', () => runSTT(card, sttCurl));
  return card;
}

async function runSTT(card, curl) {
  const model = 'whisper-1';
  const picked = $('.stt-file', card).files[0];
  const file = picked || (lastTtsBlob ? new File([lastTtsBlob], 'tts-output.wav', { type: 'audio/wav' }) : null);
  if (!file) {
    toast('Choose an audio file, or run tts-1 first to reuse its output', 'error');
    return;
  }
  setRunningMeta(model, false);
  $$('.result-tab').forEach(b => b.classList.toggle('active', b.dataset.rt === 'content'));
  const t0 = performance.now();
  try {
    const fd = new FormData();
    fd.append('model', model);
    fd.append('file', file, file.name || 'audio.wav');
    const res = await fetch('/v1/audio/transcriptions', { method: 'POST', body: fd });
    const raw = await res.text();
    const ms = Math.round(performance.now() - t0);
    setDoneMeta(model, false, res.status, ms);
    let content = raw;
    try {
      const obj = JSON.parse(raw);
      if (typeof obj?.text === 'string') content = `“${obj.text.trim()}”\n\n(source: ${picked ? file.name : 'last tts-1 output'})`;
      else if (obj?.error) content = JSON.stringify(obj.error, null, 2);
    } catch (_) { /* keep raw */ }
    lastResult = { content, raw, curl };
    renderResultBody('content');
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    resultMeta.innerHTML = `
      <span class="pill err">network</span>
      <code class="small">${model}</code>
      <span class="muted small">${ms} ms</span>
    `;
    lastResult = { content: e.message, raw: e.message, curl };
    renderResultBody('content');
  }
}

function embeddingsExampleCard(model) {
  const card = document.createElement('div');
  card.className = 'example';
  card.innerHTML = `
    <div class="example-head">
      <div class="example-name">${escHtml(model)}</div>
      <div class="example-meta"><span class="tag">embeddings · llama.cpp</span></div>
    </div>
    <pre class="curl-pre"></pre>
    <div class="example-actions">
      <button type="button" class="btn-secondary copy-btn">Copy</button>
      <button type="button" class="btn-primary run-btn">Run</button>
    </div>`;
  const body = () => ({ model, input: tryPromptIn.value || 'Say hi in one short sentence.' });
  const curl = () => `curl ${location.protocol}//${location.host}/v1/embeddings \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(body())}'`;
  const update = () => { $('.curl-pre', card).textContent = curl(); };
  update();
  tryPromptIn.addEventListener('input', update);
  $('.copy-btn', card).addEventListener('click', e => copyText(curl(), e.currentTarget));
  $('.run-btn', card).addEventListener('click', async () => {
    setRunningMeta(model, false);
    $$('.result-tab').forEach(b => b.classList.toggle('active', b.dataset.rt === 'content'));
    const t0 = performance.now();
    try {
      const res = await fetch('/v1/embeddings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body()) });
      const raw = await res.text();
      setDoneMeta(model, false, res.status, Math.round(performance.now() - t0));
      let content = raw;
      try {
        const vec = JSON.parse(raw)?.data?.[0]?.embedding;
        if (Array.isArray(vec)) content = `${vec.length}-dimension vector\n\n[${vec.slice(0, 8).map(v => v.toFixed(4)).join(', ')}, …]`;
      } catch (_) { /* keep raw */ }
      lastResult = { content, raw, curl: curl() };
    } catch (e) {
      setDoneMeta(model, false, 0, Math.round(performance.now() - t0));
      lastResult = { content: e.message, raw: e.message, curl: curl() };
    }
    renderResultBody('content');
  });
  return card;
}

// ── Decision models (/v1/decisions) ─────────────────────────
const decisionForm      = $('#decision-form');
const decisionModelSel  = $('#decision-model');
const decisionState     = $('#decision-state');
const decisionQuestions = $('#decision-questions');
const decisionJson      = $('#decision-json');
const decisionError     = $('#decision-error');
let decisionMode = 'form';
let pickedDecisionModel = '';

const DECISION_EXAMPLE = {
  state: 'I was charged twice this month and nobody answers. If this is not fixed today I am cancelling.',
  questions: {
    churn_risk: { type: 'noul', instructions: 'Is the customer threatening to leave?' },
    team: {
      type: 'choice', instructions: 'Which team should handle this?',
      criteria: { billing: 'Charges, invoices and refunds', technical: 'Bugs and outages', sales: 'Plans and new purchases' },
    },
    urgency: {
      type: 'score', instructions: 'How urgent is it?',
      criteria: ['Low: can wait', 'Medium: this week', 'High: today'],
    },
  },
};

const CRITERIA_HELP = {
  noul:   { label: 'Criteria (optional)', placeholder: 'true: when the answer is yes\nfalse: when the answer is no' },
  choice: { label: 'Options, one per line', placeholder: 'billing: charges and refunds\ntechnical: bugs and outages' },
  score:  { label: 'Levels, lowest first', placeholder: 'Low: can wait\nHigh: today' },
};

const textLines = text => text.split('\n').map(s => s.trim()).filter(Boolean);

function criteriaToText(criteria) {
  if (Array.isArray(criteria)) return criteria.join('\n');
  return Object.entries(criteria || {}).map(([k, v]) => v ? `${k}: ${v}` : k).join('\n');
}

function textToCriteria(type, text) {
  const lines = textLines(text);
  if (type === 'score') return lines;
  return Object.fromEntries(lines.map(line => {
    const i = line.indexOf(':');
    return i < 0 ? [line, ''] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
  }));
}

function addDecisionQuestion(id = '', q = { type: 'noul' }) {
  const row = document.createElement('div');
  row.className = 'dq';
  row.innerHTML = `
    <div class="dq-head">
      <input class="dq-id" aria-label="Question name" placeholder="question_name" />
      <select class="dq-type" aria-label="Question type">
        <option value="noul">noul (yes/no)</option>
        <option value="choice">choice</option>
        <option value="score">score</option>
      </select>
      <button type="button" class="danger dq-del" aria-label="Remove question">Remove</button>
    </div>
    <input class="dq-instructions" aria-label="Question" placeholder="What should the model decide?" />
    <label class="small muted"><span class="dq-label"></span><textarea class="dq-criteria" rows="3"></textarea></label>`;
  $('.dq-id', row).value = id;
  $('.dq-type', row).value = q.type;
  $('.dq-instructions', row).value = q.instructions || '';
  $('.dq-criteria', row).value = criteriaToText(q.criteria);
  const syncType = () => {
    const help = CRITERIA_HELP[$('.dq-type', row).value];
    $('.dq-label', row).textContent = help.label;
    $('.dq-criteria', row).placeholder = help.placeholder;
  };
  syncType();
  $('.dq-type', row).addEventListener('change', syncType);
  $('.dq-del', row).addEventListener('click', () => { row.remove(); updateDecisionCurls(); });
  decisionQuestions.appendChild(row);
  return row;
}

function readQuestionForm() {
  const questions = {};
  for (const row of $$('.dq', decisionQuestions)) {
    const id = $('.dq-id', row).value.trim();
    const type = $('.dq-type', row).value;
    const instructions = $('.dq-instructions', row).value.trim();
    const criteria = textToCriteria(type, $('.dq-criteria', row).value);
    const count = Object.keys(criteria).length;
    if (!id) throw new Error('Every question needs a name.');
    if (Object.hasOwn(questions, id)) throw new Error(`Two questions are named "${id}".`);
    if (type !== 'noul' && count < 2) throw new Error(`"${id}" needs at least two ${type === 'score' ? 'levels' : 'options'}.`);
    if (!instructions && !count) throw new Error(`"${id}" needs a question or criteria.`);
    questions[id] = { type };
    if (instructions) questions[id].instructions = instructions;
    if (count) questions[id].criteria = criteria;
  }
  return questions;
}

function readQuestionJson() {
  let questions;
  try { questions = JSON.parse(decisionJson.value); }
  catch (e) { throw new Error('Questions are not valid JSON: ' + e.message); }
  if (!questions || typeof questions !== 'object' || Array.isArray(questions)) {
    throw new Error('Questions must be an object keyed by question name.');
  }
  return questions;
}

function fillQuestionForm(questions) {
  decisionQuestions.innerHTML = '';
  for (const [id, q] of Object.entries(questions)) addDecisionQuestion(id, q);
}

function setDecisionMode(mode) {
  if (mode === decisionMode) return;
  decisionError.textContent = '';
  try {
    if (mode === 'json') {
      decisionJson.value = JSON.stringify(readQuestionForm(), null, 2);
    } else {
      const questions = readQuestionJson();
      const other = Object.entries(questions).find(([, q]) => !CRITERIA_HELP[q?.type]);
      if (other) throw new Error(`The form does not support "${other[0]}" (type ${other[1]?.type}). Keep editing it as JSON.`);
      fillQuestionForm(questions);
    }
  } catch (e) {
    decisionError.textContent = e.message;
    return;
  }
  decisionMode = mode;
  $('#decision-form-mode').hidden = mode !== 'form';
  $('#decision-json-mode').hidden = mode !== 'json';
  $$('[data-dq-mode]').forEach(b => {
    b.classList.toggle('active', b.dataset.dqMode === mode);
    b.setAttribute('aria-pressed', b.dataset.dqMode === mode);
  });
}

function decisionPayload(model = decisionModelSel.value) {
  const state = decisionState.value.trim();
  if (!state) throw new Error('Write the state the model should read.');
  const questions = decisionMode === 'form' ? readQuestionForm() : readQuestionJson();
  if (!Object.keys(questions).length) throw new Error('Add at least one question.');
  return { model, state, questions };
}

const decisionCurl = payload => `curl ${location.protocol}//${location.host}/v1/decisions \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(payload).replace(/'/g, "'\\''")}'`;

const pct = p => `${(p * 100).toFixed(1)}%`;

function answerBar(label, p, picked) {
  const width = Math.max(0, Math.min(1, p)) * 100;
  return `<div class="answer-row${picked ? ' picked' : ''}">
    <span class="answer-label">${escHtml(label)}</span>
    <span class="answer-track"><span style="width:${width}%"></span></span>
    <span class="answer-value">${pct(p)}</span>
  </div>`;
}

function answerHTML(answer) {
  const probs = Object.entries(answer.probabilities || {});
  switch (answer.type) {
    case 'noul':
      return { value: answer.noul >= 0.5 ? 'yes' : 'no', bars: answerBar('yes', answer.noul, true) };
    case 'choice':
    case 'multi_choice': {
      const picked = answer.type === 'choice' ? [answer.choice] : (answer.choices || []);
      return {
        value: picked.join(', ') || 'none',
        bars: probs.sort((a, b) => b[1] - a[1]).map(([k, p]) => answerBar(k, p, picked.includes(k))).join(''),
      };
    }
    case 'score': {
      const top = Math.max(...probs.map(([, p]) => p));
      return {
        value: probs.length ? `${answer.score} of ${probs.length - 1}` : `${answer.score}`,
        bars: probs.map(([k, p]) => answerBar(answer.legend?.[k] || k, p, p === top)).join(''),
      };
    }
    case 'refusal':
      return { value: 'no answer', bars: '<p class="small muted">The model declined this question. Treat it as undecided, not as a no.</p>' };
    default:
      return { value: '', bars: `<code>${escHtml(JSON.stringify(answer))}</code>` };
  }
}

function renderAnswers(res, questions) {
  const host = document.createElement('div');
  host.className = 'answers';
  host.innerHTML = Object.entries(res.answers).map(([id, answer]) => {
    const criteria = questions[id]?.criteria;
    const { value, bars } = answerHTML(Array.isArray(criteria) ? { legend: criteria, ...answer } : answer);
    return `<section class="answer">
      <header><strong>${escHtml(id)}</strong><span class="tag">${escHtml(answer.type)}</span><span class="answer-pick">${escHtml(value)}</span></header>
      ${bars}
    </section>`;
  }).join('');
  if (res.usage) {
    const cost = res.usage.cost != null ? `, cost $${res.usage.cost}` : '';
    host.insertAdjacentHTML('beforeend', `<p class="small muted">${escHtml(`${res.usage.input_tokens ?? 0} input tokens${cost}`)}</p>`);
  }
  return host;
}

async function runDecision(payload) {
  const runBtns = [$('#decision-run'), ...$$('[data-decision-model] ~ .example-actions .run-btn')];
  const curl = decisionCurl(payload);
  setRunningMeta(escHtml(payload.model), false);
  $$('.result-tab').forEach(b => b.classList.toggle('active', b.dataset.rt === 'content'));
  runBtns.forEach(b => { b.disabled = true; });
  const t0 = performance.now();
  try {
    const res = await fetch('/v1/decisions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const raw = await res.text();
    setDoneMeta(escHtml(payload.model), false, res.status, Math.round(performance.now() - t0));
    let body = null;
    try { body = JSON.parse(raw); } catch (_) { /* plain-text error */ }
    lastResult = res.ok && body?.answers
      ? { answers: renderAnswers(body, payload.questions), raw, curl }
      : { content: body?.error?.message || raw, raw, curl };
  } catch (e) {
    setDoneMeta(escHtml(payload.model), false, 'network', Math.round(performance.now() - t0));
    lastResult = { content: e.message, raw: e.message, curl };
  } finally {
    runBtns.forEach(b => { b.disabled = false; });
  }
  renderResultBody('content');
  resultMeta.closest('.card').scrollIntoView({ block: 'nearest' });
}

function withDecisionPayload(fn, model) {
  decisionError.textContent = '';
  let payload;
  try { payload = decisionPayload(model); }
  catch (e) {
    decisionError.textContent = e.message;
    decisionError.scrollIntoView({ block: 'nearest' });
    return;
  }
  fn(payload);
}

// Route card for a decision model: it sends whatever the Decisions editor holds.
function decisionExampleCard(model, badgeText, shadowedBy) {
  const card = document.createElement('div');
  card.className = 'example';
  card.innerHTML = `
    <div class="example-head">
      <div class="example-name">${escHtml(model)}</div>
      <div class="example-meta"><span class="tag tag-accent">decision</span><span class="tag">${escHtml(badgeText)}</span></div>
    </div>`;
  if (shadowedBy) {
    card.insertAdjacentHTML('beforeend', `<p class="small muted">Not callable by slug: ${escHtml(shadowedBy)} already uses this prefix. Call it through an alias.</p>`);
    return card;
  }
  card.insertAdjacentHTML('beforeend', `
    <pre class="curl-pre"></pre>
    <div class="example-actions">
      <button type="button" class="btn-secondary copy-btn">Copy</button>
      <button type="button" class="btn-primary run-btn">Run</button>
      <span class="small muted">Uses the Decisions editor</span>
    </div>`);
  $('.curl-pre', card).dataset.decisionModel = model;
  $('.copy-btn', card).addEventListener('click', e => {
    const btn = e.currentTarget;
    withDecisionPayload(payload => copyText(decisionCurl(payload), btn), model);
  });
  $('.run-btn', card).addEventListener('click', () => withDecisionPayload(runDecision, model));
  return card;
}

function updateDecisionCurls() {
  let payload;
  try { payload = decisionPayload(); } catch (_) { return; } // keep the last valid preview
  $$('[data-decision-model]').forEach(pre => {
    pre.textContent = decisionCurl({ ...payload, model: pre.dataset.decisionModel });
  });
}

function renderDecisionModels() {
  const options = [
    ...aliases.filter(a => a.kind === 'decision' && !a.disabled).map(a => a.name),
    ...providers.filter(p => !p.disabled && !p.prefix_shadowed_by)
      .flatMap(p => p.models.filter(m => kindOf(p, m) === 'decision').map(m => (p.prefix || '') + m)),
  ];
  decisionModelSel.replaceChildren(...options.map(name => new Option(name, name)));
  if (options.includes(pickedDecisionModel)) decisionModelSel.value = pickedDecisionModel;
  $('#tryit-decision-card').hidden = !options.length;
}

decisionState.value = DECISION_EXAMPLE.state;
fillQuestionForm(DECISION_EXAMPLE.questions);
decisionModelSel.addEventListener('change', () => { pickedDecisionModel = decisionModelSel.value; });
$('#decision-add').addEventListener('click', () => $('.dq-id', addDecisionQuestion()).focus());
$$('[data-dq-mode]').forEach(b => b.addEventListener('click', () => setDecisionMode(b.dataset.dqMode)));
$('#decision-copy').addEventListener('click', e => {
  const btn = e.currentTarget;
  withDecisionPayload(payload => copyText(decisionCurl(payload), btn));
});
decisionForm.addEventListener('input', updateDecisionCurls);
decisionForm.addEventListener('submit', e => {
  e.preventDefault();
  withDecisionPayload(runDecision);
});

function renderTryIt() {
  renderDecisionModels();
  // Slugs: every (provider.prefix + model) pair from configured providers
  slugsHost.innerHTML = '';
  let slugCount = 0;
  for (const p of providers) {
    if (p.disabled) continue;
    for (const m of p.models) {
      slugCount++;
      const slug = (p.prefix || '') + m;
      slugsHost.appendChild(kindOf(p, m) === 'decision'
        ? decisionExampleCard(slug, p.type, p.prefix_shadowed_by)
        : exampleCard(slug, p.type));
    }
  }
  // Built-in local engine: every model discovered on disk is routable
  if (localModelsConfig && localModelsConfig.enabled) {
    const prefix = localModelsConfig.prefix || 'local/';
    for (const m of (localModelsConfig.models || [])) {
      if (m.embedding) continue;
      slugCount++;
      slugsHost.appendChild(exampleCard(prefix + m.id, 'local'));
    }
  }
  slugsCount.textContent = slugCount;
  slugsEmpty.hidden = slugCount > 0;

  // Local audio (whisper/piper sidecars) — only rebuild when the set of
  // enabled sidecars changes, so a running <audio> player survives re-renders.
  const audioCard = document.getElementById('tryit-audio-card');
  const audioHost = document.getElementById('tryit-audio');
  if (audioCard && audioHost) {
    const lmc = localModelsConfig || {};
    const modelKey = (lmc.models || []).map(m => m.id).join(',');
    const wantKey = `${!!lmc.piper_enabled}|${!!lmc.whisper_enabled}|${lmc.embeddings_enabled ? lmc.embeddings_model : ''}|${lmc.piper_model || ''}|${(lmc.piper_voices || []).join(',')}|${modelKey}|${providers.length}|${aliases.length}`;
    if (audioHost.dataset.built !== wantKey) {
      audioHost.dataset.built = wantKey;
      audioHost.innerHTML = '';
      let audioCount = 0;
      if (lmc.piper_enabled)   { audioHost.appendChild(ttsExampleCard()); audioCount++; }
      if (lmc.piper_enabled)   { audioHost.appendChild(realtimeExampleCard()); audioCount++; }
      if (lmc.whisper_enabled) { audioHost.appendChild(sttExampleCard()); audioCount++; }
      if (lmc.embeddings_enabled && lmc.embeddings_model) { audioHost.appendChild(embeddingsExampleCard(lmc.embeddings_model)); audioCount++; }
      document.getElementById('tryit-audio-count').textContent = audioCount;
      audioCard.hidden = audioCount === 0;
    }
  }

  // Aliases
  aliasesHost.innerHTML = '';
  for (const a of aliases) {
    const targets = `${(a.targets || []).length} targets`;
    aliasesHost.appendChild(a.kind === 'decision' ? decisionExampleCard(a.name, targets) : exampleCard(a.name, targets));
  }
  aliasesCount.textContent = aliases.length;
  aliasesEmpty.hidden = aliases.length > 0;
  updateDecisionCurls();
}

// ─────────────────────────────────────────────────────────────
//  Reliability tab (config + live health)
// ─────────────────────────────────────────────────────────────

const reliabilityForm = $('#reliability-form');
const fallbackSel     = $('#fallback-alias-sel');
const healthTbody     = $('#health-table tbody');
const healthEmpty     = $('#health-empty');
$('#health-refresh-btn').addEventListener('click', loadHealth);

const RELIABILITY_FIELDS = [
  'max_retries', 'backoff_base_ms', 'backoff_cap_ms',
  'open_after_failures', 'cooldown_rate_limit_ms', 'cooldown_server_ms', 'cooldown_network_ms',
  'connect_timeout_ms', 'per_attempt_timeout_ms', 'stream_idle_timeout_ms', 'total_timeout_ms',
];

async function loadReliability() {
  try {
    const r = await api('GET', '/admin/reliability');
    for (const f of RELIABILITY_FIELDS) {
      const el = $(`[name=${f}]`, reliabilityForm);
      if (el) el.value = r[f] ?? '';
    }
    // Refresh fallback alias dropdown options from current aliases
    fallbackSel.innerHTML = '<option value="">(none)</option>';
    for (const a of aliases) {
      const o = document.createElement('option');
      o.value = a.name; o.textContent = a.name;
      fallbackSel.appendChild(o);
    }
    fallbackSel.value = r.default_fallback_alias || '';
  } catch (e) {
    console.error('reliability load failed', e);
  }
}

reliabilityForm.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(reliabilityForm);
  const payload = { default_fallback_alias: fd.get('default_fallback_alias') || '' };
  for (const f of RELIABILITY_FIELDS) {
    payload[f] = Number(fd.get(f)) || 0;
  }
  try {
    await api('POST', '/admin/reliability', payload);
    await loadReliability();
    toast('Reliability settings applied', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

function fmtRelTime(iso) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  const dt = t - Date.now();
  if (Math.abs(dt) < 1000) return 'now';
  const s = Math.round(dt / 1000);
  if (s > 0) return `in ${s}s`;
  return `${-s}s ago`;
}

const explainCard = $('#alias-explain');
let explainName = '';

async function explainAlias(name) {
  explainName = name;
  try {
    const ex = await api('GET', '/admin/aliases/' + encodeURIComponent(name) + '/explain');
    $('#alias-explain-name').textContent = ex.alias;
    const notes = [];
    if (ex.disabled) {
      notes.push(ex.fallback_alias
        ? `This alias is disabled: requests skip it and go to ${ex.fallback_alias}.`
        : 'This alias is disabled and no fallback alias is set: requests to it are rejected.');
    }
    if (ex.error) notes.push('Cannot resolve: ' + ex.error);
    if (ex.fallback_alias && !ex.disabled) notes.push(`If every target fails, requests fall back to ${ex.fallback_alias}.`);
    $('#alias-explain-note').textContent = notes.join(' ');
    const tbody = $('#alias-explain-tbody');
    tbody.innerHTML = '';
    for (const t of ex.targets || []) {
      const tr = document.createElement('tr');
      const cooldown = t.cooldown_remaining_ms > 0 ? `${Math.ceil(t.cooldown_remaining_ms / 1000)}s` : '—';
      const rpm = t.rpm > 0 ? `${t.rpm_used}/${t.rpm} (${t.rpm_remaining} left)` : `${t.rpm_used} · no limit`;
      const err = t.last_error ? `<div class="small muted">${t.last_class ? escHtml(t.last_class) + ': ' : ''}${escHtml(t.last_error.slice(0, 80))}</div>` : '';
      tr.innerHTML = `
        <td>${t.position}</td>
        <td><code>${escHtml(t.provider)}</code> → <code>${escHtml(t.upstream_model)}</code><div class="small muted">${escHtml(t.id)}</div></td>
        <td>${escHtml(t.key)}</td>
        <td><span class="state-pill ${t.state}">${t.state}</span>${t.consecutive_failures ? ` <span class="small muted">${t.consecutive_failures} fail(s)</span>` : ''}${err}</td>
        <td class="muted small">${cooldown}</td>
        <td class="muted small">${rpm}</td>
        <td><span class="tag">${t.verdict}</span><div class="small muted">${escHtml(t.reason)}</div></td>`;
      tbody.appendChild(tr);
    }
    explainCard.hidden = false;
    explainCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) { toast(e.message, 'error'); }
}

$('#alias-explain-refresh').addEventListener('click', () => explainName && explainAlias(explainName));
$('#alias-explain-close').addEventListener('click', () => { explainCard.hidden = true; explainName = ''; });

async function loadHealth() {
  try {
    const r = await api('GET', '/admin/health');
    const targets = r.targets || [];
    healthTbody.innerHTML = '';
    healthEmpty.hidden = targets.length > 0;
    // Sort: open > half-open > closed, then by id
    targets.sort((a, b) => {
      const order = { 'open': 0, 'half-open': 1, 'closed': 2 };
      return (order[a.state] - order[b.state]) || a.id.localeCompare(b.id);
    });
    for (const t of targets) {
      const tr = document.createElement('tr');
      const fails = t.consecutive_failures || 0;
      const cooldown = t.cooldown_ends_at ? fmtRelTime(t.cooldown_ends_at) : '—';
      const errPreview = (t.last_error || '').slice(0, 80) + ((t.last_error || '').length > 80 ? '…' : '');
      const cls = t.last_class ? `<span class="tag">${t.last_class}</span> ` : '';
      tr.innerHTML = `
        <td><code>${t.id}</code></td>
        <td><span class="state-pill ${t.state}">${t.state}</span></td>
        <td>${fails}</td>
        <td class="muted small">${cooldown}</td>
        <td class="muted small">${cls}${errPreview || '—'}</td>
        <td>${t.state !== 'closed' ? `<button class="btn-ghost" data-clear="${t.id}">Reset</button>` : ''}</td>`;
      healthTbody.appendChild(tr);
    }
    healthTbody.querySelectorAll('button[data-clear]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await api('POST', '/admin/health/clear', { id: btn.dataset.clear });
          loadHealth();
loadUsage();
          toast('Breaker reset', 'success');
        } catch (e) { toast(e.message, 'error'); }
      };
    });

    // --- Render recent requests ---
    const recent = r.recent || [];
    const recentTbody = $('#recent-table tbody');
    const recentEmpty = $('#recent-empty');
    const recentTableWrap = $('#recent-table-wrap');

    recentTbody.innerHTML = '';
    if (recent.length === 0) {
      recentEmpty.hidden = false;
      recentTableWrap.hidden = true;
    } else {
      recentEmpty.hidden = true;
      recentTableWrap.hidden = false;

      // Sort: newest first
      recent.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

      for (const req of recent) {
        const tr = document.createElement('tr');
        const timeStr = new Date(req.timestamp).toLocaleTimeString();
        const ok = req.status >= 200 && req.status < 300;
        const statusClass = ok ? 'closed' : 'open'; // Reuse breaker pill styles (green/red)
        const duration = req.duration_ms ? `${req.duration_ms}ms` : '—';
        tr.innerHTML = `
          <td class="muted small">${timeStr}</td>
          <td><code>${req.model || '—'}</code></td>
          <td class="muted small"><code>${req.method || 'POST'} ${req.path || '—'}</code></td>
          <td><span class="state-pill ${statusClass}">${req.status}</span></td>
          <td class="muted small">${duration}</td>
          <td><button class="btn-ghost" data-detail-id="${req.id}">Details</button></td>`;
        recentTbody.appendChild(tr);
      }

      recentTbody.querySelectorAll('button[data-detail-id]').forEach(btn => {
        btn.onclick = () => {
          const req = recent.find(x => x.id === btn.dataset.detailId);
          if (req) {
            openRequestDetailDialog(req);
          }
        };
      });
    }
  } catch (e) {
    console.error('health load failed', e);
  }
}

const reqDetailDialog = $('#request-detail-dialog');
const reqDetailClose = $('#req-detail-close');

if (reqDetailClose && reqDetailDialog) {
  reqDetailClose.onclick = () => reqDetailDialog.close();
}

function openRequestDetailDialog(req) {
  $('#req-detail-time').value = new Date(req.timestamp).toLocaleString();
  $('#req-detail-model').value = req.model || '—';
  $('#req-detail-path').value = `${req.method || 'POST'} ${req.path || '—'}`;
  $('#req-detail-status').value = req.status || '—';
  $('#req-detail-duration').value = req.duration_ms ? `${req.duration_ms}ms` : '—';

  // Format request body JSON if possible
  let bodyText = req.body;
  try {
    bodyText = JSON.stringify(JSON.parse(req.body), null, 2);
  } catch (_) {}
  $('#req-detail-body').textContent = bodyText || '(empty)';

  // Format response body / error
  let responseText = req.response;
  if (!responseText && req.error) {
    responseText = req.error;
  } else {
    try {
      responseText = JSON.stringify(JSON.parse(req.response), null, 2);
    } catch (_) {}
  }
  $('#req-detail-response').textContent = responseText || '(empty)';

  if (typeof reqDetailDialog.showModal === 'function') {
    reqDetailDialog.showModal();
  } else {
    reqDetailDialog.setAttribute('open', '');
  }
}
async function loadUsage() {
  try {
    const r = await api('GET', '/admin/usage');
    const aliases = r.aliases || [];
    const targets = r.targets || [];
    const tbody = $('#usage-table tbody');
    $('#usage-empty').hidden = aliases.length > 0;
    $('#usage-table-wrap').hidden = aliases.length === 0;
    const n = v => Number(v || 0).toLocaleString();
    const rows = [];
    for (const a of aliases) {
      const label = a.alias ? `<strong>${escHtml(a.alias)}</strong>` : '<span class="muted">direct (no alias)</span>';
      rows.push(`<tr><td>${label}</td><td>${n(a.requests)}</td><td>${n(a.prompt_tokens)}</td><td>${n(a.completion_tokens)}</td></tr>`);
      for (const t of targets.filter(t => t.alias === a.alias)) {
        const name = `${t.provider}/${t.key}/${t.upstream_model}`;
        rows.push(`<tr><td class="muted small">&nbsp;&nbsp;↳ <code>${escHtml(name)}</code></td>` +
          `<td class="muted small">${n(t.requests)}</td><td class="muted small">${n(t.prompt_tokens)}</td>` +
          `<td class="muted small">${n(t.completion_tokens)}</td></tr>`);
      }
    }
    tbody.innerHTML = rows.join('');
  } catch (e) {
    console.error('usage load failed', e);
  }
}

setInterval(loadHealth, 3000);
setInterval(loadUsage, 3000);

// ─────────────────────────────────────────────────────────────
//  Audit tab
// ─────────────────────────────────────────────────────────────

const auditForm    = $('#audit-form');
const auditActive  = $('#audit-active');
const auditWritten = $('#audit-written');
const auditDropped = $('#audit-dropped');
const auditPath    = $('#audit-path');

async function loadAudit() {
  try {
    const a = await api('GET', '/admin/audit');
    $('[name=enabled]',                 auditForm).checked = !!a.enabled;
    $('[name=path]',                    auditForm).value   = a.path || '';
    $('[name=buffer_size]',             auditForm).value   = a.buffer_size || '';
    $('[name=max_request_body_bytes]',  auditForm).value   = a.max_request_body_bytes || '';
    $('[name=max_response_body_bytes]', auditForm).value   = a.max_response_body_bytes || '';
    $('[name=redact]',                  auditForm).checked = !!a.redact;

    auditActive.textContent  = a.active ? 'Active' : 'Disabled';
    auditActive.style.color  = a.active ? 'var(--success)' : 'var(--text-mute)';
    auditWritten.textContent = (a.written || 0).toLocaleString();
    auditDropped.textContent = (a.dropped || 0).toLocaleString();
    auditDropped.style.color = (a.dropped || 0) > 0 ? 'var(--warning)' : 'var(--text)';
    auditPath.textContent    = a.effective_path || a.path || '—';
    $('#help-audit-path').textContent = a.effective_path || a.path || '~/.operatorlm/audit.log';
  } catch (e) {
    auditActive.textContent = 'Error';
    auditActive.style.color = 'var(--danger)';
  }
}

const auditSession = $('#audit-session');
const auditExport  = $('#audit-export');

function auditScope() {
  return auditSession.value ? '?client=' + encodeURIComponent(auditSession.value) : '';
}

async function loadAuditSessions() {
  try {
    const list = await api('GET', '/admin/audit/sessions');
    const current = auditSession.value;
    auditSession.innerHTML = '';
    auditSession.add(new Option('Whole log', ''));
    for (const s of list || []) {
      const when = new Date(s.last).toLocaleString();
      const label = `${s.client}${s.ua ? ' · ' + s.ua : ''} · ${s.records} req · ${when}`;
      auditSession.add(new Option(label, s.client));
    }
    auditSession.value = current;
  } catch (_) {}
}

auditSession.addEventListener('change', () => {
  auditExport.href = '/admin/audit/export' + auditScope();
});

$('#audit-open').addEventListener('click', async () => {
  try {
    await api('POST', '/admin/audit/open' + auditScope());
    toast('Opened in ThreadlineLM', 'success');
  } catch (e) {
    toast(e.message, 'error');
  }
});

auditForm.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(auditForm);
  const payload = {
    enabled:                 $('[name=enabled]', auditForm).checked,
    path:                    fd.get('path') || '',
    buffer_size:             Number(fd.get('buffer_size'))             || 0,
    max_request_body_bytes:  Number(fd.get('max_request_body_bytes'))  || 0,
    max_response_body_bytes: Number(fd.get('max_response_body_bytes')) || 0,
    redact:                  $('[name=redact]', auditForm).checked,
  };
  try {
    await api('POST', '/admin/audit', payload);
    await loadAudit();
    toast('Audit settings applied', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});
setInterval(loadAudit, 5000);
setInterval(loadAuditSessions, 15000);

// ─────────────────────────────────────────────────────────────
//  Local auth tab
// ─────────────────────────────────────────────────────────────

const localAuthForm   = $('#localauth-form');
const localAuthStatus = $('#localauth-status');
const localAuthClear  = $('#localauth-clear');
const tryitLock       = $('#tryit-locked');
const tryitPane       = document.querySelector('[data-pane="tryit"]');

async function loadLocalAuth() {
  try {
    const a = await api('GET', '/admin/localauth');
    $('[name=enabled]', localAuthForm).checked = !!a.enabled;
    $('[name=api_key]', localAuthForm).value   = '';
    if (a.enabled && a.key_set) {
      localAuthStatus.textContent   = 'enforced';
      localAuthStatus.style.color   = 'var(--success)';
    } else if (a.key_set) {
      localAuthStatus.textContent   = 'key set, disabled';
      localAuthStatus.style.color   = 'var(--text-mute)';
    } else {
      localAuthStatus.textContent   = 'no key set';
      localAuthStatus.style.color   = 'var(--text-mute)';
    }
    const locked = !!a.enabled && !!a.key_set;
    if (tryitLock) tryitLock.hidden = !locked;
    if (tryitPane) tryitPane.classList.toggle('tryit-locked-on', locked);
  } catch (e) {
    localAuthStatus.textContent = 'error';
    localAuthStatus.style.color = 'var(--danger)';
  }
}

localAuthForm.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(localAuthForm);
  const payload = {
    enabled: $('[name=enabled]', localAuthForm).checked,
    api_key: (fd.get('api_key') || '').toString(),
  };
  try {
    await api('POST', '/admin/localauth', payload);
    $('[name=api_key]', localAuthForm).value = '';
    await loadLocalAuth();
    toast('Local auth settings applied', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

localAuthClear.addEventListener('click', async () => {
  if (!confirm('Clear the stored local API key? This also disables enforcement.')) return;
  try {
    await api('POST', '/admin/localauth', { enabled: false, clear_key: true });
    $('[name=api_key]', localAuthForm).value = '';
    await loadLocalAuth();
    toast('Local API key cleared', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

// ─────────────────────────────────────────────────────────────
//  Local models (built-in llama.cpp engine)
// ─────────────────────────────────────────────────────────────

const localModelsForm   = $('#localmodels-form');
const localModelsStatus = $('#localmodels-status');
const localModelsCount  = $('#localmodels-count');
const localModelsRescan = $('#localmodels-rescan');
const localModelsDownloadServer = $('#localmodels-download-server');
const localModelsDownloadWhisper = $('#localmodels-download-whisper');
const localModelsDownloadPiper = $('#localmodels-download-piper');
const serverDownloadStatus = $('#server-download-status');

let localModelsConfig = {};

function fmtBytes(n) {
  if (!n || n <= 0) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

function escHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderLocalModels(st) {
  const prefix = st.prefix || 'local/';
  const models = st.models || [];
  localModelsCount.textContent = models.length;
  $('#localmodels-empty').hidden = models.length > 0;

  const tb = $('#localmodels-table tbody');
  tb.innerHTML = '';
  for (const m of models) {
    const fullId = prefix + m.id;
    const running = st.running && st.current === m.id;
    const tr = document.createElement('tr');
    tr.innerHTML =
      `<td><code>${escHtml(fullId)}</code>${running ? ' <span class="tag tag-ok">loaded</span>' : ''}</td>` +
      `<td class="muted small">${fmtBytes(m.size_bytes)}</td>` +
      `<td class="muted small" title="${escHtml(m.path)}">${escHtml(m.path)}</td>` +
      `<td><button type="button" class="btn-secondary btn-sm" data-copy="${escHtml(fullId)}">Copy id</button></td>`;
    tb.appendChild(tr);
  }
  tb.querySelectorAll('[data-copy]').forEach(b =>
    b.addEventListener('click', () => {
      navigator.clipboard?.writeText(b.dataset.copy);
      toast('Model id copied', 'success');
    }));
}

function applyLocalModelsStatus(st) {
  localModelsConfig = st;
  renderTryIt();
  $('[name=enabled]', localModelsForm).checked         = !!st.enabled;
  $('[name=models_dir]', localModelsForm).value        = st.models_dir || '';
  $('[name=llama_server_path]', localModelsForm).value = st.llama_server_path || '';
  $('[name=prefix]', localModelsForm).value            = st.prefix || '';
  $('[name=port]', localModelsForm).value              = st.port || '';
  $('[name=context_size]', localModelsForm).value      = st.context_size || '';
  $('[name=ngpu_layers]', localModelsForm).value       = st.ngpu_layers || '';
  $('[name=no_thinking]', localModelsForm).checked     = !!st.no_thinking;

  // Audio fields
  $('[name=whisper_enabled]', localModelsForm).checked     = !!st.whisper_enabled;
  $('[name=whisper_server_path]', localModelsForm).value   = st.whisper_server_path || '';
  $('[name=whisper_port]', localModelsForm).value           = st.whisper_port || '';
  $('[name=whisper_model]', localModelsForm).value          = st.whisper_model || '';
  
  $('[name=piper_enabled]', localModelsForm).checked       = !!st.piper_enabled;
  $('[name=piper_path]', localModelsForm).value            = st.piper_path || '';
  $('[name=piper_port]', localModelsForm).value            = st.piper_port || '';
  $('[name=piper_model]', localModelsForm).value           = st.piper_model || '';

  // Embeddings fields
  $('[name=embeddings_enabled]', localModelsForm).checked  = !!st.embeddings_enabled;
  $('[name=embeddings_port]', localModelsForm).value        = st.embeddings_port || '';
  $('[name=embeddings_extra_args]', localModelsForm).value  = (st.embeddings_extra_args || []).join(' ');
  // Populate the model dropdown from discovered models, keeping the saved pick
  // selectable even if a rescan hasn't surfaced it yet.
  const embSel = $('#embeddings-model-select', localModelsForm);
  if (embSel) {
    const chosen = st.embeddings_model || '';
    const ids = (st.models || []).map(m => m.id);
    if (chosen && !ids.includes(chosen)) ids.unshift(chosen);
    embSel.innerHTML = '<option value="">— none —</option>' +
      ids.map(id => `<option value="${escHtml(id)}"${id === chosen ? ' selected' : ''}>${escHtml(id)}</option>`).join('');
    embSel.value = chosen;
  }

  if (st.running) {
    localModelsStatus.textContent = 'running: ' + st.current;
    localModelsStatus.style.color = 'var(--success)';
  } else if (st.enabled) {
    localModelsStatus.textContent = 'enabled (idle)';
    localModelsStatus.style.color = 'var(--text-mute)';
  } else {
    localModelsStatus.textContent = 'disabled';
    localModelsStatus.style.color = 'var(--text-mute)';
  }

  // Handle llama-server download button state
  if (localModelsDownloadServer && serverDownloadStatus) {
    const dl = st.llama_server_download || {};
    if (dl.status === 'downloading') {
      localModelsDownloadServer.style.display = 'inline-block';
      localModelsDownloadServer.disabled = true;
      const pct = dl.total > 0 ? Math.min(100, Math.round(dl.downloaded / dl.total * 100)) : 0;
      localModelsDownloadServer.textContent = `Downloading... ${pct}%`;
      serverDownloadStatus.textContent = dl.file || 'Downloading llama-server...';
      serverDownloadStatus.style.color = 'var(--text-mute)';
    } else if (dl.status === 'error') {
      localModelsDownloadServer.style.display = 'inline-block';
      localModelsDownloadServer.disabled = false;
      localModelsDownloadServer.textContent = 'Retry download';
      serverDownloadStatus.textContent = `Error: ${dl.error}`;
      serverDownloadStatus.style.color = 'var(--danger)';
    } else {
      localModelsDownloadServer.disabled = false;
      localModelsDownloadServer.textContent = st.llama_server_installed ? 'Re-download llama-server' : 'Download llama-server';
      localModelsDownloadServer.style.display = 'inline-block';
      serverDownloadStatus.textContent = st.llama_server_installed ? 'llama-server is ready' : 'llama-server not found';
      serverDownloadStatus.style.color = st.llama_server_installed ? 'var(--success)' : 'var(--text-mute)';
    }
  }

  // Handle whisper-server download button state
  if (localModelsDownloadWhisper && serverDownloadStatus) {
    const dl = st.whisper_download || {};
    if (dl.status === 'downloading') {
      localModelsDownloadWhisper.style.display = 'inline-block';
      localModelsDownloadWhisper.disabled = true;
      const pct = dl.total > 0 ? Math.min(100, Math.round(dl.downloaded / dl.total * 100)) : 0;
      localModelsDownloadWhisper.textContent = `Downloading... ${pct}%`;
      serverDownloadStatus.textContent = dl.file || 'Downloading whisper-server...';
      serverDownloadStatus.style.color = 'var(--text-mute)';
    } else if (dl.status === 'error') {
      localModelsDownloadWhisper.style.display = 'inline-block';
      localModelsDownloadWhisper.disabled = false;
      localModelsDownloadWhisper.textContent = 'Retry download';
      serverDownloadStatus.textContent = `Error: ${dl.error}`;
      serverDownloadStatus.style.color = 'var(--danger)';
    } else {
      localModelsDownloadWhisper.disabled = false;
      localModelsDownloadWhisper.textContent = st.whisper_installed ? 'Re-download whisper-server' : 'Download whisper-server';
      localModelsDownloadWhisper.style.display = 'inline-block';
    }
  }

  // Handle piper download button state
  if (localModelsDownloadPiper && serverDownloadStatus) {
    const dl = st.piper_download || {};
    if (dl.status === 'downloading') {
      localModelsDownloadPiper.style.display = 'inline-block';
      localModelsDownloadPiper.disabled = true;
      const pct = dl.total > 0 ? Math.min(100, Math.round(dl.downloaded / dl.total * 100)) : 0;
      localModelsDownloadPiper.textContent = `Downloading... ${pct}%`;
      serverDownloadStatus.textContent = dl.file || 'Downloading piper...';
      serverDownloadStatus.style.color = 'var(--text-mute)';
    } else if (dl.status === 'error') {
      localModelsDownloadPiper.style.display = 'inline-block';
      localModelsDownloadPiper.disabled = false;
      localModelsDownloadPiper.textContent = 'Retry download';
      serverDownloadStatus.textContent = `Error: ${dl.error}`;
      serverDownloadStatus.style.color = 'var(--danger)';
    } else {
      localModelsDownloadPiper.disabled = false;
      localModelsDownloadPiper.textContent = st.piper_installed ? 'Re-download piper' : 'Download piper';
      localModelsDownloadPiper.style.display = 'inline-block';
    }
  }

  renderLocalModels(st);
}

let localModelsPoll = null;
async function loadLocalModels() {
  try {
    const st = await api('GET', '/admin/localmodels');
    applyLocalModelsStatus(st);
    clearTimeout(localModelsPoll);
    
    const isLlamaDl = st.llama_server_download && st.llama_server_download.status === 'downloading';
    const isWhisperDl = st.whisper_download && st.whisper_download.status === 'downloading';
    const isPiperDl = st.piper_download && st.piper_download.status === 'downloading';
    const isSetup = Object.values(st.setup || {}).some(x => x.status === 'running');
    noteSetupTransitions(st.setup || {});
    renderCaps();
    if (isLlamaDl || isWhisperDl || isPiperDl || isSetup) {
      localModelsPoll = setTimeout(loadLocalModels, 1000);
    }
  } catch (e) {
    localModelsStatus.textContent = 'error';
    localModelsStatus.style.color = 'var(--danger)';
  }
  loadCatalog();
  loadPiperVoices();
}

// ── Quick setup: one card per local capability ──────────────
let catalogItems   = [];
let piperVoiceList = [];
const capChoice    = {};   // user's pick per capability, kept across re-renders
let lastSetup      = {};

const CAPS = [
  { key: 'tts', title: 'Text to speech', engine: 'piper', flag: 'piper_enabled',
    desc: 'Turns text into spoken audio with a Piper voice.',
    pickLabel: 'Voice' },
  { key: 'stt', title: 'Speech to text', engine: 'whisper-server', flag: 'whisper_enabled',
    desc: 'Transcribes audio files with Whisper.',
    pickLabel: 'Model', tag: 'stt' },
  { key: 'embeddings', title: 'Embeddings', engine: 'llama-server', flag: 'embeddings_enabled',
    desc: 'Vectors for search and RAG, served on /v1/embeddings.',
    pickLabel: 'Model', tag: 'embedding' },
  { key: 'chat', title: 'Chat model', engine: 'llama-server', flag: 'enabled',
    desc: 'A local LLM for /v1/chat/completions. Loads on first use.',
    pickLabel: 'Model', tag: 'chat' },
];

function capOptions(cap) {
  if (cap.key === 'tts') {
    return piperVoiceList.map(v => ({
      id: v.key,
      group: v.country ? `${v.lang_name} — ${v.country}` : (v.lang_name || v.language),
      label: `${v.language} · ${v.speaker} · ${v.quality}${v.size_bytes ? ' · ' + fmtBytes(v.size_bytes) : ''}${v.installed ? ' · installed' : ''}`,
      installed: v.installed, quality: v.quality, language: v.language,
    }));
  }
  return catalogItems.filter(it => (it.tags || []).includes(cap.tag)).map(it => ({
    id: it.id, model: it.model_id, recommended: it.recommended, installed: it.installed,
    label: `${it.name.replace(/ \((STT|TTS[^)]*)\)$/, '')}${it.backend === 'gpu' ? ' · GPU' : ' · CPU'} · ${fmtBytes((it.files || []).reduce((a, f) => a + (f.size_bytes || 0), 0))}${it.installed ? ' · installed' : ''}`,
  }));
}

// The capability's current pick, from the saved config.
function capActive(cap, st, opts) {
  if (cap.key === 'tts') return (st.piper_model || '').replace(/\.onnx$/i, '');
  if (cap.key === 'stt') return (opts.find(o => o.model === st.whisper_model) || {}).id || '';
  if (cap.key === 'embeddings') return (opts.find(o => o.model === st.embeddings_model) || {}).id || '';
  return (opts.find(o => o.installed) || {}).id || '';
}

// What to preselect when nothing is configured yet: an installed option, the
// browser's language for voices, the recommended model, else the first.
function capDefault(cap, opts) {
  const installed = opts.find(o => o.installed);
  if (installed) return installed.id;
  if (cap.key === 'tts') {
    const lang = (navigator.language || 'en-US').replace('-', '_');
    const base = lang.split('_')[0];
    const rank = o => (o.language === lang ? 0 : o.language.startsWith(base + '_') ? 1 : 2) * 10 +
      ({ medium: 0, high: 1, low: 2, x_low: 3 }[o.quality] ?? 4);
    return [...opts].sort((a, b) => rank(a) - rank(b))[0]?.id || '';
  }
  if (cap.key === 'chat') return (opts.find(o => o.id === 'llama-3.2-3b-cpu') || opts.find(o => o.recommended) || opts[0] || {}).id || '';
  return (opts.find(o => o.recommended) || opts[0] || {}).id || '';
}

function capUsage(cap, st, active, opts) {
  const opt = opts.find(o => o.id === active) || {};
  switch (cap.key) {
    case 'tts':        return [['model', 'tts-1'], ['voice', active]];
    case 'stt':        return [['model', 'whisper-1']];
    case 'embeddings': return [['model', opt.model || st.embeddings_model || '']];
    default:           return opt.model ? [['model', (st.prefix || 'local/') + opt.model]] : [];
  }
}

function capSelectHTML(cap, opts, selected) {
  if (!opts.length) {
    return `<select disabled><option>${cap.key === 'tts' ? 'Loading voices…' : 'Loading models…'}</option></select>`;
  }
  let html = '';
  if (cap.key === 'tts') {
    const groups = new Map();
    for (const o of opts) {
      if (!groups.has(o.group)) groups.set(o.group, []);
      groups.get(o.group).push(o);
    }
    for (const [g, list] of groups) {
      html += `<optgroup label="${escHtml(g)}">` + list.map(o =>
        `<option value="${escHtml(o.id)}"${o.id === selected ? ' selected' : ''}>${escHtml(o.label)}</option>`).join('') + '</optgroup>';
    }
  } else {
    html = opts.map(o =>
      `<option value="${escHtml(o.id)}"${o.id === selected ? ' selected' : ''}>${escHtml(o.label)}${o.recommended ? ' · recommended' : ''}</option>`).join('');
  }
  return `<select data-cap-select="${cap.key}">${html}</select>`;
}

function renderCaps() {
  const grid = $('#cap-grid');
  if (!grid) return;
  const st = localModelsConfig || {};
  const setup = st.setup || {};
  const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.capSelect : null;
  if (focused) return; // don't rebuild a select the user has open

  grid.innerHTML = CAPS.map(cap => {
    const opts    = capOptions(cap);
    const engineReady = { 'piper': st.piper_installed, 'whisper-server': st.whisper_installed, 'llama-server': st.llama_server_installed }[cap.engine];
    const flagged = !!st[cap.flag];
    const on      = flagged && !!engineReady;
    const active  = on ? capActive(cap, st, opts) : '';
    const sel     = capChoice[cap.key] || active || capDefault(cap, opts);
    const job     = setup[cap.key] || {};
    const running = job.status === 'running';
    const failed  = job.status === 'error';
    const canGet  = (st.downloadable || {})[cap.engine];
    const blocked = !canGet && !engineReady;

    let state = '<span class="tag tag-disabled">off</span>';
    if (running) state = '<span class="tag tag-accent">setting up</span>';
    else if (failed) state = '<span class="tag text-danger">error</span>';
    else if (on) state = '<span class="tag tag-ok">on</span>';
    else if (flagged) state = '<span class="tag text-danger" title="Enabled, but its engine is not installed">incomplete</span>';

    let body = '';
    if (running) {
      const pct = job.total > 0 ? Math.min(100, Math.round(job.downloaded / job.total * 100)) : 0;
      const what = { engine: `Installing ${cap.engine}`, model: cap.key === 'tts' ? 'Downloading voice' : 'Downloading model', starting: 'Starting' }[job.step] || 'Working';
      body = `<div class="dl-progress"><div class="dl-bar" style="width:${job.step === 'starting' ? 100 : pct}%"></div></div>
              <span class="muted xsmall">${what}${job.total > 0 && job.step !== 'starting' ? ` · ${pct}% · ${fmtBytes(job.downloaded)} / ${fmtBytes(job.total)}` : '…'}</span>`;
    } else {
      const switching = on && sel && sel !== active;
      const btn = blocked
        ? ''
        : on && !switching
          ? `<button class="btn-secondary" data-cap-off="${cap.key}">Turn off</button>`
          : `<button class="btn-primary" data-cap-on="${cap.key}" ${sel ? '' : 'disabled'}>${switching ? 'Switch' : 'Turn on'}</button>`;
      body = `<div class="cap-row">${capSelectHTML(cap, opts, sel)}${btn}</div>`;
      if (blocked) {
        body += `<p class="muted xsmall">No prebuilt ${escHtml(cap.engine)} for this platform. Install it and put it on PATH, or set its path in Advanced settings.</p>`;
      }
      if (failed) body += `<p class="xsmall text-danger cap-error">${escHtml(job.error || 'Setup failed')}</p>`;
    }

    const usage = on && !running ? capUsage(cap, st, active, opts).filter(([, v]) => v) : [];
    const usageHTML = usage.length
      ? `<div class="cap-usage">${usage.map(([k, v]) =>
          `<span class="cap-pair"><span class="muted xsmall">${k}</span> <code>${escHtml(v)}</code> <button class="btn-ghost btn-sm" data-copy-usage="${escHtml(v)}">Copy</button></span>`).join('')}</div>`
      : '';

    return `<div class="card cap-card${on ? ' is-on' : ''}">
      <div class="cap-head"><h2>${cap.title}</h2>${state}</div>
      <p class="muted small cap-desc">${cap.desc}</p>
      <label class="cap-label">${cap.pickLabel}</label>
      ${body}
      ${usageHTML}
    </div>`;
  }).join('');

  grid.querySelectorAll('[data-cap-select]').forEach(el => el.addEventListener('change', () => {
    capChoice[el.dataset.capSelect] = el.value;
    renderCaps();
  }));
  grid.querySelectorAll('[data-cap-on]').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.capOn;
    const sel = grid.querySelector(`[data-cap-select="${key}"]`);
    capSetup(key, sel ? sel.value : '', true, b);
  }));
  grid.querySelectorAll('[data-cap-off]').forEach(b => b.addEventListener('click', () =>
    capSetup(b.dataset.capOff, '', false, b)));
  grid.querySelectorAll('[data-copy-usage]').forEach(b => b.addEventListener('click', () =>
    copyText(b.dataset.copyUsage, b)));
}

async function capSetup(capability, choice, enable, btn) {
  btn.disabled = true;
  try {
    applyLocalModelsStatus(await api('POST', '/admin/localmodels/setup', { capability, choice, enable }));
    if (!enable) { delete capChoice[capability]; toast('Turned off', 'info'); }
    loadLocalModels();
  } catch (err) {
    toast(err.message, 'error');
    btn.disabled = false;
  }
}

function noteSetupTransitions(setup) {
  for (const [cap, job] of Object.entries(setup)) {
    const prev = (lastSetup[cap] || {}).status;
    const title = (CAPS.find(c => c.key === cap) || {}).title || cap;
    if (prev === 'running' && job.status === 'done') {
      toast(`${title} is on`, 'success');
      delete capChoice[cap];
      loadPiperVoices(true);
      loadCatalog();
    }
    if (prev === 'running' && job.status === 'error') toast(`${title}: ${job.error}`, 'error');
  }
  lastSetup = setup;
}

const lmAdvanced = $('#localmodels-advanced');
$('#localmodels-advanced-open').addEventListener('click', () => lmAdvanced.showModal());
$('#localmodels-advanced-close').addEventListener('click', () => lmAdvanced.close());

// ── Recommended models catalog ──────────────────────────────
let catalogPoll = null;
let lastDlStatus = {};

function renderCatalog(data) {
  const wrap = $('#catalog-cards');
  const dir = data.models_dir || '';
  $('#catalog-empty').hidden = !!dir;
  const items = data.items || [];

  wrap.innerHTML = items.map(it => {
    const dl = it.download || {};
    const downloading = dl.status === 'downloading';
    const total = (it.files || []).reduce((a, f) => a + (f.size_bytes || 0), 0);
    const pct = dl.total > 0 ? Math.min(100, Math.round(dl.downloaded / dl.total * 100)) : 0;

    let action;
    if (it.installed && !downloading) {
      action = `<span class="tag tag-ok">installed</span>`;
    } else if (downloading) {
      action = `<div class="dl-progress"><div class="dl-bar" style="width:${pct}%"></div></div>
                <span class="muted xsmall">${pct}% · ${fmtBytes(dl.downloaded)} / ${fmtBytes(dl.total)}</span>`;
    } else if (dl.status === 'error') {
      action = `<button class="btn-secondary btn-sm" data-dl="${escHtml(it.id)}">Retry</button>
                <span class="muted xsmall text-danger">${escHtml(dl.error || 'failed')}</span>`;
    } else {
      action = `<button class="btn-primary btn-sm" data-dl="${escHtml(it.id)}" ${dir ? '' : 'disabled'}>Download · ${fmtBytes(total)}</button>`;
    }

    const chips = [it.backend === 'cpu' ? 'CPU' : 'GPU', ...(it.tags || [])]
      .map(t => `<span class="tag">${escHtml(t)}</span>`).join(' ');
    const rec = it.recommended ? `<span class="tag tag-accent">recommended</span>` : '';

    return `<div class="catalog-card">
      <div class="cc-head"><strong>${escHtml(it.name)}</strong>${rec}</div>
      <div class="cc-tags">${chips}</div>
      <p class="muted small cc-desc">${escHtml(it.description)}</p>
      <div class="muted xsmall cc-meta">id <code>${escHtml(it.model_id)}</code> · ngl ${it.ngpu_layers} · ctx ${it.context_size}</div>
      <div class="cc-action">${action}</div>
    </div>`;
  }).join('');

  wrap.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      await api('POST', '/admin/localmodels/catalog/download', { id: b.dataset.dl });
      toast('Download started', 'info');
      loadCatalog();
    } catch (err) {
      toast(err.message, 'error');
      b.disabled = false;
    }
  }));
}

async function loadCatalog() {
  let data;
  try { data = await api('GET', '/admin/localmodels/catalog'); }
  catch (e) { return; }
  catalogItems = data.items || [];
  renderCatalog(data);
  renderCaps();

  let anyDownloading = false;
  for (const it of (data.items || [])) {
    const s = (it.download || {}).status;
    if (s === 'downloading') anyDownloading = true;
    if (lastDlStatus[it.id] === 'downloading' && s === 'done') {
      toast(`${it.name} downloaded`, 'success');
      api('POST', '/admin/localmodels/scan').then(() => loadLocalModels()).catch(() => {});
    }
    lastDlStatus[it.id] = s;
  }
  clearTimeout(catalogPoll);
  if (anyDownloading) catalogPoll = setTimeout(loadCatalog, 1000);
}

localModelsForm.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(localModelsForm);
  const num = k => { const v = (fd.get(k) || '').toString().trim(); return v === '' ? 0 : parseInt(v, 10); };
  const payload = {
    enabled:             $('[name=enabled]', localModelsForm).checked,
    models_dir:          (fd.get('models_dir') || '').toString().trim(),
    llama_server_path:   (fd.get('llama_server_path') || '').toString().trim(),
    prefix:              (fd.get('prefix') || '').toString().trim(),
    port:                num('port'),
    context_size:        num('context_size'),
    ngpu_layers:         num('ngpu_layers'),
    no_thinking:         $('[name=no_thinking]', localModelsForm).checked,

    whisper_enabled:     $('[name=whisper_enabled]', localModelsForm).checked,
    whisper_server_path: (fd.get('whisper_server_path') || '').toString().trim(),
    whisper_port:        num('whisper_port'),
    whisper_model:       (fd.get('whisper_model') || '').toString().trim(),

    piper_enabled:       $('[name=piper_enabled]', localModelsForm).checked,
    piper_path:          (fd.get('piper_path') || '').toString().trim(),
    piper_port:          num('piper_port'),
    piper_model:         (fd.get('piper_model') || '').toString().trim(),

    embeddings_enabled:    $('[name=embeddings_enabled]', localModelsForm).checked,
    embeddings_port:       num('embeddings_port'),
    embeddings_model:      (fd.get('embeddings_model') || '').toString().trim(),
    embeddings_extra_args: (fd.get('embeddings_extra_args') || '').toString().trim().split(/\s+/).filter(Boolean),
  };
  try {
    applyLocalModelsStatus(await api('POST', '/admin/localmodels', payload));
    toast('Local models settings applied', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

localModelsRescan.addEventListener('click', async () => {
  try {
    applyLocalModelsStatus(await api('POST', '/admin/localmodels/scan'));
    toast('Folder rescanned', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

localModelsDownloadServer.addEventListener('click', async () => {
  localModelsDownloadServer.disabled = true;
  try {
    await api('POST', '/admin/localmodels/llama-server/download');
    toast('Llama-server download started', 'info');
    loadLocalModels();
  } catch (err) {
    toast(err.message, 'error');
    localModelsDownloadServer.disabled = false;
  }
});

localModelsDownloadWhisper.addEventListener('click', async () => {
  localModelsDownloadWhisper.disabled = true;
  try {
    await api('POST', '/admin/localmodels/whisper-server/download');
    toast('Whisper-server download started', 'info');
    loadLocalModels();
  } catch (err) {
    toast(err.message, 'error');
    localModelsDownloadWhisper.disabled = false;
  }
});

localModelsDownloadPiper.addEventListener('click', async () => {
  localModelsDownloadPiper.disabled = true;
  try {
    await api('POST', '/admin/localmodels/piper/download');
    toast('Piper download started', 'info');
    loadLocalModels();
  } catch (err) {
    toast(err.message, 'error');
    localModelsDownloadPiper.disabled = false;
  }
});

// ── Piper voice catalog (languages / regional variants) ─────
const piperVoiceSelect      = $('#piper-voice-select');
const piperVoiceDownloadBtn = $('#piper-voice-download');
const piperVoiceStatus      = $('#piper-voice-status');
let piperVoicesLoaded = false;
let piperVoicePoll    = null;

async function loadPiperVoices(force = false) {
  if (!piperVoiceSelect || (piperVoicesLoaded && !force)) return;
  try {
    const voices = await api('GET', '/admin/localmodels/piper/voices');
    piperVoicesLoaded = true;
    piperVoiceList = voices;
    renderCaps();
    const prev = piperVoiceSelect.value;
    piperVoiceSelect.innerHTML = '<option value="">— Pick a voice to download —</option>';
    const groups = new Map();
    for (const v of voices) {
      const label = v.country ? `${v.lang_name} — ${v.country}` : (v.lang_name || v.language);
      if (!groups.has(label)) {
        const og = document.createElement('optgroup');
        og.label = label;
        groups.set(label, og);
        piperVoiceSelect.appendChild(og);
      }
      const o = document.createElement('option');
      o.value = v.key;
      const size  = v.size_bytes ? ` · ${fmtBytes(v.size_bytes)}` : '';
      const state = v.installed ? ' · installed'
                  : (v.download && v.download.status === 'downloading' ? ' · downloading…' : '');
      o.textContent = `${v.language} · ${v.speaker} (${v.quality})${size}${state}`;
      groups.get(label).appendChild(o);
    }
    if (prev) piperVoiceSelect.value = prev;
  } catch (e) {
    piperVoiceSelect.innerHTML = '<option value="">Voice catalog unavailable (offline?)</option>';
  }
}

if (piperVoiceDownloadBtn) {
  piperVoiceDownloadBtn.addEventListener('click', async () => {
    const key = piperVoiceSelect.value;
    if (!key) { toast('Pick a voice first', 'error'); return; }
    piperVoiceDownloadBtn.disabled = true;
    piperVoiceStatus.style.color = '';
    piperVoiceStatus.textContent = `Starting download of ${key}…`;
    try {
      await api('POST', '/admin/localmodels/piper/voices/download', { key });
      pollPiperVoice(key);
    } catch (e) {
      toast(e.message, 'error');
      piperVoiceStatus.textContent = '';
      piperVoiceDownloadBtn.disabled = false;
    }
  });
}

function pollPiperVoice(key) {
  clearTimeout(piperVoicePoll);
  piperVoicePoll = setTimeout(async () => {
    try {
      const voices = await api('GET', '/admin/localmodels/piper/voices');
      const v = voices.find(x => x.key === key);
      const dl = (v && v.download) || {};
      if (dl.status === 'downloading') {
        const pct = dl.total > 0 ? Math.min(100, Math.round(dl.downloaded / dl.total * 100)) : 0;
        piperVoiceStatus.textContent = `Downloading ${key}… ${pct}% (${fmtBytes(dl.downloaded || 0)} / ${fmtBytes(dl.total || 0)})`;
        pollPiperVoice(key);
        return;
      }
      piperVoiceDownloadBtn.disabled = false;
      if (dl.status === 'error') {
        piperVoiceStatus.textContent = `Error: ${dl.error}`;
        piperVoiceStatus.style.color = 'var(--danger)';
      } else {
        piperVoiceStatus.textContent = `${key} installed — pick it in Try it, or set it as the default voice above`;
        piperVoiceStatus.style.color = 'var(--success)';
        loadPiperVoices(true);
        loadLocalModels(); // refreshes piper_voices → Try it dropdown
      }
    } catch (_) {
      piperVoiceDownloadBtn.disabled = false;
    }
  }, 1000);
}

// ─────────────────────────────────────────────────────────────
//  Render
// ─────────────────────────────────────────────────────────────

function render() {
  // Providers table ----------------------------------------
  const ptb = $('#providers tbody');
  ptb.innerHTML = '';
  for (const p of providers) {
    const tags = (p.models || []).map(m => `<span class="tag">${modelLabel(m, kindOf(p, m))}</span>`).join(' ')
              || '<span class="muted small">none</span>';
    const keyNames = ['default', ...(p.keys || []).map(k => k.name)];
    const keys = keyNames.map(n => `<span class="tag">${n}</span>`).join(' ');
    const tr = document.createElement('tr');
    if (p.disabled) tr.classList.add('row-disabled');
    const disabledTag = p.disabled ? ' <span class="tag tag-disabled">Disabled</span>' : '';
    const builtinTag  = p.builtin ? ' <span class="tag">built-in</span>' : '';
    const shadowTag = p.prefix_shadowed_by
      ? `<div class="small muted">Taken by ${escHtml(p.prefix_shadowed_by)}: reachable only through an alias</div>`
      : '';
    const reloginBtn = p.type === 'chatgpt-codex'
      ? `<button class="btn-ghost" data-relogin="${p.name}">Re-login</button>`
      : '';
    // Built-in providers (local engine, audio sidecars) are synthesized from
    // [local_models] — there is nothing to edit, disable, or delete here.
    const actions = p.builtin
      ? `<button class="btn-ghost" data-goto-localmodels="1" title="This provider is managed by the built-in local engine">Configure in Local models</button>`
      : `<button class="btn-ghost" data-edit="${p.name}">Edit</button>
        ${reloginBtn}
        <button class="btn-ghost" data-toggle-prov="${p.name}" data-disabled="${p.disabled ? '1' : '0'}">${p.disabled ? 'Enable' : 'Disable'}</button>
        <button class="danger" data-name="${p.name}">Delete</button>`;
    tr.innerHTML = `
      <td><strong>${p.name}</strong>${builtinTag}${disabledTag}</td>
      <td><span class="tag">${p.type}</span></td>
      <td><code>${p.prefix || ''}</code>${shadowTag}</td>
      <td class="small muted">${p.builtin ? 'managed by the built-in engine' : (p.type === 'antigravity' ? (p.project_id ? (discoveredProjects.find(x => x.id === p.project_id)?.path || p.project_id) : 'Auto-detect') : p.base_url)}</td>
      <td>${p.builtin ? '<span class="muted small">—</span>' : keys}</td>
      <td>${tags}</td>
      <td>${actions}</td>`;
    ptb.appendChild(tr);
  }
  ptb.querySelectorAll('button[data-goto-localmodels]').forEach(btn => {
    btn.onclick = () => {
      activate('localmodels');
      if (typeof loadLocalModels === 'function') loadLocalModels();
    };
  });
  $('#providers-empty').hidden = providers.length > 0;
  $('#providers-count').textContent = providers.length;
  ptb.querySelectorAll('button[data-toggle-prov]').forEach(btn => {
    btn.onclick = async () => {
      const name = btn.dataset.toggleProv;
      const next = btn.dataset.disabled !== '1';
      try {
        await api('PATCH', '/admin/providers/' + encodeURIComponent(name), { disabled: next });
        await loadAll();
        toast(next ? 'Provider disabled' : 'Provider enabled', 'success');
      } catch (e) { toast(e.message, 'error'); }
    };
  });
  ptb.querySelectorAll('button[data-edit]').forEach(btn => {
    btn.onclick = () => {
      const p = providers.find(x => x.name === btn.dataset.edit);
      if (p) openEditDialog(p);
    };
  });
  ptb.querySelectorAll('button[data-relogin]').forEach(btn => {
    btn.onclick = async () => {
      const name = btn.dataset.relogin;
      btn.disabled = true;
      try {
        await api('POST', '/admin/auth/chatgpt/start', { provider: name });
        toast('Browser opened — complete login in the new tab', 'info');
        const deadline = Date.now() + 5 * 60 * 1000;
        while (Date.now() < deadline) {
          await new Promise(r => setTimeout(r, 1500));
          let st;
          try { st = await api('GET', '/admin/auth/chatgpt/status'); } catch { continue; }
          if (st.status === 'success') { toast('ChatGPT re-login OK', 'success'); break; }
          if (st.status === 'error')   { toast('Re-login failed: ' + (st.error || ''), 'error'); break; }
        }
      } catch (e) { toast(e.message, 'error'); }
      btn.disabled = false;
    };
  });
  ptb.querySelectorAll('button.danger').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Delete provider "' + btn.dataset.name + '" and all its keys?')) return;
      try {
        await api('DELETE', '/admin/providers/' + encodeURIComponent(btn.dataset.name));
        await loadAll();
        toast('Provider deleted', 'success');
      } catch (e) { toast(e.message, 'error'); }
    };
  });

  // Key form provider dropdown (builtins take no API keys) ---
  keyProviderSel.innerHTML = '';
  for (const p of providers) {
    if (p.builtin) continue;
    const o = document.createElement('option');
    o.value = p.name; o.textContent = p.name;
    keyProviderSel.appendChild(o);
  }

  // All keys table -----------------------------------------
  const ktb = $('#all-keys tbody');
  ktb.innerHTML = '';
  let keyCount = 0;
  for (const p of providers) {
    for (const k of (p.keys || [])) {
      keyCount++;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${p.name}</td>
        <td><strong>${k.name}</strong></td>
        <td><code>${k.api_key_ref}</code></td>
        <td><button class="danger" data-prov="${p.name}" data-key="${k.name}">Delete</button></td>`;
      ktb.appendChild(tr);
    }
  }
  $('#keys-empty').hidden = keyCount > 0;
  ktb.querySelectorAll('button.danger').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Delete key "' + btn.dataset.key + '" of provider "' + btn.dataset.prov + '"?')) return;
      try {
        await api('DELETE', `/admin/providers/${encodeURIComponent(btn.dataset.prov)}/keys/${encodeURIComponent(btn.dataset.key)}`);
        await loadAll();
        toast('Key deleted', 'success');
      } catch (e) { toast(e.message, 'error'); }
    };
  });

  // Aliases table ------------------------------------------
  const atb = $('#aliases tbody');
  atb.innerHTML = '';
  for (const a of aliases) {
    const tr = document.createElement('tr');
    if (a.disabled) tr.classList.add('row-disabled');
    const disabledTag = a.disabled ? ' <span class="tag tag-disabled">Disabled</span>' : '';
    tr.innerHTML = `
      <td><strong>${a.name}</strong>${a.kind === 'decision' ? ' <span class="tag">decision</span>' : ''}${disabledTag}</td>
      <td><span class="tag">${a.strategy || 'order'}</span></td>
      <td>${(a.targets || []).length} target(s)</td>
      <td>
        <button class="btn-ghost" data-toggle-alias="${a.name}" data-disabled="${a.disabled ? '1' : '0'}">${a.disabled ? 'Enable' : 'Disable'}</button>
        <button class="btn-ghost" data-explain="${a.name}">Explain</button>
        <button class="btn-ghost" data-edit="${a.name}">Edit</button>
        <button class="danger"    data-del="${a.name}">Delete</button>
      </td>`;
    atb.appendChild(tr);
  }
  $('#aliases-empty').hidden = aliases.length > 0;
  $('#aliases-count').textContent = aliases.length;
  atb.querySelectorAll('button[data-toggle-alias]').forEach(btn => {
    btn.onclick = async () => {
      const name = btn.dataset.toggleAlias;
      const next = btn.dataset.disabled !== '1';
      try {
        await api('PATCH', '/admin/aliases/' + encodeURIComponent(name), { disabled: next });
        await loadAll();
        toast(next ? 'Alias disabled' : 'Alias enabled', 'success');
      } catch (e) { toast(e.message, 'error'); }
    };
  });
  atb.querySelectorAll('button[data-explain]').forEach(b =>
    b.onclick = () => explainAlias(b.dataset.explain));
  atb.querySelectorAll('button[data-edit]').forEach(b =>
    b.onclick = () => editAlias(b.dataset.edit));
  atb.querySelectorAll('button[data-del]').forEach(b =>
    b.onclick = async () => {
      if (!confirm('Delete alias "' + b.dataset.del + '"?')) return;
      try {
        await api('DELETE', '/admin/aliases/' + encodeURIComponent(b.dataset.del));
        await loadAll();
        toast('Alias deleted', 'success');
      } catch (e) { toast(e.message, 'error'); }
    });

  // Help section examples ----------------------------------
  const baseURL = `${location.protocol}//${location.host}`;
  $('#help-base').textContent = `${baseURL}/v1`;
  $('#endpoint-addr').textContent = location.host;
  renderHelpExamples(baseURL);

  // Refresh the Try-it gallery
  renderTryIt();
}

// ─────────────────────────────────────────────────────────────
//  Loaders
// ─────────────────────────────────────────────────────────────

async function loadAll() {
  const [pl, al] = await Promise.all([
    fetch('/admin/providers').then(r => r.json()),
    fetch('/admin/aliases').then(r => r.json()).catch(() => []),
  ]);
  providers = (pl || []).map(p => ({
    name:        p.name,
    builtin:     !!p.builtin,
    type:        p.type,
    prefix:      p.prefix,
    base_url:    p.base_url,
    api_key_ref: p.api_key_ref,
    disabled:    !!p.disabled,
    models:      p.models || [],
    model_kinds: p.model_kinds || {},
    prefix_shadowed_by: p.prefix_shadowed_by || '',
    keys:        (p.keys || []).map(k => ({ name: k.name, api_key_ref: k.api_key_ref })),
    project_id:  p.project_id || '',
    models_dir:  p.models_dir || '',
    llama_server_path: p.llama_server_path || '',
    port:        p.port || 0,
    context_size: p.context_size || 0,
    ngpu_layers: p.ngpu_layers || 0,
    extra_args:  p.extra_args || [],
  }));
  await loadAntigravityProjects();
  aliases = (al || []).map(a => ({
    name:     a.name,
    strategy: a.strategy,
    kind:     a.kind || '',
    disabled: !!a.disabled,
    targets:  (a.targets || []).map(t => ({
      provider:          t.provider,
      key:               t.key,
      upstream_model:    t.upstream_model,
      order:             t.order,
      rpm:               t.rpm,
      max_output_tokens: t.max_output_tokens,
    })),
  }));
  render();
}

loadAll().then(() => loadReliability());
loadAudit();
loadAuditSessions();
loadLocalAuth();
loadLocalModels();
loadHealth();
loadUsage();
loadAbout().then(info => { if (info && !info.dev_build) lookupUpdate(); });

// ── About + updates ─────────────────────────────────────────
const UPDATE_BUSY = { checking: 'Checking for updates…', downloading: 'Downloading the update…', verifying: 'Verifying the download…', applying: 'Installing the update…', restarting: 'Restarting OperatorLM…' };
let aboutInfo = null;
let updatePolling = false;

async function loadAbout() {
  try {
    aboutInfo = await api('GET', '/admin/about');
  } catch (e) {
    $('#about-update-msg').textContent = 'Could not load build info: ' + e.message;
    return null;
  }
  const ver = aboutInfo.version || 'dev build';
  $('#about-version').textContent = ver;
  $('#about-platform').textContent = `${aboutInfo.os}/${aboutInfo.arch}`;
  $('#about-variant').textContent = aboutInfo.variant || '—';
  $('#about-go').textContent = aboutInfo.go_version;
  if (aboutInfo.releases_url) $('#about-releases').href = aboutInfo.releases_url;
  $('#sidebar-version').textContent = ver;
  if (!updatePolling) renderUpdate(aboutInfo.update);
  return aboutInfo;
}

function renderUpdate(st) {
  const msg = $('#about-update-msg');
  const check = $('#about-check');
  const install = $('#about-install');
  const current = (aboutInfo && aboutInfo.version) || '';
  const status = st ? st.status : 'disabled';
  check.disabled = false;
  install.hidden = true;
  $('#sidebar-version').classList.toggle('update-available', status === 'available');
  switch (status) {
    case 'disabled':
      msg.textContent = 'The updater is disabled in this build.';
      check.disabled = true;
      break;
    case 'devbuild':
      msg.textContent = 'This is a dev build with no embedded version, so self-update is disabled. Download a release to enable it.';
      check.disabled = true;
      break;
    case 'idle':
      msg.textContent = 'Not checked yet.';
      break;
    case 'available':
      msg.textContent = `Version ${st.latest} is available. You are running ${current}.`;
      install.textContent = `Update to ${st.latest}`;
      install.hidden = false;
      break;
    case 'uptodate':
      msg.textContent = `You are running the latest version (${current}).`;
      break;
    case 'error':
      msg.textContent = 'Update failed: ' + (st.error || 'unknown error');
      break;
    default:
      msg.textContent = UPDATE_BUSY[status] || status;
      check.disabled = true;
  }
}

async function lookupUpdate() {
  renderUpdate({ status: 'checking' });
  try {
    renderUpdate(await api('POST', '/admin/update/lookup'));
  } catch (e) {
    renderUpdate({ status: 'error', error: e.message });
  }
}

async function installUpdate() {
  const from = aboutInfo && aboutInfo.version;
  const target = $('#about-install').textContent.replace(/^Update to /, '');
  if (!confirm(`Install ${target} and restart OperatorLM? Requests in flight will be cut off.`)) return;
  updatePolling = true;
  renderUpdate({ status: 'downloading' });
  try {
    await api('POST', '/admin/update/check');
  } catch (e) {
    updatePolling = false;
    renderUpdate({ status: 'error', error: e.message });
    return;
  }
  const deadline = Date.now() + 3 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 1500));
    let st;
    try {
      st = await api('GET', '/admin/update/status');
    } catch (_) {
      renderUpdate({ status: 'restarting' });
      continue;
    }
    if (st.current && st.current !== from) {
      toast(`Updated to ${st.current}`, 'success');
      setTimeout(() => location.reload(), 800);
      return;
    }
    if (st.status === 'error' || st.status === 'uptodate') {
      updatePolling = false;
      renderUpdate(st);
      return;
    }
    renderUpdate(st);
  }
  updatePolling = false;
  $('#about-update-msg').textContent = 'OperatorLM did not come back after the update. Check ~/.operatorlm/operatorlm.log on the host.';
}

$('#about-check').addEventListener('click', lookupUpdate);
$('#about-install').addEventListener('click', installUpdate);
