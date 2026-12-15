import {useEffect, useRef} from 'react';
import {Camera, CameraOff, Hand, PauseCircle, MousePointer, X} from 'lucide-react';
import {useTwinStore, type HandInputMode} from '@/src/store/useTwinStore';
import {WebcamHandTrackingController} from '@/src/vision/handTrackingService';

const INPUT_MODES: Array<{id: HandInputMode; label: string}> = [
  {id: 'hybrid', label: 'Mouse + Hand'},
  {id: 'hand-only', label: 'Hand Only'},
  {id: 'mouse-only', label: 'Mouse Only'},
];

const PERMISSION_LABELS: Record<string, string> = {
  idle: 'Idle',
  requesting: 'Requesting permission...',
  granted: 'Camera granted',
  denied: 'Permission denied',
  unavailable: 'Camera unavailable',
  error: 'Camera error',
};

const TRACKING_LABELS: Record<string, {text: string; color: string}> = {
  inactive: {text: 'Inactive', color: 'text-slate-400'},
  'loading-model': {text: 'Loading model...', color: 'text-sky-300'},
  searching: {text: 'Searching for hand', color: 'text-amber-300'},
  tracking: {text: 'Tracking active', color: 'text-sky-300'},
  'paused-fist': {text: 'Paused (Closed fist)', color: 'text-amber-300'},
  'selection-mode': {text: 'Selection mode', color: 'text-emerald-300'},
  error: {text: 'Error', color: 'text-rose-400'},
};

export function HandControlPanel() {
  const handControlOpen = useTwinStore((s) => s.handControlOpen);
  const setHandControlOpen = useTwinStore((s) => s.setHandControlOpen);
  const handControlEnabled = useTwinStore((s) => s.handControlEnabled);
  const setHandControlEnabled = useTwinStore((s) => s.setHandControlEnabled);
  const handInputMode = useTwinStore((s) => s.handInputMode);
  const setHandInputMode = useTwinStore((s) => s.setHandInputMode);
  const handCameraStatus = useTwinStore((s) => s.handCameraStatus);
  const handTrackingStatus = useTwinStore((s) => s.handTrackingStatus);
  const activeGestureLabel = useTwinStore((s) => s.activeGestureLabel);
  const handErrorMessage = useTwinStore((s) => s.handErrorMessage);
  const setHandTelemetry = useTwinStore((s) => s.setHandTelemetry);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<WebcamHandTrackingController | null>(null);

  useEffect(() => {
    const controller = new WebcamHandTrackingController((update) => {
      setHandTelemetry(update);
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [setHandTelemetry]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;

    if (handControlEnabled && videoRef.current) {
      void controller.start(videoRef.current, canvasRef.current);
    } else {
      controller.stop();
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx && canvasRef.current) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      setHandTelemetry({
        cameraStatus: 'idle',
        trackingStatus: 'inactive',
        gestureLabel: 'Inactive',
        errorMessage: null,
      });
    }
  }, [handControlEnabled, setHandTelemetry]);

  if (!handControlOpen && !handControlEnabled) return null;

  const trackingBadge = TRACKING_LABELS[handTrackingStatus] ?? TRACKING_LABELS.inactive;

  return (
    <section
      aria-label="Hand Gesture Control Panel"
      aria-hidden={!handControlOpen}
      className={
        handControlOpen
          ? 'pointer-events-auto fixed top-14 left-4 z-30 w-[min(320px,calc(100vw-2rem))] rounded-xl border border-white/12 bg-[#0b0f14]/96 p-3.5 shadow-2xl'
          : 'pointer-events-none fixed -left-[9999px] top-0 h-px w-px overflow-hidden opacity-0'
      }
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Hand className="h-4 w-4 text-sky-400" />
          <h2 className="font-display text-xs font-semibold tracking-wide text-slate-100 uppercase">
            Hand Control
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close Hand Control panel"
          onClick={() => setHandControlOpen(false)}
          className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Enable / Disable Webcam Toggle */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setHandControlEnabled(!handControlEnabled)}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            handControlEnabled
              ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40 hover:bg-rose-500/30'
              : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
          }`}
        >
          {handControlEnabled ? (
            <>
              <CameraOff className="h-3.5 w-3.5" />
              <span>Disable Hand Tracking</span>
            </>
          ) : (
            <>
              <Camera className="h-3.5 w-3.5" />
              <span>Enable Webcam Tracking</span>
            </>
          )}
        </button>
      </div>

      {/* Control Mode Selection */}
      <div className="mt-2.5">
        <div className="mb-1 text-[10px] font-medium text-slate-400 uppercase">Input Mode</div>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/5 p-0.5">
          {INPUT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setHandInputMode(m.id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition whitespace-nowrap ${
                handInputMode === m.id
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mirrored Webcam Video + Landmark Canvas Preview */}
      <div className="relative mt-2.5 aspect-[4/3] w-full overflow-hidden rounded-lg border border-white/10 bg-[#05080d]">
        <video
          ref={videoRef}
          muted
          playsInline
          className={`h-full w-full -scale-x-100 object-cover ${
            handControlEnabled ? 'opacity-90' : 'opacity-0'
          }`}
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover"
        />
        {!handControlEnabled && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
            <Camera className="h-6 w-6 text-slate-500" />
            <p className="mt-1.5 text-[11px] text-slate-400">
              Enable webcam tracking to preview landmarks locally in-browser.
            </p>
          </div>
        )}
        {handControlEnabled && (
          <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between rounded bg-[#0b0f14]/88 px-2 py-1 text-[10px] border border-white/10">
            <span className="truncate font-medium text-slate-200">{activeGestureLabel}</span>
          </div>
        )}
      </div>

      {/* Permission & Tracking Status */}
      <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px]">
        <div>
          <div className="text-[10px] text-slate-500">Camera Permission</div>
          <div className="font-medium text-slate-200">
            {PERMISSION_LABELS[handCameraStatus] ?? handCameraStatus}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Tracking Status</div>
          <div className={`font-medium ${trackingBadge.color}`}>{trackingBadge.text}</div>
        </div>
      </div>

      {handErrorMessage && (
        <div className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
          {handErrorMessage}
        </div>
      )}

      {/* Compact Gesture Legend */}
      <div className="mt-2.5 space-y-1 border-t border-white/10 pt-2 text-[11px] text-slate-400">
        <div className="flex items-center justify-between">
          <span className="text-slate-200">Open palm + move</span>
          <span>Activate &amp; rotate camera</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-200">Pinch thumb &amp; index</span>
          <span>Move up/down to zoom</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-slate-200">
            <PauseCircle className="h-3 w-3 text-amber-400" /> Closed fist
          </span>
          <span>Pause camera movement</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-slate-200">
            <MousePointer className="h-3 w-3 text-emerald-400" /> Two fingers
          </span>
          <span>Point &amp; dwell to inspect</span>
        </div>
      </div>
    </section>
  );
}
