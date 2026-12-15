import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type {CameraPermissionStatus, HandTrackingStatus} from '@/src/store/useTwinStore';
import {
  resetSharedHandControl,
  sharedHandControlRef,
  type HandGestureType,
} from './handControlRef';

const MEDIAPIPE_WASM_ROOT = '/vendor/mediapipe/wasm';
const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export interface HandTelemetryUpdate {
  cameraStatus?: CameraPermissionStatus;
  trackingStatus?: HandTrackingStatus;
  gestureLabel?: string;
  errorMessage?: string | null;
}

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(
  wrist: NormalizedLandmark,
  mcp: NormalizedLandmark,
  pip: NormalizedLandmark,
  tip: NormalizedLandmark,
  palmSize: number,
): boolean {
  const wristToTip = dist2D(wrist, tip);
  const wristToPip = dist2D(wrist, pip);
  const mcpToTip = dist2D(mcp, tip);
  return wristToTip > wristToPip * 1.12 && mcpToTip > palmSize * 0.45;
}

function isFingerCurled(
  wrist: NormalizedLandmark,
  pip: NormalizedLandmark,
  tip: NormalizedLandmark,
): boolean {
  return dist2D(wrist, tip) <= dist2D(wrist, pip) * 1.08;
}

export function classifyHandGesture(landmarks: NormalizedLandmark[]): HandGestureType {
  if (landmarks.length < 21) return 'NONE';

  const wrist = landmarks[0];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const indexPip = landmarks[6];
  const indexTip = landmarks[8];
  const middleMcp = landmarks[9];
  const middlePip = landmarks[10];
  const middleTip = landmarks[12];
  const ringMcp = landmarks[13];
  const ringPip = landmarks[14];
  const ringTip = landmarks[16];
  const pinkyMcp = landmarks[17];
  const pinkyPip = landmarks[18];
  const pinkyTip = landmarks[20];

  const palmSize = Math.max(0.05, dist2D(wrist, middleMcp));

  const indexExt = isFingerExtended(wrist, indexMcp, indexPip, indexTip, palmSize);
  const middleExt = isFingerExtended(wrist, middleMcp, middlePip, middleTip, palmSize);
  const ringExt = isFingerExtended(wrist, ringMcp, ringPip, ringTip, palmSize);
  const pinkyExt = isFingerExtended(wrist, pinkyMcp, pinkyPip, pinkyTip, palmSize);

  const indexCurled = isFingerCurled(wrist, indexPip, indexTip);
  const middleCurled = isFingerCurled(wrist, middlePip, middleTip);
  const ringCurled = isFingerCurled(wrist, ringPip, ringTip);
  const pinkyCurled = isFingerCurled(wrist, pinkyPip, pinkyTip);

  // 1. Closed fist -> pause camera movement
  if (indexCurled && middleCurled && ringCurled && pinkyCurled) {
    return 'CLOSED_FIST';
  }

  // 2. Pinch thumb & index finger -> zoom in/out
  const pinchDistance = dist2D(thumbTip, indexTip);
  if (pinchDistance / palmSize < 0.4 && (!ringCurled || middleExt)) {
    return 'PINCH';
  }

  // 3. Two fingers (index + middle extended, ring + pinky curled) -> selection mode
  if (indexExt && middleExt && ringCurled && pinkyCurled) {
    return 'TWO_FINGERS';
  }

  // 4. Open palm -> activate hand tracking & rotate camera
  const extendedCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
  if (extendedCount >= 3) {
    return 'OPEN_PALM';
  }

  return 'NONE';
}

export function gestureToDisplayLabel(gesture: HandGestureType): string {
  switch (gesture) {
    case 'OPEN_PALM':
      return 'Open Palm · Rotate Camera';
    case 'PINCH':
      return 'Pinch · Zoom In / Out';
    case 'CLOSED_FIST':
      return 'Closed Fist · Paused';
    case 'TWO_FINGERS':
      return 'Two Fingers · Selection Mode';
    default:
      return 'Searching for Hand';
  }
}

export class WebcamHandTrackingController {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private running = false;
  private lastVideoTime = -1;

  // EMA-smoothed kinematics
  private smoothPalmX = 0.5;
  private smoothPalmY = 0.5;
  private hasPrevPalm = false;
  private smoothPinchY = 0.5;
  private smoothPinchGap = 0.3;
  private hasPrevPinch = false;
  private smoothCursorX = 0.5;
  private smoothCursorY = 0.5;
  private lastSelectFireMs = 0;
  private twoFingerStableSinceMs = 0;

  // Gesture hysteresis to prevent flicker
  private stableGesture: HandGestureType = 'NONE';
  private candidateGesture: HandGestureType = 'NONE';
  private candidateFrames = 0;

  // Discrete telemetry throttling
  private lastReportedStatus: HandTrackingStatus | null = null;
  private lastReportedLabel = '';
  private lastTelemetryMs = 0;

  constructor(private readonly onTelemetry: (update: HandTelemetryUpdate) => void) {}

