(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const filterForm = $('#filter-form');
  const table = $('#account-rows');
  const selectAll = $('#select-all');
  const openButton = $('#open-editor');
  const dialog = $('#edit-dialog');
  const editor = $('#edit-form');
  const enterpriseInput = $('#enterprise-note');
  const personInput = $('#person-note');
  const personSelect = $('#person-select');
  const saveButton = $('#save-edit');
  const storageKey = 'gcj-user-star-demo-v1';
  const sample = {
    enterprises: {
      hl: {
        name: '华澜建设集团有限公司', master: 'GLODON-DEMO-HL', major: true, owner: '林顾问',
        star: 3,
        note: '统一使用企业报价模板，交付前由首响人复核。\n\n集团项目统一使用企业模板。周工的单子如预计不足三家，需要先沟通确认再交付。',
      },
      yq: {
        name: '远启工程咨询有限公司', master: 'GLODON-DEMO-YQ', major: false, owner: '赵顾问',
        star: 2, note: '市政项目交付时附税率和运费说明。',
      },
      jh: {
        name: '嘉禾市政工程有限公司', master: 'GLODON-DEMO-JH', major: false, owner: '',
        star: 0, note: '',
      },
    },
    accounts: [
      { id: 'hl-main', enterprise: 'hl', type: '主账号', login: 'GLODON-DEMO-HL', contact: '唐工', note: '', senders: [] },
      { id: 'hl-shared', enterprise: 'hl', type: '子账号', login: 'hl-cost@DEMO', contact: '造价组（共用）',
        note: '需求变更以询价单留言为准，交付后同步造价组。',
        senders: [
          { id: 'zhou', name: '周工', phone: '尾号 0173', note: '要求询回三家。预计不足时，交付前先确认可接受的家数。' },
          { id: 'xu', name: '许工', phone: '尾号 0268', note: '规格问题集中一次确认，报价须注明税率。' },
        ],
      },
      { id: 'hl-mep', enterprise: 'hl', type: '子账号', login: 'hl-mep@DEMO', contact: '陆工',
        note: '电气设备图纸变更后，以最新版本作为核价依据。', senders: [] },
      { id: 'hl-purchase', enterprise: 'hl', type: '子账号', login: 'hl-buy@DEMO', contact: '顾工', note: '', senders: [] },
      { id: 'yq-main', enterprise: 'yq', type: '主账号', login: 'GLODON-DEMO-YQ', contact: '韩工', note: '', senders: [] },
      { id: 'yq-cost', enterprise: 'yq', type: '子账号', login: 'yq-cost@DEMO', contact: '郑工', note: '', senders: [] },
      { id: 'jh-main', enterprise: 'jh', type: '主账号', login: 'GLODON-DEMO-JH', contact: '石工', note: '', senders: [] },
    ],
    history: [],
  };
  const accountService = {
    'hl-main': { specialist: '沈专员' },
    'hl-shared': { specialist: '沈专员' },
    'hl-mep': { specialist: '陶专员' },
    'hl-purchase': { specialist: '沈专员', disabled: true },
    'yq-main': { specialist: '韩专员' },
  };

  let data = readData();
  let selected = new Set(['hl-shared']);
  let visible = [];
  let filters = {};
  let draft = null;
  let returnFocus = null;

  function readData() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.enterprises && Array.isArray(saved.accounts) && Array.isArray(saved.history)) return saved;
    } catch {
      // A local file can run even when the browser disables storage.
    }
    return structuredClone(sample);
  }

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  function migrateSavedData() {
    let migrated = false;
    for (const [id, enterprise] of Object.entries(data.enterprises)) {
      if (Object.hasOwn(enterprise, 'legacy')) {
        const previous = (enterprise.legacy ?? '').trim();
        if (previous && !enterprise.note.split('\n\n').includes(previous)) {
          enterprise.note = [enterprise.note, previous].filter(Boolean).join('\n\n');
        }
        delete enterprise.legacy;
        migrated = true;
      }
      if (!Object.hasOwn(enterprise, 'star')) {
        const main = data.accounts.find(account => account.enterprise === id && account.login === enterprise.master);
        enterprise.star = main?.star ?? 0;
        migrated = true;
      }
    }
    for (const account of data.accounts) {
      if (Object.hasOwn(account, 'star')) {
        delete account.star;
        migrated = true;
      }
    }
    if (migrated) persist();
  }

  function escape(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function matches(account) {
    const enterprise = data.enterprises[account.enterprise];
    const includes = (value, key) => value.toLowerCase().includes(filters[key] || '');
    return includes(enterprise.master, 'enterprise') && includes(enterprise.name, 'company') &&
      includes(account.login, 'login') && includes(account.contact, 'contact') &&
      (!filters.major || (filters.major === 'yes') === enterprise.major) &&
      (!filters.star || Number(filters.star) === enterprise.star) &&
      (filters.notes === 'company' ? Boolean(enterprise.note) :
        filters.notes !== 'person' || Boolean(account.note || account.senders.some(sender => sender.note)));
  }

  function noteLine(accountId, kind, label, text) {
    return `<button type="button" class="note-line" data-edit="${accountId}" data-note="${kind}"><span class="note-kind">${label}</span><span class="note-preview">${escape(text)}</span></button>`;
  }

  function notesFor(account, enterprise) {
    const lines = [];
    if (enterprise.note) lines.push(noteLine(account.id, 'enterprise', '企业', enterprise.note));
    const senders = account.senders.filter(sender => sender.note);
    const total = senders.length + Number(Boolean(account.note));
    if (total) {
      const details = [account.note && '账号', senders.length && `${senders.length} 名发单人`].filter(Boolean).join('、');
      lines.push(noteLine(account.id, 'person', '询价人', `${total} 条 · ${details}`));
    }
    return lines.join('') || '<span class="secondary-text">—</span>';
  }

  function renderTable() {
    visible = data.accounts.filter(matches);
    selected = new Set(visible.filter(account => selected.has(account.id)).map(account => account.id));
    table.innerHTML = visible.map(account => {
      const enterprise = data.enterprises[account.enterprise];
      const service = accountService[account.id];
      const star = enterprise.star
        ? `<span class="star-value" aria-label="${enterprise.star} 星">${'★'.repeat(enterprise.star)}</span>`
        : '<span class="secondary-text">未标记</span>';
      return `<tr>
        <td><input type="checkbox" data-account="${account.id}" aria-label="选择 ${escape(account.login)}"></td>
        <td><span class="company-name">${escape(enterprise.name)}</span></td>
        <td><span class="account-name">${escape(enterprise.master)}</span></td>
        <td><span class="account-type">${account.type}</span></td>
        <td><span class="account-name">${escape(account.login)}</span></td>
        <td>${escape(account.contact)}</td>
        <td class="note-cell">${notesFor(account, enterprise)}</td>
        <td>${star}</td>
        <td>${enterprise.major ? '<span class="major-yes">是</span>' : '否'}</td>
        <td>${escape(enterprise.owner || '—')}</td>
        <td>${escape(service?.specialist || '—')}</td>
        <td>${service?.disabled ? '<span class="disabled-yes">是</span>' : '否'}</td>
      </tr>`;
    }).join('') || '<tr class="empty-row"><td colspan="12">没有符合条件的账号</td></tr>';
    $('#row-count').textContent = `共 ${visible.length} 条`;
    syncSelection();
  }

  function setStatus(message = '', isError = false) {
    const status = $('#page-status');
    status.hidden = !message;
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function syncSelection() {
    for (const checkbox of table.querySelectorAll('[data-account]')) {
      checkbox.checked = selected.has(checkbox.dataset.account);
      checkbox.closest('tr').classList.toggle('is-selected', checkbox.checked);
    }
    selectAll.checked = visible.length > 0 && selected.size === visible.length;
    selectAll.indeterminate = selected.size > 0 && selected.size < visible.length;
    selectAll.disabled = !visible.length;
    openButton.disabled = !selected.size;
    $('#selection-label').textContent = selected.size ? `已选 ${selected.size} 个账号` : '';
  }

  function selectedStar() {
    return Number(editor.querySelector('[name="star"]:checked')?.value || 0);
  }

  function targetName(target) {
    return draft.account.senders.find(sender => sender.id === target)?.name || draft.account.login;
  }

  function noteChanges() {
    const changes = [];
    const enterpriseNote = enterpriseInput.value.trim();
    if (enterpriseNote !== draft.enterprise.note) {
      changes.push({ object: draft.enterprise, key: 'note', value: enterpriseNote, label: '企业级备注', target: draft.enterprise.name });
    }
    const star = selectedStar();
    if (star !== draft.enterprise.star) {
      changes.push({ object: draft.enterprise, key: 'star', value: star, label: '用户星级', target: draft.enterprise.name });
    }
    if (!draft.account) return changes;
    const account = draft.account;
    const targets = [['account', account], ...account.senders.map(sender => [sender.id, sender])];
    for (const [id, object] of targets) {
      const value = draft.personNotes.get(id).trim();
      if (value !== object.note) {
        changes.push({ object, key: 'note', value, label: '询价人级备注', target: targetName(id) });
      }
    }
    return changes;
  }

  function syncEditor() {
    $('#enterprise-note-count').textContent = `${enterpriseInput.value.length} / ${enterpriseInput.maxLength}`;
    $('#person-note-count').textContent = `${personInput.value.length} / ${personInput.maxLength}`;
    const changes = noteChanges();
    saveButton.disabled = !changes.length;
    const labels = Array.from(new Set(changes.map(change => change.label)));
    $('#save-summary').textContent = labels.length ? `待保存：${labels.join('、')}` : '';
  }

  function showTarget() {
    const personMode = editor.elements['person-scope'].value === 'person';
    const targetId = personMode ? personSelect.value : 'account';
    draft.targetId = targetId;
    $('#person-picker').hidden = !personMode;
    $('#person-scope-note').textContent = personMode
      ? `仅适用于 ${targetName(targetId)} 的询价单`
      : `适用于登录账号 ${draft.account.login}`;
    personInput.value = draft.personNotes.get(targetId);
    syncEditor();
  }

  function openEditor(focusSection, trigger) {
    const accounts = data.accounts.filter(account => selected.has(account.id));
    if (!accounts.length) return;
    const enterpriseId = accounts[0].enterprise;
    if (accounts.some(account => account.enterprise !== enterpriseId)) {
      setStatus('请选择同一家企业下的账号，或只勾选一个账号。', true);
      return;
    }
    const account = accounts.length === 1 ? accounts[0] : null;
    const enterprise = data.enterprises[enterpriseId];
    draft = { enterpriseId, enterprise, account };
    editor.reset();
    $('#edit-enterprise').textContent = `${enterprise.name} · ${enterprise.master}`;
    $('#edit-login').textContent = account ? `${account.login} · ${account.type}` : `已选 ${accounts.length} 个同企业账号`;
    $('#person-section').hidden = !account;
    $('#person-section').disabled = !account;
    editor.elements.star.value = enterprise.star || '';
    const scope = '对本企业全部账号生效';
    $('#star-scope').textContent = enterprise.star ? scope : `当前未标记 · ${scope}`;
    enterpriseInput.value = enterprise.note;
    if (account) {
      $('#specific-person').disabled = !account.senders.length;
      personSelect.replaceChildren(...account.senders.map(sender => new Option(`${sender.name} · ${sender.phone}`, sender.id)));
      draft.personNotes = new Map([['account', account.note], ...account.senders.map(sender => [sender.id, sender.note])]);
      if (focusSection === 'person' && !account.note && account.senders.length) editor.elements['person-scope'].value = 'person';
      showTarget();
    } else {
      syncEditor();
    }
    setStatus();
    returnFocus = trigger;
    dialog.showModal();
    if (focusSection === 'person' && account) personInput.focus();
    else enterpriseInput.focus({ preventScroll: true });
  }

  function recordValue(label, value) {
    if (label === '用户星级') return value ? `${value} 星` : '未标记';
    return value || '空';
  }

  function saveDraft(event) {
    event.preventDefault();
    const changes = noteChanges();
    if (!changes.length) return;
    for (const change of changes) {
      data.history.unshift({
        enterprise: draft.enterpriseId,
        account: change.label === '询价人级备注' ? draft.account.id : '',
        label: change.label, target: change.target, time: Date.now(),
        before: recordValue(change.label, change.object[change.key]),
        after: recordValue(change.label, change.value),
      });
      change.object[change.key] = change.value;
    }
    const stored = persist();
    dialog.close();
    renderTable();
    setStatus(stored ? '已保存' : '已更新当前页面，浏览器存储不可用。');
  }

  filterForm.addEventListener('submit', event => {
    event.preventDefault();
    filters = Object.fromEntries(Array.from(new FormData(filterForm), ([key, value]) => [key, value.trim().toLowerCase()]));
    setStatus();
    renderTable();
  });
  filterForm.addEventListener('reset', () => {
    filters = {};
    setStatus();
    renderTable();
  });
  $('#toggle-filters').addEventListener('click', event => {
    const extra = $('#extra-filters');
    extra.hidden = !extra.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!extra.hidden));
  });
  selectAll.addEventListener('change', () => {
    selected = new Set(selectAll.checked ? visible.map(account => account.id) : []);
    setStatus();
    syncSelection();
  });
  table.addEventListener('change', event => {
    const checkbox = event.target.closest('[data-account]');
    if (!checkbox) return;
    if (checkbox.checked) selected.add(checkbox.dataset.account);
    else selected.delete(checkbox.dataset.account);
    setStatus();
    syncSelection();
  });
  table.addEventListener('click', event => {
    const button = event.target.closest('[data-edit]');
    if (!button) return;
    selected = new Set([button.dataset.edit]);
    syncSelection();
    openEditor(button.dataset.note, button);
  });
  openButton.addEventListener('click', () => openEditor('enterprise', openButton));
  $('#close-editor').addEventListener('click', () => dialog.close());
  $('#cancel-edit').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    draft = null;
    if (returnFocus?.isConnected) returnFocus.focus();
    else if (!openButton.disabled) openButton.focus();
  });
  editor.addEventListener('input', event => {
    if (event.target === personInput) draft.personNotes.set(draft.targetId, personInput.value);
    syncEditor();
  });
  editor.addEventListener('change', event => {
    if (event.target.name === 'person-scope' || event.target === personSelect) showTarget();
  });
  editor.addEventListener('submit', saveDraft);
  migrateSavedData();
  renderTable();
})();
