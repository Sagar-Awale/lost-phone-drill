/**
 * Lost-phone drill — Recovery Engine
 *
 * Pure logic, independent of the DOM. Evaluates which accounts remain
 * reachable when a device/location (by default: 'phone') is lost, explains
 * why each locked account is unreachable (including chains and circles),
 * and ranks fixes by how many locked accounts each fix rescues.
 *
 * Dual-mode export: works in Node (module.exports) and offline in browsers
 * via <script src="src/engine.js"> (window.LostPhoneDrill.engine).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof root !== 'undefined') {
    root.LostPhoneDrill = root.LostPhoneDrill || {};
    root.LostPhoneDrill.engine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const METHOD_TYPES = {
    authenticator: { id: 'authenticator', label: 'Authenticator app' },
    sms: { id: 'sms', label: 'Text messages (SMS)' },
    passkey: { id: 'passkey', label: 'Passkey' },
    backup_codes: { id: 'backup_codes', label: 'Backup codes' },
    recovery_email: { id: 'recovery_email', label: 'Recovery email' },
    signed_in_device: { id: 'signed_in_device', label: 'Another signed-in device' },
  };

  const LOCATIONS = {
    phone: { id: 'phone', label: 'This phone' },
    paper: { id: 'paper', label: 'Printed on paper / safe' },
    laptop: { id: 'laptop', label: 'Laptop / desktop' },
    security_key: { id: 'security_key', label: 'Hardware security key' },
    other_device: { id: 'other_device', label: 'Another device' },
    trusted_person: { id: 'trusted_person', label: 'Trusted person' },
  };

  function methodLabel(type) {
    return (METHOD_TYPES[type] && METHOD_TYPES[type].label) || type;
  }

  function locationLabel(location) {
    return (LOCATIONS[location] && LOCATIONS[location].label) || location;
  }

  function formatDirectMethod(method) {
    const base = `${methodLabel(method.type)} (${locationLabel(method.location)})`;
    return method.note ? `${base} — ${method.note}` : base;
  }

  /**
   * Computes which accounts are reachable when `lostLocations` are unavailable.
   * Returns a Map of accountId -> { account, path: string[] }.
   */
  function computeReachable(accounts, lostSet) {
    const byId = new Map();
    for (const acc of accounts) {
      byId.set(acc.id, acc);
    }

    // Reverse index: targetAccountId -> list of accounts that can recover via it.
    const dependents = new Map();
    for (const acc of accounts) {
      for (const m of acc.methods || []) {
        if (m.type === 'recovery_email' && m.targetAccountId) {
          if (!dependents.has(m.targetAccountId)) {
            dependents.set(m.targetAccountId, []);
          }
          dependents.get(m.targetAccountId).push({ account: acc, method: m });
        }
      }
    }

    const reachable = new Map();
    const queue = [];

    // 1. Base case: accounts with at least one surviving non-email method.
    for (const acc of accounts) {
      const surviving = (acc.methods || []).find(
        (m) => m.type !== 'recovery_email' && m.location && !lostSet.has(m.location)
      );
      if (surviving) {
        reachable.set(acc.id, {
          account: acc,
          path: [formatDirectMethod(surviving)],
        });
        queue.push(acc.id);
      }
    }

    // 2. BFS fixed point: propagate reachability along recovery_email edges.
    let head = 0;
    while (head < queue.length) {
      const currentId = queue[head++];
      const currentEntry = reachable.get(currentId);
      const currentName = currentEntry.account.name;
      const incoming = dependents.get(currentId) || [];

      for (const { account: depAcc } of incoming) {
        if (reachable.has(depAcc.id)) continue;
        reachable.set(depAcc.id, {
          account: depAcc,
          path: [
            `Recovery email via ${currentName}`,
            ...currentEntry.path.map((step, idx) =>
              idx === 0 ? `${currentName}: ${step}` : step
            ),
          ],
        });
        queue.push(depAcc.id);
      }
    }

    return reachable;
  }

  /**
   * Traces why a locked account cannot be reached, producing a short chain of
   * reasons and detecting circular dependencies.
   */
  function explainLocked(account, byId, lostSet) {
    const methods = account.methods || [];
    if (methods.length === 0) {
      return {
        reasons: ['No recovery methods listed'],
        hasCycle: false,
        cycleAccounts: [],
      };
    }

    const reasons = [];
    let hasCycle = false;
    let cycleAccounts = [];

    function trace(current, stackIds, stackNames, prefix) {
      const curMethods = current.methods || [];
      if (curMethods.length === 0) {
        reasons.push(`${prefix}No recovery methods listed`);
        return;
      }

      const lostDirect = curMethods.filter(
        (m) => m.type !== 'recovery_email' && lostSet.has(m.location)
      );
      const emailMethods = curMethods.filter((m) => m.type === 'recovery_email');

      for (const m of lostDirect) {
        reasons.push(
          `${prefix}${methodLabel(m.type)} lives on ${locationLabel(m.location).toLowerCase()}`
        );
      }

      for (const m of emailMethods) {
        const target = byId.get(m.targetAccountId);
        if (!target) {
          reasons.push(`${prefix}Recovery email points to an account not in your list`);
          continue;
        }

        const cycleIdx = stackIds.indexOf(target.id);
        if (cycleIdx !== -1) {
          hasCycle = true;
          const loopNames = [...stackNames.slice(cycleIdx), target.name];
          if (cycleAccounts.length === 0) {
            cycleAccounts = stackNames.slice(cycleIdx);
          }
          reasons.push(
            `${prefix}Recovery email depends on ${target.name} (circle: ${loopNames.join(' -> ')})`
          );
          continue;
        }

        reasons.push(`${prefix}Recovery email depends on ${target.name}`);
        trace(
          target,
          [...stackIds, target.id],
          [...stackNames, target.name],
          `${target.name}: `
        );
      }
    }

    trace(account, [account.id], [account.name], '');

    // Deduplicate identical reason lines while preserving order.
    const uniqueReasons = Array.from(new Set(reasons));
    return {
      reasons: uniqueReasons,
      hasCycle,
      cycleAccounts,
    };
  }

  /**
   * Simulates fixing each locked account (by adding printed backup codes) and
   * orders candidate fixes by how many locked accounts each fix would rescue.
   */
  function computeFixFirst(accounts, lockedEntries, lostSet) {
    if (lockedEntries.length === 0) return [];

    const lockedIdSet = new Set(lockedEntries.map((entry) => entry.account.id));
    const lockedById = new Map(lockedEntries.map((entry) => [entry.account.id, entry]));

    const fixes = lockedEntries.map((entry) => {
      const target = entry.account;
      const simulatedAccounts = accounts.map((acc) => {
        if (acc.id !== target.id) return acc;
        return {
          ...acc,
          methods: [
            ...(acc.methods || []),
            { id: '__simulated_fix__', type: 'backup_codes', location: 'paper' },
          ],
        };
      });

      const afterReachable = computeReachable(simulatedAccounts, lostSet);
      const rescuedAccounts = accounts.filter(
        (acc) => lockedIdSet.has(acc.id) && afterReachable.has(acc.id)
      );

      return {
        targetAccountId: target.id,
        targetAccountName: target.name,
        action: `Print the backup codes for ${target.name}`,
        rescuedCount: rescuedAccounts.length,
        rescuedAccountIds: rescuedAccounts.map((a) => a.id),
        rescuedAccountNames: rescuedAccounts.map((a) => a.name),
        breaksCycle: Boolean(lockedById.get(target.id).hasCycle),
      };
    });

    fixes.sort((a, b) => {
      if (b.rescuedCount !== a.rescuedCount) return b.rescuedCount - a.rescuedCount;
      if (a.breaksCycle !== b.breaksCycle) return a.breaksCycle ? -1 : 1;
      return a.targetAccountName.localeCompare(b.targetAccountName);
    });

    return fixes;
  }

  /**
   * Runs the lost-phone drill on a list of accounts.
   * @param {Array} accounts
   * @param {{ lostLocations?: string[] }} [options]
   */
  function runDrill(accounts, options) {
    const safeAccounts = Array.isArray(accounts) ? accounts : [];
    const lostLocations =
      options && Array.isArray(options.lostLocations) && options.lostLocations.length > 0
        ? options.lostLocations
        : ['phone'];
    const lostSet = new Set(lostLocations);

    const byId = new Map(safeAccounts.map((a) => [a.id, a]));
    const reachableMap = computeReachable(safeAccounts, lostSet);

    const reachable = [];
    const locked = [];

    for (const acc of safeAccounts) {
      if (reachableMap.has(acc.id)) {
        reachable.push(reachableMap.get(acc.id));
      } else {
        const explanation = explainLocked(acc, byId, lostSet);
        locked.push({
          account: acc,
          reasons: explanation.reasons,
          hasCycle: explanation.hasCycle,
          cycleAccounts: explanation.cycleAccounts,
        });
      }
    }

    const fixes = computeFixFirst(safeAccounts, locked, lostSet);

    return {
      lostLocations,
      reachable,
      locked,
      fixes,
    };
  }

  return {
    METHOD_TYPES,
    LOCATIONS,
    runDrill,
  };
});
