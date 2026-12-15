export type HandGestureType =
  | 'NONE'
  | 'OPEN_PALM'
  | 'PINCH'
  | 'CLOSED_FIST'
  | 'TWO_FINGERS';

export interface SharedHandControlState {
  active: boolean;
  gesture: HandGestureType;
  /** Smoothed camera rotation deltas accumulated between frames */
  azimuthDelta: number;
  polarDelta: number;
  /** Smoothed zoom delta accumulated between frames */
  zoomDelta: number;
  /** Normalized mirrored cursor position [0..1] in viewport space */
  cursorX01: number;
  cursorY01: number;
  /** Edge-triggered selection request emitted in TWO_FINGERS dwell/tap */
  selectionTriggerCount: number;
}

/**
 * Mutable reference read directly inside Three.js useFrame() to guarantee
 * zero React state updates per video or render frame.
 */
export const sharedHandControlRef: {current: SharedHandControlState} = {
  current: {
    active: false,
    gesture: 'NONE',
    azimuthDelta: 0,
    polarDelta: 0,
    zoomDelta: 0,
    cursorX01: 0.5,
    cursorY01: 0.5,
    selectionTriggerCount: 0,
  },
};

export function resetSharedHandControl(): void {
  sharedHandControlRef.current.active = false;
  sharedHandControlRef.current.gesture = 'NONE';
  sharedHandControlRef.current.azimuthDelta = 0;
  sharedHandControlRef.current.polarDelta = 0;
  sharedHandControlRef.current.zoomDelta = 0;
  sharedHandControlRef.current.cursorX01 = 0.5;
  sharedHandControlRef.current.cursorY01 = 0.5;
}