  async start(videoEl: HTMLVideoElement, overlayCanvas: HTMLCanvasElement | null): Promise<void> {
    this.stop();
    this.running = true;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.onTelemetry({
        cameraStatus: 'unavailable',
        trackingStatus: 'error',
        gestureLabel: 'Camera Unavailable',
        errorMessage: 'Browser mediaDevices.getUserMedia is not supported in this context.',
      });
      return;
    }

    this.onTelemetry({
      cameraStatus: 'requesting',
      trackingStatus: 'loading-model',
      gestureLabel: 'Requesting Camera',
      errorMessage: null,
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: {ideal: 640},
          height: {ideal: 480},
          facingMode: 'user',
        },
        audio: false,
      });

      if (!this.running) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.stream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      this.onTelemetry({
        cameraStatus: 'granted',
        trackingStatus: 'loading-model',
        gestureLabel: 'Loading Hand Landmarker',
      });

      if (!this.landmarker) {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
        if (!this.running) return;
        const baseOptions = {
          modelAssetPath: HAND_LANDMARKER_MODEL_URL,
        };
        const commonOpts = {
          runningMode: 'VIDEO' as const,
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        };
        try {
          this.landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {...baseOptions, delegate: 'GPU'},
            ...commonOpts,
          });
        } catch {
          if (!this.running) return;
          this.landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {...baseOptions, delegate: 'CPU'},
            ...commonOpts,
          });
        }
      }

      if (!this.running) return;

      sharedHandControlRef.current.active = true;
      this.onTelemetry({
        cameraStatus: 'granted',
        trackingStatus: 'searching',
        gestureLabel: 'Show Open Palm to Track',
        errorMessage: null,
      });

      const tick = () => {
        if (!this.running) return;
        this.processFrame(videoEl, overlayCanvas);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch (err) {
      const domErr = err as DOMException | Error;
      const name = (domErr as DOMException)?.name ?? '';
      const isDenied = name === 'NotAllowedError' || name === 'PermissionDeniedError';
      const isMissing = name === 'NotFoundError' || name === 'DevicesNotFoundError';
      this.stopStreamOnly();
      this.onTelemetry({
        cameraStatus: isDenied ? 'denied' : isMissing ? 'unavailable' : 'error',
        trackingStatus: 'error',
        gestureLabel: isDenied ? 'Permission Denied' : 'Tracking Error',
        errorMessage:
          domErr.message ||
          (isDenied
            ? 'Webcam permission was denied. Allow camera access or use Mouse Control.'
            : 'Unable to initialize webcam or hand tracking model.'),
      });
    }
  }

  private processFrame(videoEl: HTMLVideoElement, overlayCanvas: HTMLCanvasElement | null): void {
    if (!this.landmarker || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
      return;
    }

    if (videoEl.currentTime === this.lastVideoTime) {
      return;
    }
    this.lastVideoTime = videoEl.currentTime;

    const nowMs = performance.now();
    let result: HandLandmarkerResult;
    try {
      result = this.landmarker.detectForVideo(videoEl, nowMs);
    } catch {
      return;
    }

    const landmarks = result.landmarks?.[0];
    this.drawOverlay(overlayCanvas, videoEl.videoWidth, videoEl.videoHeight, landmarks);

    if (!landmarks || landmarks.length < 21) {
      this.hasPrevPalm = false;
      this.hasPrevPinch = false;
      this.twoFingerStableSinceMs = 0;
      this.stableGesture = 'NONE';
      sharedHandControlRef.current.gesture = 'NONE';
      this.emitDiscreteTelemetry('searching', 'No Hand in Frame', nowMs);
      return;
    }

    const rawGesture = classifyHandGesture(landmarks);
    if (rawGesture === this.candidateGesture) {
      this.candidateFrames++;
    } else {
      this.candidateGesture = rawGesture;
      this.candidateFrames = 1;
    }
    if (this.candidateFrames >= 3) {
      this.stableGesture = rawGesture;
    }

    const gesture = this.stableGesture;
    sharedHandControlRef.current.gesture = gesture;

    // Palm centroid (average of wrist + 4 finger MCPs) in mirrored screen coordinates [0..1]
    const palmRawX =
      1 -
      (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[13].x + landmarks[17].x) / 5;
    const palmRawY =
      (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[13].y + landmarks[17].y) / 5;

    const alpha = 0.28;
    if (!this.hasPrevPalm) {
      this.smoothPalmX = palmRawX;
      this.smoothPalmY = palmRawY;
      this.hasPrevPalm = true;
    } else {
      const prevX = this.smoothPalmX;
      const prevY = this.smoothPalmY;
      this.smoothPalmX = prevX + (palmRawX - prevX) * alpha;
      this.smoothPalmY = prevY + (palmRawY - prevY) * alpha;

      if (gesture === 'OPEN_PALM') {
        const dx = this.smoothPalmX - prevX;
        const dy = this.smoothPalmY - prevY;
        const deadzone = 0.0028;
        if (Math.abs(dx) > deadzone) {
          sharedHandControlRef.current.azimuthDelta += dx * 4.2;
        }
        if (Math.abs(dy) > deadzone) {
          sharedHandControlRef.current.polarDelta += dy * 2.8;
        }
      }
    }

    // Pinch zoom (thumb tip 4 & index tip 8)
    if (gesture === 'PINCH') {
      const pinchY = (landmarks[4].y + landmarks[8].y) * 0.5;
      const palmScale = Math.max(0.05, dist2D(landmarks[0], landmarks[9]));
      const pinchGap = dist2D(landmarks[4], landmarks[8]) / palmScale;
      if (!this.hasPrevPinch) {
        this.smoothPinchY = pinchY;
        this.smoothPinchGap = pinchGap;
        this.hasPrevPinch = true;
      } else {
        const prevPY = this.smoothPinchY;
        const prevGap = this.smoothPinchGap;
        this.smoothPinchY = prevPY + (pinchY - prevPY) * 0.3;
        this.smoothPinchGap = prevGap + (pinchGap - prevGap) * 0.3;
        const dyPinch = this.smoothPinchY - prevPY;
        const dGap = this.smoothPinchGap - prevGap;
        if (Math.abs(dyPinch) > 0.0025) {
          // Hand moves UP (dyPinch < 0) -> zoom in (zoomDelta < 0 shrinks camera distance)
          sharedHandControlRef.current.zoomDelta += dyPinch * 2.6;
        } else if (Math.abs(dGap) > 0.008) {
          sharedHandControlRef.current.zoomDelta -= dGap * 1.4;
        }
      }
    } else {
      this.hasPrevPinch = false;
    }

    // Two-finger selection mode -> mirrored index fingertip moves cursor reticle + dwell select
    if (gesture === 'TWO_FINGERS') {
      const tipX = 1 - landmarks[8].x;
      const tipY = landmarks[8].y;
      this.smoothCursorX += (tipX - this.smoothCursorX) * 0.32;
      this.smoothCursorY += (tipY - this.smoothCursorY) * 0.32;
      sharedHandControlRef.current.cursorX01 = Math.max(0.02, Math.min(0.98, this.smoothCursorX));
      sharedHandControlRef.current.cursorY01 = Math.max(0.05, Math.min(0.95, this.smoothCursorY));

      if (this.twoFingerStableSinceMs === 0) {
        this.twoFingerStableSinceMs = nowMs;
      } else if (nowMs - this.twoFingerStableSinceMs > 420 && nowMs - this.lastSelectFireMs > 950) {
        sharedHandControlRef.current.selectionTriggerCount++;
        this.lastSelectFireMs = nowMs;
      }
    } else {
      this.twoFingerStableSinceMs = 0;
    }

    if (gesture === 'CLOSED_FIST') {
      sharedHandControlRef.current.azimuthDelta = 0;
      sharedHandControlRef.current.polarDelta = 0;
      sharedHandControlRef.current.zoomDelta = 0;
    }

    const trackingStatus: HandTrackingStatus =
      gesture === 'CLOSED_FIST'
        ? 'paused-fist'
        : gesture === 'TWO_FINGERS'
          ? 'selection-mode'
          : gesture === 'NONE'
            ? 'searching'
            : 'tracking';

    this.emitDiscreteTelemetry(trackingStatus, gestureToDisplayLabel(gesture), nowMs);
  }

  private emitDiscreteTelemetry(
    status: HandTrackingStatus,
    label: string,
    nowMs: number,
  ): void {
    if (
      status !== this.lastReportedStatus ||
      (label !== this.lastReportedLabel && nowMs - this.lastTelemetryMs > 140)
    ) {
      this.lastReportedStatus = status;
      this.lastReportedLabel = label;
      this.lastTelemetryMs = nowMs;
      this.onTelemetry({
        trackingStatus: status,
        gestureLabel: label,
      });
    }
  }

  private drawOverlay(
    canvas: HTMLCanvasElement | null,
    width: number,
    height: number,
    landmarks?: NormalizedLandmark[],
  ): void {
    if (!canvas) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    if (!landmarks || landmarks.length < 21) return;

    const gesture = this.stableGesture;
    const strokeColor =
      gesture === 'CLOSED_FIST'
        ? '#f59e0b'
        : gesture === 'TWO_FINGERS'
          ? '#34d399'
          : gesture === 'PINCH'
            ? '#a78bfa'
            : '#38bdf8';

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = strokeColor;
    for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
      const a = landmarks[startIdx];
      const b = landmarks[endIdx];
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    }

    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.beginPath();
      ctx.arc(lm.x * width, lm.y * height, isTip ? 5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? '#f8fafc' : strokeColor;
      ctx.fill();
    }
  }

  private stopStreamOnly(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopStreamOnly();
    resetSharedHandControl();
    this.hasPrevPalm = false;
    this.hasPrevPinch = false;
    this.twoFingerStableSinceMs = 0;
    this.stableGesture = 'NONE';
    this.candidateGesture = 'NONE';
    this.candidateFrames = 0;
    this.lastReportedStatus = null;
    this.lastReportedLabel = '';
  }

  dispose(): void {
    this.stop();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
  }
}
