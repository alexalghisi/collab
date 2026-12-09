export const SIDE_PANEL_WIDTH_KEY = 'collab.sidepanel.width';
export const CONSOLE_HEIGHT_KEY = 'collab.code.console.height';
export const CONSOLE_INPUT_WIDTH_KEY = 'collab.code.console.input';

export const DEFAULT_SIDE_PANEL_WIDTH = 340;
export const MIN_SIDE_PANEL_WIDTH = 260;
export const MAX_SIDE_PANEL_WIDTH = 720;
export const DEFAULT_CONSOLE_HEIGHT = 220;
export const MIN_CONSOLE_HEIGHT = 96;
export const MIN_EDITOR_HEIGHT = 140;
export const MIN_CONSOLE_PANE_WIDTH = 140;
export const STACKED_CONSOLE_WIDTH = 520;
/** A code panel this short gives a smaller share to the input and output. */
export const SHORT_PANEL_HEIGHT = 520;

function bounded(value: number, min: number, max: number): number {
  return Math.round(Math.min(Math.max(min, max), Math.max(min, value)));
}

export function readStoredSize(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function defaultSidePanelWidth(windowWidth: number): number {
  return bounded(windowWidth * 0.26, MIN_SIDE_PANEL_WIDTH, DEFAULT_SIDE_PANEL_WIDTH);
}

export function clampSidePanelWidth(requested: number | null, windowWidth: number): number {
  const max = Math.min(MAX_SIDE_PANEL_WIDTH, Math.floor(windowWidth * 0.5));
  return bounded(requested ?? defaultSidePanelWidth(windowWidth), MIN_SIDE_PANEL_WIDTH, max);
}

export function clampConsoleHeight(requested: number | null, panelHeight: number): number {
  const max = Math.max(MIN_CONSOLE_HEIGHT, panelHeight - MIN_EDITOR_HEIGHT);
  const share = panelHeight < SHORT_PANEL_HEIGHT ? 0.28 : 0.34;
  const wanted = requested ?? Math.min(DEFAULT_CONSOLE_HEIGHT, panelHeight * share);
  return bounded(wanted, MIN_CONSOLE_HEIGHT, max);
}

export function clampConsoleInputWidth(requested: number | null, consoleWidth: number): number {
  const max = Math.max(MIN_CONSOLE_PANE_WIDTH, consoleWidth - MIN_CONSOLE_PANE_WIDTH - 8);
  return bounded(requested ?? consoleWidth * 0.36, MIN_CONSOLE_PANE_WIDTH, max);
}

export function consoleIsStacked(consoleWidth: number): boolean {
  return consoleWidth < STACKED_CONSOLE_WIDTH;
}
