import { describe, expect, it } from 'vitest';
import {
  codeFillsScreen,
  isCompactCall,
  isShortCall,
  sidePanelFitsBesideCode,
  stripTileWidth,
  toolbarIsDense,
  toolbarWraps,
} from './callLayout';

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

  it('floats the video over the code on an old 1366x768 or 1024x600 screen', () => {
    expect(codeFillsScreen(1366, 'code', 657)).toBe(true);
    expect(codeFillsScreen(1024, 'code', 600)).toBe(true);
    expect(codeFillsScreen(1366, 'whiteboard', 657)).toBe(false);
    expect(codeFillsScreen(1440, 'code', 900)).toBe(false);
  });

  it('treats a browser window up to 760px tall as short', () => {
    expect(isShortCall(657)).toBe(true);
    expect(isShortCall(760)).toBe(true);
    expect(isShortCall(900)).toBe(false);
  });

  it('keeps the side panel beside the code only on a large monitor', () => {
    for (const width of [1024, 1280, 1366]) {
      expect(sidePanelFitsBesideCode(width)).toBe(false);
    }
    expect(sidePanelFitsBesideCode(1440)).toBe(true);
    expect(sidePanelFitsBesideCode(1920)).toBe(true);
  });

  it('wraps the toolbar onto a second row only on a tall, wide window', () => {
    expect(toolbarWraps(1600, 1000)).toBe(true);
    expect(toolbarWraps(1366, 657)).toBe(false);
    expect(toolbarWraps(600, 1000)).toBe(false);
  });
});
