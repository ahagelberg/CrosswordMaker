// Verify main.js imports resolve and init() runs without throwing.
// Run with: node test/main-bootstrap.mjs
import { Puzzle } from '../js/cells.js';

// --- Fuller DOM stub --------------------------------------------------------
class FakeElement {
  constructor(tag, ns) {
    this.tagName = tag;
    this.namespaceURI = ns || null;
    this.attributes = {};
    this.children = [];
    this.parentNode = null;
    this._textContent = '';
    this.className = '';
    this.classList = { add: () => {}, remove: () => {}, contains: () => false };
    this.style = {};
    this.disabled = false;
    this.value = '';
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k]; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  set textContent(v) { this._textContent = String(v); this.children = []; }
  get textContent() { return this._textContent; }
  set innerHTML(v) { this._innerHTML = v; this.children = []; }
  get innerHTML() { return this._innerHTML || ''; }
  querySelector() { return null; }
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0 }; }
  addEventListener() {}
  contains() { return false; }
  focus() {}
}

const elements = {};
function makeEl(id) {
  if (!elements[id]) elements[id] = new FakeElement('div');
  return elements[id];
}

globalThis.document = {
  createElement: (tag) => new FakeElement(tag),
  createElementNS: (ns, tag) => new FakeElement(tag, ns),
  getElementById: (id) => makeEl(id),
  addEventListener: () => {},
  body: new FakeElement('body'),
};
globalThis.window = {
  innerWidth: 1024,
  innerHeight: 768,
  open: () => null,
  addEventListener: () => {},
};
globalThis.alert = () => {};
globalThis.confirm = () => true;
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};
globalThis.setInterval = () => 1;
globalThis.clearInterval = () => {};

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS:', msg); }
  else { failed++; console.error('  FAIL:', msg); }
}

console.log('== main.js bootstrap ==');
try {
  await import('../js/main.js');
  assert(true, 'main.js imported and init() ran without throwing');
} catch (e) {
  assert(false, 'main.js import/init threw: ' + e.message);
  console.error(e);
}

console.log('\n=== RESULT: ' + passed + ' passed, ' + failed + ' failed ===');
process.exit(failed > 0 ? 1 : 0);
