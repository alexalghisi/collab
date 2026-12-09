/** Phones and small tablets, including a 768px-wide frame. */
export const COMPACT_CALL_WIDTH = 768;

export function isCompactCall(width: number): boolean {
  return width <= COMPACT_CALL_WIDTH;
}

/**
 * The shared editor takes the whole stage; video moves into a floating thumbnail.
 * Phones, and laptops whose browser window is too short for a video strip.
 */
export function codeFillsScreen(width: number, stage: string, height = Infinity): boolean {
  return stage === 'code' && (isCompactCall(width) || height <= VERY_SHORT_CALL_HEIGHT);
}

export function clampEditorFont(size: number): number {
  return Math.min(32, Math.max(12, Math.round(size)));
}

export const SHORT_CALL_HEIGHT = 760;
export const TOOLBAR_BUTTON_WIDTH = 66;
export const DENSE_TOOLBAR_BUTTON_WIDTH = 48;
const TOOLBAR_FIXED_WIDTH = 110;

/** An old 1366x768 or 1024x600 screen: the browser leaves about 600-660px. */
export const VERY_SHORT_CALL_HEIGHT = 700;
/** Narrower screens close the side panel when the code opens, so the editor stays wide. */
export const SIDE_PANEL_BESIDE_CODE_WIDTH = 1440;

export function isShortCall(height: number): boolean {
  return height <= SHORT_CALL_HEIGHT;
}

export function stripTileWidth(height: number): number {
  return isShortCall(height) ? 148 : 180;
}

/** Room for the editor, the problems column and the side panel all at once. */
export function sidePanelFitsBesideCode(width: number): boolean {
  return width >= SIDE_PANEL_BESIDE_CODE_WIDTH;
}

/** A second toolbar row costs editor lines, so only a tall, wide window gets one. */
export function toolbarWraps(width: number, height: number): boolean {
  return width >= 900 && !isShortCall(height);
}

export function toolbarIsDense(columnWidth: number, buttons: number): boolean {
  return columnWidth < buttons * TOOLBAR_BUTTON_WIDTH + TOOLBAR_FIXED_WIDTH;
}
