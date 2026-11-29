import { afterEach, describe, expect, it } from 'vitest';
import {
  noiseFilterNotice,
  noiseSuppressionSupported,
  openNoiseSuppression,
  RNNOISE_ON_BY_DEFAULT,
} from './noiseSuppression';

describe('openNoiseSuppression', () => {
  afterEach(() => {
    delete (globalThis as { MediaStreamTrackProcessor?: unknown }).MediaStreamTrackProcessor;
    delete (globalThis as { MediaStreamTrackGenerator?: unknown }).MediaStreamTrackGenerator;
  });

  it('leaves the microphone untouched where RNNoise cannot run', async () => {
    expect(noiseSuppressionSupported()).toBe(false);
    const track = { id: 'mic', kind: 'audio' } as MediaStreamTrack;
    await expect(openNoiseSuppression(track)).resolves.toBeNull();
  });
});

describe('default', () => {
  it('leaves the main-thread RNNoise pass off so a busy page cannot break up the voice', () => {
    expect(RNNOISE_ON_BY_DEFAULT).toBe(false);
  });
});

describe('noiseFilterNotice', () => {
  it('says what turning the filter on does for the other people', () => {
    expect(noiseFilterNotice(true, true)).toMatch(/keyboard, fan or room noise/);
    expect(noiseFilterNotice(false, true)).toMatch(/^Noise filter off/);
  });

  it('names the browsers that can run it when this one cannot', () => {
    expect(noiseFilterNotice(true, false)).toMatch(/Chrome or Edge/);
  });
});
