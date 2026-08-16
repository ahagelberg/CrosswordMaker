// Storage test: serialize/deserialize, autosave/loadAutosave with a localStorage stub.
// Run with: node test/storage.mjs
import { Puzzle, CELL_TYPES } from '../js/cells.js';
import {
  serialize, deserialize, autosave, loadAutosave, clearAutosave,
  FILE_EXTENSION, AUTOSAVE_KEY,
} from '../js/storage.js';

// --- localStorage stub ------------------------------------------------------
const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS:', msg); }
  else { failed++; console.error('  FAIL:', msg); }
}

console.log('== Serialize/deserialize ==');
const p = new Puzzle({ cols: 4, rows: 4 });
p.metadata.title = 'Mitt Pussel';
p.metadata.author = 'Anna';
p.metadata.language = 'sv';
// Split a cell and add a clue, color, block border, separator.
const split = p.getCell(1, 1);
split.splitInto('v');
split.subCells[0].solutionLetter = 'X';
split.subCells[0].color = 'blue';
split.subCells[1].blockBorder = 'bottom';
const clue = p.getCell(0, 0);
clue.setType(CELL_TYPES.CLUE);
clue.subCells[0].clueText = 'Ledtråd';
clue.subCells[0].clueArrow = 'right';
p.getCell(3, 3).setType(CELL_TYPES.BLOCKED);

const json = serialize(p);
assert(typeof json === 'string' && json.length > 0, 'serialize produces a string');
const r = deserialize(json);
assert(r.cols === 4 && r.rows === 4, 'deserialized size correct');
assert(r.metadata.title === 'Mitt Pussel', 'title preserved');
assert(r.metadata.author === 'Anna', 'author preserved');
assert(r.metadata.language === 'sv', 'language preserved');
const rSplit = r.getCell(1, 1);
assert(rSplit.split && rSplit.split.axis === 'v', 'split preserved');
assert(rSplit.subCells[0].solutionLetter === 'X', 'letter preserved');
assert(rSplit.subCells[0].color === 'blue', 'color preserved');
assert(rSplit.subCells[1].blockBorder === 'bottom', 'block border preserved');
const rClue = r.getCell(0, 0);
assert(rClue.isClue(), 'clue type preserved');
assert(rClue.subCells[0].clueText === 'Ledtråd', 'clue text preserved');
assert(rClue.subCells[0].clueArrow === 'right', 'clue arrow preserved');
assert(r.getCell(3, 3).isBlocked(), 'blocked type preserved');

console.log('== Autosave ==');
clearAutosave();
assert(loadAutosave() === null, 'no autosave initially');
autosave(p);
const loaded = loadAutosave();
assert(loaded !== null, 'autosave loads a puzzle');
assert(loaded.metadata.title === 'Mitt Pussel', 'autosaved title preserved');
assert(loaded.getCell(1, 1).split, 'autosaved split preserved');
clearAutosave();
assert(loadAutosave() === null, 'autosave cleared');

console.log('== Constants ==');
assert(FILE_EXTENSION === 'bildkryss', 'file extension is bildkryss');
assert(AUTOSAVE_KEY === 'bildkryss-autosave', 'autosave key correct');

console.log('\n=== RESULT: ' + passed + ' passed, ' + failed + ' failed ===');
process.exit(failed > 0 ? 1 : 0);
