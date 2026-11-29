import { describe, expect, it } from 'vitest';
import { shortcutFor } from './board-surface';

describe('whiteboard shortcuts', () => {
  it('maps single keys to tools', () => {
    expect(shortcutFor('T', false)).toBe('text');
    expect(shortcutFor('n', false)).toBe('note');
    expect(shortcutFor('Backspace', false)).toBe('delete');
  });

  it('keeps browser shortcuts such as paste and reload', () => {
    expect(shortcutFor('v', true)).toBeNull();
    expect(shortcutFor('r', true)).toBeNull();
  });

  it('undoes and duplicates with the modifier key', () => {
    expect(shortcutFor('z', true)).toBe('undo');
    expect(shortcutFor('d', true)).toBe('duplicate');
  });
});
