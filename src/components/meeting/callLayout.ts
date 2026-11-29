/** Phones and small tablets, including a 768px-wide frame. */
export const COMPACT_CALL_WIDTH = 768;

export function isCompactCall(width: number): boolean {
  return width <= COMPACT_CALL_WIDTH;
}

/** The shared editor takes the whole stage; video moves into a thumbnail. */
export function codeFillsScreen(width: number, stage: string): boolean {
  return stage === 'code' && isCompactCall(width);
}

export function clampEditorFont(size: number): number {
  return Math.min(32, Math.max(12, Math.round(size)));
}

export const SHORT_CALL_HEIGHT = 760;
export const TOOLBAR_BUTTON_WIDTH = 66;
export const DENSE_TOOLBAR_BUTTON_WIDTH = 48;
const TOOLBAR_FIXED_WIDTH = 110;

export function stripTileWidth(height: number): number {
  return height <= SHORT_CALL_HEIGHT ? 148 : 180;
}

export function toolbarIsDense(columnWidth: number, buttons: number): boolean {
  return columnWidth < buttons * TOOLBAR_BUTTON_WIDTH + TOOLBAR_FIXED_WIDTH;
}
