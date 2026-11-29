export interface MediaConstraintsOptions {
  readonly video: boolean;
  readonly audio: boolean;
  readonly videoDeviceId?: string;
  readonly audioDeviceId?: string;
}

/**
 * Ask for a full-HD 1080p picture (up to 4K when the camera can give it) at a
 * smooth 30 fps (60 where supported), instead of whatever low default the platform picks.
 * `ideal` rather than `exact` so a weaker webcam still opens.
 */
export const CAMERA_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: 'user',
  width: { ideal: 1920, max: 3840 },
  height: { ideal: 1080, max: 2160 },
  frameRate: { ideal: 30, max: 60 },
};

/**
 * Ask the capture stack to clean the mic: echo from speakers, fan/keyboard
 * noise, and wild gain swings. `voiceIsolation` is the stronger, newer filter
 * that keeps the voice and drops the room; browsers ignore keys they do not
 * implement. The full 48 kHz band is what makes a voice sound present rather
 * than telephone-thin.
 */
export const AUDIO_CONSTRAINTS: MediaTrackConstraints & { voiceIsolation?: boolean } = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  voiceIsolation: true,
};

/** Shared text has to stay legible, so resolution beats frame rate here. */
const SCREEN_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1920, max: 2560 },
  height: { ideal: 1080, max: 1440 },
  frameRate: { ideal: 15, max: 30 },
};

/**
 * Tells the encoder what it is looking at, so it spends bits the way this kind
 * of picture needs: sharpness for shared text, smoothness for a face.
 */
function hintContent(track: MediaStreamTrack, hint: 'motion' | 'detail' | 'speech'): void {
  try {
    track.contentHint = hint;
  } catch {
    // Not implemented on this stack; the encoder keeps its own guess.
  }
}

/** How long we wait for the permission prompt before joining without that device. */
export const MEDIA_WAIT_MS = 20_000;

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function emptyStream(): MediaStream {
  return typeof MediaStream === 'undefined'
    ? ({
        getTracks: () => [],
        getVideoTracks: () => [],
        getAudioTracks: () => [],
      } as unknown as MediaStream)
    : new MediaStream();
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('media-timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (cause) => {
        clearTimeout(timer);
        reject(cause);
      },
    );
  });
}

function withDevice(
  constraints: MediaTrackConstraints,
  deviceId: string | undefined,
): MediaTrackConstraints {
  if (!deviceId) {
    return constraints;
  }
  return { ...constraints, deviceId: { exact: deviceId } };
}

/**
 * Browsers queue a second getUserMedia behind a pending one (an open permission
 * prompt or a camera still starting), so a mic request made while the camera
 * opens used to time out and leave the mic stuck. Run them one at a time.
 */
let captureQueue: Promise<unknown> = Promise.resolve();

function openUserMedia(
  video: boolean | MediaTrackConstraints,
  audio: boolean | MediaTrackConstraints,
  timeoutMs: number,
  onLate?: LateStream,
): Promise<MediaStream> {
  const run = captureQueue.then(
    () => openUserMediaNow(video, audio, timeoutMs, onLate),
    () => openUserMediaNow(video, audio, timeoutMs, onLate),
  );
  captureQueue = run.catch(() => undefined);
  return run;
}

async function openUserMediaNow(
  video: boolean | MediaTrackConstraints,
  audio: boolean | MediaTrackConstraints,
  timeoutMs: number,
  onLate?: LateStream,
): Promise<MediaStream> {
  console.info('[collab] getUserMedia', { video, audio });
  const pending = navigator.mediaDevices.getUserMedia({
    video,
    audio,
  });
  let stream: MediaStream;
  try {
    stream = await withTimeout(pending, timeoutMs);
  } catch (cause) {
    if (isMediaTimeout(cause) && onLate) {
      void pending
        .then((late) => {
          console.info('[collab] getUserMedia arrived late');
          onLate(hintStream(late));
        })
        .catch(() => undefined);
    } else {
      void pending.then(stopTracks).catch(() => undefined);
    }
    throw cause;
  }
  return hintStream(stream);
}

/** Receives a capture that resolved after its timeout; it must stop the tracks if unused. */
export type LateStream = (stream: MediaStream) => void;

function hintStream(stream: MediaStream): MediaStream {
  for (const track of stream.getAudioTracks()) {
    hintContent(track, 'speech');
  }
  for (const track of stream.getVideoTracks()) {
    hintContent(track, 'motion');
    void sharpenCamera(track);
  }
  return stream;
}

interface RangeCapability {
  readonly max?: number;
}

export function sharpestCameraConstraints(capabilities: {
  width?: RangeCapability;
  height?: RangeCapability;
  frameRate?: RangeCapability;
}): MediaTrackConstraints | null {
  const width = capabilities.width?.max;
  const height = capabilities.height?.max;
  if (!width || !height) {
    return null;
  }
  const wide = Math.min(width, 3840);
  const tall = Math.min(height, 2160);
  return {
    width: { ideal: wide },
    height: { ideal: Math.min(tall, Math.round((wide * 9) / 16)) },
    frameRate: { ideal: Math.min(30, capabilities.frameRate?.max ?? 30) },
  };
}

