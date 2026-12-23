import { MAX_NOTE_IMAGE } from './screenInk';

export interface NoteImage {
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

/** Longest side to try, in order, until the picture fits in one message. */
const SIDES = [1600, 1200, 900, 640, 420] as const;

/** Shrinks a pasted picture until it can be sent live to everyone in the call. */
export async function readNoteImage(file: Blob): Promise<NoteImage | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) {
    return null;
  }
  try {
    for (const side of SIDES) {
      const shrink = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * shrink));
      canvas.height = Math.max(1, Math.round(bitmap.height * shrink));
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // Browsers without a WebP encoder hand back PNG, which is still accepted.
      const src = canvas.toDataURL('image/webp', 0.86);
      if (src.length <= MAX_NOTE_IMAGE) {
        return { src, width: bitmap.width, height: bitmap.height };
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}

/** The first picture in a paste or drop, if there is one. */
export function imageFrom(data: DataTransfer | null): File | null {
  return [...(data?.files ?? [])].find((file) => file.type.startsWith('image/')) ?? null;
}
