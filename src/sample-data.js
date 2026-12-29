/**
 * Sample account set for trying the Lost-phone drill immediately.
 * Contains only recovery methods and locations — never real secrets.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof root !== 'undefined') {
    root.LostPhoneDrill = root.LostPhoneDrill || {};
    root.LostPhoneDrill.sampleData = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function getSampleAccounts() {
    return [
      {
        id: 'primary-email',
        name: 'Primary Email',
        methods: [
          { id: 'm1', type: 'authenticator', location: 'phone', note: 'Authenticator app' },
          { id: 'm2', type: 'sms', location: 'phone' },
        ],
      },
      {
        id: 'bank',
        name: 'Bank',
        methods: [
          { id: 'm3', type: 'sms', location: 'phone' },
          { id: 'm4', type: 'recovery_email', targetAccountId: 'primary-email' },
        ],
      },
      {
        id: 'github',
        name: 'GitHub',
        methods: [
          { id: 'm5', type: 'passkey', location: 'phone' },
          { id: 'm6', type: 'recovery_email', targetAccountId: 'primary-email' },
        ],
      },
      {
        id: 'cloud-storage',
        name: 'Cloud Storage',
        methods: [
          { id: 'm7', type: 'authenticator', location: 'phone' },
          { id: 'm8', type: 'recovery_email', targetAccountId: 'primary-email' },
        ],
      },
      {
        id: 'password-vault',
        name: 'Password Vault',
        methods: [
          { id: 'm9', type: 'authenticator', location: 'phone' },
          { id: 'm10', type: 'backup_codes', location: 'paper', note: 'Home folder' },
        ],
      },
      {
        id: 'work-email',
        name: 'Work Email',
        methods: [
          { id: 'm11', type: 'recovery_email', targetAccountId: 'backup-email' },
        ],
      },
      {
        id: 'backup-email',
        name: 'Backup Email',
        methods: [
          { id: 'm12', type: 'recovery_email', targetAccountId: 'work-email' },
        ],
      },
      {
        id: 'social-media',
        name: 'Social Media',
        methods: [
          { id: 'm13', type: 'sms', location: 'phone' },
          { id: 'm14', type: 'signed_in_device', location: 'laptop' },
        ],
      },
    ];
  }

  return { getSampleAccounts };
});
