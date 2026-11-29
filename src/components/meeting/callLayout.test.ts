import { describe, expect, it } from 'vitest';
import { codeFillsScreen, isCompactCall, stripTileWidth, toolbarIsDense } from './callLayout';

describe('call layout', () => {
  it('keeps the code tab full screen at 360, 390 and 768', () => {
    for (const width of [360, 390, 768]) {
      expect(isCompactCall(width)).toBe(true);
      expect(codeFillsScreen(width, 'code')).toBe(true);
      expect(codeFillsScreen(width, 'grid')).toBe(false);
    }
  });

  it('gives a wider landscape frame the regular stage', () => {
    expect(isCompactCall(844)).toBe(false);
    expect(codeFillsScreen(844, 'code')).toBe(false);
  });

  it('shrinks the video strip on a short laptop screen so the editor keeps its lines', () => {
    expect(stripTileWidth(720)).toBeLessThan(stripTileWidth(1080));
  });

  it('drops the toolbar labels when the buttons no longer fit on one row', () => {
    expect(toolbarIsDense(1600, 14)).toBe(false);
    expect(toolbarIsDense(940, 14)).toBe(true);
  });
});
