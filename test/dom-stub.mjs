// Minimal DOM stub to exercise renderer.js and export.js in Node.
// Run with: node test/dom-stub.mjs
import { Puzzle, CELL_TYPES } from '../js/cells.js';
import { render, PASTEL_COLORS } from '../js/renderer.js';
import { buildPrintDocument, renderForExport } from '../js/export.js';

// --- Minimal DOM stub -------------------------------------------------------
class FakeElement {
  constructor(tag, ns) {
    this.tagName = tag;
    this.namespaceURI = ns || null;
    this.attributes = {};
    this.children = [];
    this.parentNode = null;
    this._textContent = '';
    this.className = '';
    this.classList = {
      add: () => {},
      remove: () => {},
      contains: () => false,
    };
    this.style = {};
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k]; }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  set textContent(v) {
    this._textContent = String(v);
    this.children = [];
  }
  get textContent() { return this._textContent; }
  set innerHTML(v) { this._innerHTML = v; this.children = []; }
  get innerHTML() { return this._innerHTML || ''; }
  querySelector() { return null; }
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0 }; }
  addEventListener() {}
}

globalThis.document = {
  createElement: (tag) => new FakeElement(tag),
  createElementNS: (ns, tag) => new FakeElement(tag, ns),
  getElementById: () => new FakeElement('div'),
  addEventListener: () => {},
};

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS:', msg); }
  else { failed++; console.error('  FAIL:', msg); }
}

console.log('== Renderer ==');
const puzzle = new Puzzle({ cols: 3, rows: 3 });
puzzle.metadata.title = 'Test';
puzzle.metadata.author = 'Roo';
// Add some variety: a clue cell, a split letter cell, a blocked cell.
const clue = puzzle.getCell(0, 0);
clue.setType(CELL_TYPES.CLUE);
clue.subCells[0].clueText = 'Djur';
clue.subCells[0].clueArrow = 'right';
const split = puzzle.getCell(1, 1);
split.splitInto('v');
split.subCells[0].solutionLetter = 'A';
split.subCells[0].color = 'yellow';
split.subCells[1].solutionLetter = 'B';
split.subCells[1].blockBorder = 'right';
puzzle.getCell(2, 2).setType(CELL_TYPES.BLOCKED);

const svg = render(puzzle, { showLetters: true, showSelection: true });
assert(svg.tagName === 'svg', 'render returns an svg element');
assert(svg.getAttribute('width') === String(3 * 42 - 2), 'svg width correct');
assert(svg.children.length > 0, 'svg has child elements');
assert(PASTEL_COLORS.yellow === '#FFF3B0', 'pastel palette defined');

const svgKey = render(puzzle, { showLetters: true, showSelection: false });
assert(svgKey.tagName === 'svg', 'key render returns svg');

console.log('== Export ==');
const doc = buildPrintDocument(puzzle, 'puzzle');
assert(doc.className === 'print-document', 'print document has class');
assert(doc.children.length >= 2, 'print document has header + svg');
const header = doc.children[0];
assert(header.children.length === 2, 'header has title + author');
assert(header.children[0].textContent === 'Test', 'title rendered');
assert(header.children[1].textContent === 'av Roo', 'author rendered');

const exp = renderForExport(puzzle, 'key');
assert(exp.tagName === 'svg', 'renderForExport returns svg');

console.log('\n=== RESULT: ' + passed + ' passed, ' + failed + ' failed ===');
process.exit(failed > 0 ? 1 : 0);
