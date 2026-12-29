/**
 * Lost-phone drill — Browser UI controller
 *
 * Connects the offline web page to the recovery engine (LostPhoneDrill.engine).
 * Stores account recovery metadata only in localStorage, never secrets.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'lost-phone-drill.accounts.v1';
  const { METHOD_TYPES, LOCATIONS, runDrill } = window.LostPhoneDrill.engine;
  const { getSampleAccounts } = window.LostPhoneDrill.sampleData;

  let accounts = loadAccounts();
  let drillActive = false;

  const accountsListEl = document.getElementById('accounts-list');
  const accountCountEl = document.getElementById('account-count');
  const drillResultsEl = document.getElementById('drill-results');
  const addAccountForm = document.getElementById('add-account-form');
  const newAccountInput = document.getElementById('new-account-name');
  const btnDrill = document.getElementById('btn-drill');
  const btnSample = document.getElementById('btn-sample');
  const btnClear = document.getElementById('btn-clear');
  const btnResetDrill = document.getElementById('btn-reset-drill');

  function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function loadAccounts() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveAccounts() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
    } catch {
      // Ignore storage quota or private-mode errors gracefully.
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function accountNameById(id) {
    const found = accounts.find((a) => a.id === id);
    return found ? found.name : 'Unknown account';
  }

  function describeMethod(method) {
    const typeLabel = (METHOD_TYPES[method.type] && METHOD_TYPES[method.type].label) || method.type;
    if (method.type === 'recovery_email') {
      return `${typeLabel} -> ${accountNameById(method.targetAccountId)}`;
    }
    const locLabel = (LOCATIONS[method.location] && LOCATIONS[method.location].label) || method.location;
    const base = `${typeLabel} on ${locLabel}`;
    return method.note ? `${base} (${method.note})` : base;
  }

  function renderAccounts() {
    accountsListEl.innerHTML = '';
    const count = accounts.length;
    accountCountEl.textContent = count === 1 ? '1 account' : `${count} accounts`;

    if (count === 0) {
      accountsListEl.appendChild(
        el(
          'div',
          'empty-state',
          'No accounts listed yet. Add your first account above, or click "Load sample accounts" to try a ready-made example.'
        )
      );
      return;
    }

    for (const acc of accounts) {
      const card = el('div', 'account-card');

      const header = el('div', 'account-card-header');
      header.appendChild(el('span', 'account-name', acc.name));

      const removeAccBtn = el('button', 'btn btn-ghost btn-sm', 'Remove');
      removeAccBtn.type = 'button';
      removeAccBtn.addEventListener('click', () => {
        accounts = accounts.filter((a) => a.id !== acc.id);
        saveAccounts();
        renderAll();
      });
      header.appendChild(removeAccBtn);
      card.appendChild(header);

      const methodList = el('ul', 'method-list');
      if (!acc.methods || acc.methods.length === 0) {
        const emptyItem = el('li', 'muted', 'No recovery methods listed yet.');
        methodList.appendChild(emptyItem);
      } else {
        for (const method of acc.methods) {
          const li = el('li', 'method-item');
          li.appendChild(el('span', '', describeMethod(method)));

          const removeMethodBtn = el('button', 'btn btn-ghost btn-sm', 'Remove');
          removeMethodBtn.type = 'button';
          removeMethodBtn.addEventListener('click', () => {
            acc.methods = acc.methods.filter((m) => m.id !== method.id);
            saveAccounts();
            renderAll();
          });
          li.appendChild(removeMethodBtn);
          methodList.appendChild(li);
        }
      }
      card.appendChild(methodList);

      // Inline form to add a recovery method
      const methodForm = el('form', 'add-method-form');

      const typeSelect = document.createElement('select');
      typeSelect.setAttribute('aria-label', `Recovery method type for ${acc.name}`);
      for (const info of Object.values(METHOD_TYPES)) {
        const opt = document.createElement('option');
        opt.value = info.id;
        opt.textContent = info.label;
        typeSelect.appendChild(opt);
      }

      const targetSelect = document.createElement('select');
      targetSelect.setAttribute('aria-label', `Where recovery method lives for ${acc.name}`);

      function populateSecondSelect() {
        targetSelect.innerHTML = '';
        if (typeSelect.value === 'recovery_email') {
          const otherAccounts = accounts.filter((a) => a.id !== acc.id);
          if (otherAccounts.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'Add another account first';
            targetSelect.appendChild(opt);
          } else {
            for (const other of otherAccounts) {
              const opt = document.createElement('option');
              opt.value = other.id;
              opt.textContent = `Account: ${other.name}`;
              targetSelect.appendChild(opt);
            }
          }
        } else {
          for (const loc of Object.values(LOCATIONS)) {
            const opt = document.createElement('option');
            opt.value = loc.id;
            opt.textContent = loc.label;
            targetSelect.appendChild(opt);
          }
        }
      }

      typeSelect.addEventListener('change', populateSecondSelect);
      populateSecondSelect();

      const noteRow = el('div', 'note-row');
      const noteInput = document.createElement('input');
      noteInput.type = 'text';
      noteInput.placeholder = 'Optional note, e.g. desk drawer (no secrets)';
      noteInput.autocomplete = 'off';

      const addBtn = el('button', 'btn btn-secondary btn-sm', 'Add method');
      addBtn.type = 'submit';

      noteRow.appendChild(noteInput);
      noteRow.appendChild(addBtn);

      methodForm.appendChild(typeSelect);
      methodForm.appendChild(targetSelect);
      methodForm.appendChild(noteRow);

      methodForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const type = typeSelect.value;
        const note = noteInput.value.trim();

        if (type === 'recovery_email') {
          if (!targetSelect.value) return;
          acc.methods.push({
            id: makeId('m'),
            type,
            targetAccountId: targetSelect.value,
            ...(note ? { note } : {}),
          });
        } else {
          acc.methods.push({
            id: makeId('m'),
            type,
            location: targetSelect.value,
            ...(note ? { note } : {}),
          });
        }

        saveAccounts();
        renderAll();
      });

      card.appendChild(methodForm);
      accountsListEl.appendChild(card);
    }
  }

  function renderDrillResults() {
    drillResultsEl.innerHTML = '';
    btnResetDrill.hidden = !drillActive;

    if (!drillActive) {
      drillResultsEl.appendChild(
        el(
          'div',
          'empty-state',
          'Press "Lose my phone" to see which accounts you could still reach, which would lock you out, and what to fix first.'
        )
      );
      return;
    }

    if (accounts.length === 0) {
      drillResultsEl.appendChild(
        el('div', 'empty-state', 'Add at least one account (or load the sample accounts) to run the drill.')
      );
      return;
    }

    const result = runDrill(accounts, { lostLocations: ['phone'] });

    // Summary counts
    const summaryBar = el('div', 'summary-bar');
    const lockedStat = el('div', 'summary-stat summary-locked');
    lockedStat.appendChild(el('strong', '', String(result.locked.length)));
    lockedStat.appendChild(
      el('span', '', result.locked.length === 1 ? 'Account locked out' : 'Accounts locked out')
    );

    const reachableStat = el('div', 'summary-stat summary-reachable');
    reachableStat.appendChild(el('strong', '', String(result.reachable.length)));
    reachableStat.appendChild(
      el('span', '', result.reachable.length === 1 ? 'Account reachable' : 'Accounts reachable')
    );

    summaryBar.appendChild(lockedStat);
    summaryBar.appendChild(reachableStat);
    drillResultsEl.appendChild(summaryBar);

    // Fix-first section
    const fixSection = el('div', 'result-section');
    fixSection.appendChild(el('h3', '', 'Fix first'));
    if (result.fixes.length === 0) {
      fixSection.appendChild(
        el('div', 'empty-state', 'Nothing to fix — every account stays reachable without your phone.')
      );
    } else {
      const fixList = el('ol', 'fix-list');
      result.fixes.forEach((fix, index) => {
        const item = el('li', index === 0 ? 'fix-item top-fix' : 'fix-item');
        const header = el('div', 'fix-header');
        header.appendChild(el('span', 'fix-action', `#${index + 1} ${fix.action}`));

        const badges = el('div', '');
        const impactText =
          fix.rescuedCount === 1 ? 'Rescues 1 account' : `Rescues ${fix.rescuedCount} accounts`;
        badges.appendChild(el('span', 'badge badge-impact', impactText));
        if (fix.breaksCycle) {
          badges.appendChild(document.createTextNode(' '));
          badges.appendChild(el('span', 'badge badge-cycle', 'Breaks circle'));
        }
        header.appendChild(badges);
        item.appendChild(header);

        item.appendChild(
          el('div', 'fix-rescued', `Unlocks: ${fix.rescuedAccountNames.join(', ')}`)
        );
        fixList.appendChild(item);
      });
      fixSection.appendChild(fixList);
    }
    drillResultsEl.appendChild(fixSection);

    // Locked-out accounts
    const lockedSection = el('div', 'result-section');
    lockedSection.appendChild(el('h3', '', `Locked out (${result.locked.length})`));
    if (result.locked.length === 0) {
      lockedSection.appendChild(el('p', 'muted', 'None.'));
    } else {
      const list = el('ul', 'status-list');
      for (const entry of result.locked) {
        const card = el('li', 'status-card locked');
        const title = el('div', 'status-card-title');
        title.appendChild(el('span', '', entry.account.name));
        if (entry.hasCycle) {
          title.appendChild(el('span', 'badge badge-cycle', 'Circle'));
        }
        card.appendChild(title);

        const chain = el('ul', 'reason-chain');
        for (const reason of entry.reasons) {
          chain.appendChild(el('li', '', reason));
        }
        card.appendChild(chain);
        list.appendChild(card);
      }
      lockedSection.appendChild(list);
    }
    drillResultsEl.appendChild(lockedSection);

    // Reachable accounts
    const reachableSection = el('div', 'result-section');
    reachableSection.appendChild(el('h3', '', `Still reachable (${result.reachable.length})`));
    if (result.reachable.length === 0) {
      reachableSection.appendChild(el('p', 'muted', 'None.'));
    } else {
      const list = el('ul', 'status-list');
      for (const entry of result.reachable) {
        const card = el('li', 'status-card reachable');
        const title = el('div', 'status-card-title');
        title.appendChild(el('span', '', entry.account.name));
        card.appendChild(title);

        const chain = el('ul', 'reason-chain');
        for (const step of entry.path) {
          chain.appendChild(el('li', '', step));
        }
        card.appendChild(chain);
        list.appendChild(card);
      }
      reachableSection.appendChild(list);
    }
    drillResultsEl.appendChild(reachableSection);
  }

  function renderAll() {
    renderAccounts();
    renderDrillResults();
  }

  addAccountForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = newAccountInput.value.trim();
    if (!name) return;
    accounts.push({
      id: makeId('acc'),
      name,
      methods: [],
    });
    newAccountInput.value = '';
    saveAccounts();
    renderAll();
  });

  btnDrill.addEventListener('click', () => {
    drillActive = true;
    renderDrillResults();
  });

  btnResetDrill.addEventListener('click', () => {
    drillActive = false;
    renderDrillResults();
  });

  btnSample.addEventListener('click', () => {
    // The sample replaces the saved list, so never do that without asking.
    if (accounts.length > 0 && !window.confirm('Replace your list with the sample accounts?')) return;
    accounts = getSampleAccounts();
    saveAccounts();
    renderAll();
  });

  btnClear.addEventListener('click', () => {
    if (accounts.length === 0 && !window.localStorage.getItem(STORAGE_KEY)) return;
    const confirmed = window.confirm('Delete all accounts from this browser?');
    if (!confirmed) return;
    accounts = [];
    drillActive = false;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    renderAll();
  });

  renderAll();
})();