export async function sharpenCamera(track: MediaStreamTrack): Promise<void> {
  if (typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') {
    return;
  }
  try {
    const wanted = sharpestCameraConstraints(track.getCapabilities());
    const current = track.getSettings?.() ?? {};
    const target = (wanted?.width as ConstrainULongRange | undefined)?.ideal ?? 0;
    if (wanted && target > (current.width ?? 0)) {
      await track.applyConstraints(wanted);
    }
    console.info('[collab] camera resolution', track.getSettings?.());
  } catch {
    return;
  }
}

function isMediaTimeout(cause: unknown): boolean {
  return cause instanceof Error && cause.message === 'media-timeout';
}

function isOverconstrained(cause: unknown): boolean {
  return cause instanceof DOMException && cause.name === 'OverconstrainedError';
}

async function openDevices(
  video: boolean | MediaTrackConstraints,
  audio: boolean,
  timeoutMs: number,
  audioDeviceId?: string,
  onLate?: LateStream,
): Promise<MediaStream> {
  try {
    return await openUserMedia(
      video,
      audio ? withDevice(AUDIO_CONSTRAINTS, audioDeviceId) : false,
      timeoutMs,
      onLate,
    );
  } catch (cause) {
    // Only loosen the microphone once the camera ask is already the loose one.
    // A strict camera failure must stay a camera failure, or the retry loop
    // asks for the same camera again.
    if (
      !audio ||
      isMediaTimeout(cause) ||
      !isOverconstrained(cause) ||
      (video !== false && video !== true)
    ) {
      throw cause;
    }
    return openUserMedia(video, true, timeoutMs, onLate);
  }
}

async function openCamera(
  audio: boolean,
  timeoutMs: number,
  audioDeviceId?: string,
  video: boolean | MediaTrackConstraints = CAMERA_CONSTRAINTS,
  onLate?: LateStream,
): Promise<MediaStream> {
  try {
    return await openDevices(video, audio, timeoutMs, audioDeviceId, onLate);
  } catch (cause) {
    // A stuck prompt is still open; a second getUserMedia would wait on it too.
    if (isMediaTimeout(cause) || video === true) {
      throw cause;
    }
    console.info('[collab] camera constraints rejected, retrying with video true');
    return openDevices(true, audio, timeoutMs, audioDeviceId);
  }
}

export async function acquireLocalStream(
  options: MediaConstraintsOptions,
  timeoutMs = MEDIA_WAIT_MS,
  onLate?: LateStream,
): Promise<MediaStream> {
  const video = options.video ? withDevice(CAMERA_CONSTRAINTS, options.videoDeviceId) : false;
  if (!options.video) {
    return openDevices(false, options.audio, timeoutMs, options.audioDeviceId, onLate);
  }
  return openCamera(options.audio, timeoutMs, options.audioDeviceId, video, onLate);
}

export async function acquireMicrophoneTrack(deviceId?: string): Promise<MediaStreamTrack> {
  let stream: MediaStream;
  try {
    stream = await openDevices(false, true, MEDIA_WAIT_MS, deviceId);
  } catch (cause) {
    // Some drivers (Bluetooth headsets, virtual devices) never answer a request
    // with processing constraints; a plain request opens them.
    if (!isMediaTimeout(cause) && !isOverconstrained(cause)) {
      throw cause;
    }
    console.info('[collab] microphone retry with plain audio');
    stream = await openUserMedia(false, deviceId ? { deviceId: { exact: deviceId } } : true, 8_000);
  }
  const track = stream.getAudioTracks()[0];
  if (!track) {
    throw new Error('no-microphone');
  }
  return track;
}

/**
 * Never blocks joining on a stuck permission prompt. Prefer camera+mic, then
 * mic only, then an empty stream the meeting controls can fill later.
 */
export async function acquireJoinStream(
  video: boolean,
  timeoutMs = MEDIA_WAIT_MS,
): Promise<MediaStream> {
  try {
    return await acquireLocalStream({ video, audio: true }, timeoutMs);
  } catch (cause) {
    if (isMediaTimeout(cause) || !video) {
      return emptyStream();
    }
    try {
      return await acquireLocalStream({ video: false, audio: true }, Math.min(timeoutMs, 2_000));
    } catch {
      return emptyStream();
    }
  }
}

export async function acquireCameraTrack(deviceId?: string): Promise<MediaStreamTrack> {
  const stream = await openCamera(
    false,
    MEDIA_WAIT_MS,
    undefined,
    withDevice(CAMERA_CONSTRAINTS, deviceId),
  );
  const track = stream.getVideoTracks()[0];
  if (!track) {
    throw new Error('no-camera');
  }
  return track;
}

export async function acquireScreenTrack(): Promise<MediaStreamTrack> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: SCREEN_CONSTRAINTS,
    audio: false,
  });
  const track = stream.getVideoTracks()[0];
  hintContent(track, 'detail');
  return track;
}

export function toggleTrack(stream: MediaStream, kind: 'audio' | 'video', enabled: boolean): void {
  const tracks = kind === 'audio' ? stream.getAudioTracks() : stream.getVideoTracks();
  for (const track of tracks) {
    track.enabled = enabled;
  }
}
