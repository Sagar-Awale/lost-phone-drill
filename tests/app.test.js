const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const engine = require('../src/engine.js');
const sampleData = require('../src/sample-data.js');

const KEY = 'lost-phone-drill.accounts.v1';
const source = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');

/** Runs the page's script with stand-ins for the few browser features it uses. */
function openPage({ saved, answer }) {
  const store = new Map(saved ? [[KEY, JSON.stringify(saved)]] : []);
  const questions = [];
  const makeElement = () => {
    const listeners = {};
    return {
      addEventListener: (type, listener) => (listeners[type] = listener),
      click: () => listeners.click(),
      appendChild() {},
      setAttribute() {},
    };
  };
  const byId = {};
  const document = {
    getElementById: (id) => (byId[id] ||= makeElement()),
    createElement: makeElement,
    createTextNode: makeElement,
  };
  const window = {
    LostPhoneDrill: { engine, sampleData },
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    },
    confirm: (question) => {
      questions.push(question);
      return answer;
    },
  };
  vm.runInNewContext(source, { window, document });
  return {
    questions,
    click: (id) => byId[id].click(),
    names: () => JSON.parse(store.get(KEY) || '[]').map((account) => account.name),
  };
}

const mine = [{ id: 'a', name: 'My bank', methods: [] }];
const sampleNames = sampleData.getSampleAccounts().map((account) => account.name);

test('loading the sample asks before it replaces your own list', () => {
  const refused = openPage({ saved: mine, answer: false });
  refused.click('btn-sample');
  assert.equal(refused.questions.length, 1);
  assert.deepEqual(refused.names(), ['My bank']);

  const accepted = openPage({ saved: mine, answer: true });
  accepted.click('btn-sample');
  assert.deepEqual(accepted.names(), sampleNames);
});

test('loading the sample into an empty list needs no question', () => {
  const page = openPage({ answer: false });
  page.click('btn-sample');
  assert.equal(page.questions.length, 0);
  assert.deepEqual(page.names(), sampleNames);
});
