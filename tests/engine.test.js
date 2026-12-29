const test = require('node:test');
const assert = require('node:assert/strict');

const { runDrill } = require('../src/engine.js');
const { getSampleAccounts } = require('../src/sample-data.js');

test('everything on one phone locks out every account', () => {
  const accounts = [
    {
      id: 'email',
      name: 'Email',
      methods: [{ id: 'm1', type: 'authenticator', location: 'phone' }],
    },
    {
      id: 'bank',
      name: 'Bank',
      methods: [{ id: 'm2', type: 'sms', location: 'phone' }],
    },
    {
      id: 'cloud',
      name: 'Cloud',
      methods: [{ id: 'm3', type: 'passkey', location: 'phone' }],
    },
  ];

  const result = runDrill(accounts);

  assert.equal(result.reachable.length, 0);
  assert.equal(result.locked.length, 3);
  for (const entry of result.locked) {
    assert.equal(entry.hasCycle, false);
    assert.ok(
      entry.reasons.some((r) => r.includes('this phone')),
      `Expected phone reason for ${entry.account.name}, got: ${entry.reasons.join('; ')}`
    );
  }
});

test('a chain through email propagates lockout and explains the chain', () => {
  const accounts = [
    {
      id: 'email',
      name: 'Primary Email',
      methods: [{ id: 'm1', type: 'authenticator', location: 'phone' }],
    },
    {
      id: 'bank',
      name: 'Bank',
      methods: [
        { id: 'm2', type: 'sms', location: 'phone' },
        { id: 'm3', type: 'recovery_email', targetAccountId: 'email' },
      ],
    },
  ];

  const result = runDrill(accounts);

  assert.equal(result.reachable.length, 0);
  assert.deepEqual(
    result.locked.map((e) => e.account.id),
    ['email', 'bank']
  );

  const bankEntry = result.locked.find((e) => e.account.id === 'bank');
  assert.equal(bankEntry.hasCycle, false);
  assert.ok(
    bankEntry.reasons.some((r) => r.includes('Recovery email depends on Primary Email')),
    `Expected chain step through Primary Email, got: ${bankEntry.reasons.join('; ')}`
  );
  assert.ok(
    bankEntry.reasons.some((r) => r.includes('Primary Email: Authenticator app lives on this phone')),
    `Expected root phone reason in chain, got: ${bankEntry.reasons.join('; ')}`
  );
});

test('a circle of two accounts depending only on each other is detected and locked', () => {
  const accounts = [
    {
      id: 'work',
      name: 'Work Email',
      methods: [{ id: 'm1', type: 'recovery_email', targetAccountId: 'personal' }],
    },
    {
      id: 'personal',
      name: 'Personal Email',
      methods: [{ id: 'm2', type: 'recovery_email', targetAccountId: 'work' }],
    },
  ];

  const result = runDrill(accounts);

  assert.equal(result.reachable.length, 0);
  assert.equal(result.locked.length, 2);

  for (const entry of result.locked) {
    assert.equal(entry.hasCycle, true);
    assert.ok(
      entry.reasons.some((r) => r.includes('circle:')),
      `Expected circle explanation for ${entry.account.name}, got: ${entry.reasons.join('; ')}`
    );
  }

  // Fixing either account breaks the circle and rescues both.
  assert.equal(result.fixes[0].rescuedCount, 2);
  assert.equal(result.fixes[0].breaksCycle, true);
});

test('an account with printed backup codes stays reachable even if another method is on the phone', () => {
  const accounts = [
    {
      id: 'vault',
      name: 'Password Vault',
      methods: [
        { id: 'm1', type: 'authenticator', location: 'phone' },
        { id: 'm2', type: 'backup_codes', location: 'paper', note: 'Home safe' },
      ],
    },
    {
      id: 'dependent',
      name: 'Tax Portal',
      methods: [{ id: 'm3', type: 'recovery_email', targetAccountId: 'vault' }],
    },
  ];

  const result = runDrill(accounts);

  assert.equal(result.locked.length, 0);
  assert.deepEqual(
    result.reachable.map((e) => e.account.id),
    ['vault', 'dependent']
  );
  assert.equal(result.fixes.length, 0);

  const vaultEntry = result.reachable.find((e) => e.account.id === 'vault');
  assert.ok(vaultEntry.path[0].includes('Backup codes'));
  assert.ok(vaultEntry.path[0].includes('Printed on paper / safe'));
});

test('one fix that rescues several accounts is ranked first in the fix-first list', () => {
  const accounts = [
    {
      id: 'email',
      name: 'Primary Email',
      methods: [{ id: 'm1', type: 'authenticator', location: 'phone' }],
    },
    {
      id: 'bank',
      name: 'Bank',
      methods: [{ id: 'm2', type: 'recovery_email', targetAccountId: 'email' }],
    },
    {
      id: 'github',
      name: 'GitHub',
      methods: [{ id: 'm3', type: 'recovery_email', targetAccountId: 'email' }],
    },
    {
      id: 'cloud',
      name: 'Cloud Storage',
      methods: [{ id: 'm4', type: 'recovery_email', targetAccountId: 'email' }],
    },
  ];

  const result = runDrill(accounts);

  assert.equal(result.locked.length, 4);
  assert.equal(result.fixes[0].targetAccountId, 'email');
  assert.equal(result.fixes[0].action, 'Print the backup codes for Primary Email');
  assert.equal(result.fixes[0].rescuedCount, 4);
  assert.deepEqual(result.fixes[0].rescuedAccountIds, ['email', 'bank', 'github', 'cloud']);

  // Every leaf fix only rescues 1 account, so Primary Email must come first.
  for (const leafFix of result.fixes.slice(1)) {
    assert.equal(leafFix.rescuedCount, 1);
  }
});

test('sample accounts produce expected locked accounts and first fix', () => {
  const sample = getSampleAccounts();
  const result = runDrill(sample);

  assert.deepEqual(
    result.reachable.map((e) => e.account.id),
    ['password-vault', 'social-media']
  );
  assert.deepEqual(
    result.locked.map((e) => e.account.id),
    ['primary-email', 'bank', 'github', 'cloud-storage', 'work-email', 'backup-email']
  );

  // First fix rescues Primary Email + the 3 accounts chained through it (4 total).
  assert.equal(result.fixes[0].targetAccountId, 'primary-email');
  assert.equal(result.fixes[0].rescuedCount, 4);
  assert.equal(result.fixes[0].action, 'Print the backup codes for Primary Email');

  // Next fixes break the Work Email <-> Backup Email circle (2 rescued each).
  assert.equal(result.fixes[1].rescuedCount, 2);
  assert.equal(result.fixes[1].breaksCycle, true);
});
