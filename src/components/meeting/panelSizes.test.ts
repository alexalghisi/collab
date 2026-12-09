import { describe, expect, it } from 'vitest';
import {
  clampConsoleHeight,
  clampConsoleInputWidth,
  clampSidePanelWidth,
  consoleIsStacked,
  defaultSidePanelWidth,
  readStoredSize,
} from './panelSizes';

describe('side panel width', () => {
  it('starts narrower on a small laptop than on a large monitor', () => {
    expect(defaultSidePanelWidth(1024)).toBe(266);
    expect(defaultSidePanelWidth(1920)).toBe(340);
  });

  it('never covers more than half the window and never collapses', () => {
    expect(clampSidePanelWidth(2000, 1200)).toBe(600);
    expect(clampSidePanelWidth(10, 1200)).toBe(260);
    expect(clampSidePanelWidth(2000, 2560)).toBe(720);
  });

  it('uses the default until somebody drags the edge', () => {
    expect(clampSidePanelWidth(null, 1440)).toBe(340);
  });
});

describe('code console size', () => {
  it('leaves room for the editor above the console', () => {
    expect(clampConsoleHeight(900, 600)).toBe(460);
    expect(clampConsoleHeight(10, 600)).toBe(96);
  });

  it('starts smaller on a short panel so the editor keeps its lines', () => {
    expect(clampConsoleHeight(null, 400)).toBe(112);
    expect(clampConsoleHeight(null, 600)).toBe(204);
    expect(clampConsoleHeight(null, 1000)).toBe(220);
  });

  it('keeps both the input and the output visible', () => {
    expect(clampConsoleInputWidth(5000, 800)).toBe(652);
    expect(clampConsoleInputWidth(0, 800)).toBe(140);
    expect(clampConsoleInputWidth(null, 1000)).toBe(360);
  });

  it('stacks input and output on a narrow editor', () => {
    expect(consoleIsStacked(400)).toBe(true);
    expect(consoleIsStacked(900)).toBe(false);
  });
});

describe('stored sizes', () => {
  it('ignores what is not a positive number', () => {
    expect(readStoredSize(null)).toBeNull();
    expect(readStoredSize('')).toBeNull();
    expect(readStoredSize('abc')).toBeNull();
    expect(readStoredSize('-4')).toBeNull();
    expect(readStoredSize('412')).toBe(412);
  });
});
