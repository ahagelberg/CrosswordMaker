// storage.js — The actual file saving/loading and autosave.
//
// Responsibility: browser file save/open dialogs, the custom file extension,
// and persistence. Calls Puzzle's serialization methods to get/restore JSON.
// Does NOT edit, render, or do rule logic.

import { Puzzle } from './cells.js';

export const FILE_EXTENSION = 'bildkryss';
export const AUTOSAVE_KEY = 'bildkryss-autosave';
const AUTOSAVE_INTERVAL_MS = 10000;

// Serialize a puzzle to a JSON string (via Puzzle.toJSON()).
export function serialize(puzzle) {
  return JSON.stringify(puzzle.toJSON(), null, 2);
}

// Deserialize a JSON string back into a Puzzle (via Puzzle.fromJSON()).
export function deserialize(jsonString) {
  const data = JSON.parse(jsonString);
  return Puzzle.fromJSON(data);
}

// --- Browser file save/open -------------------------------------------------

// Save the puzzle to a file using the browser download.
export function saveToFile(puzzle, filename) {
  const json = serialize(puzzle);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename || 'puzzle'}.${FILE_EXTENSION}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Open a puzzle file via the browser file picker.
// Returns a Promise<Puzzle>.
export function openFromFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `.${FILE_EXTENSION},application/json`;
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) {
        reject(new Error('No file selected'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          resolve(deserialize(reader.result));
        } catch (e) {
          reject(e);
        }
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    };
    input.click();
  });
}

// --- Autosave ----------------------------------------------------------------

// Save the current puzzle to localStorage.
export function autosave(puzzle) {
  try {
    localStorage.setItem(AUTOSAVE_KEY, serialize(puzzle));
  } catch (e) {
    // localStorage may be unavailable; ignore.
  }
}

// Load the autosaved puzzle, if any. Returns Puzzle or null.
export function loadAutosave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    return deserialize(raw);
  } catch (e) {
    return null;
  }
}

// Clear the autosave.
export function clearAutosave() {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch (e) {
    // ignore
  }
}

// Start regular autosave for a puzzle. Returns a stop function.
export function startAutosave(puzzle) {
  const id = setInterval(() => autosave(puzzle), AUTOSAVE_INTERVAL_MS);
  return () => clearInterval(id);
}
