import {useEffect, useRef} from 'react';
import {useFrame, useThree} from '@react-three/fiber';
import {OrbitControls} from '@react-three/drei';
import * as THREE from 'three';
import type {OrbitControls as OrbitControlsImpl} from 'three-stdlib';
import {threeLocalToWgs84} from '@/src/geo/coordinates';
import {isSoftwareWebGL} from '@/src/engine/qualityConfig';
import {
  useTwinStore,
  type CameraPreset,
  type InspectedFeature,
} from '@/src/store/useTwinStore';
import {sharedHandControlRef} from '@/src/vision/handControlRef';

interface CameraViewTarget {
  position: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: Record<CameraPreset, CameraViewTarget> = {
  aerial: {
    position: [155, 112, 185],
    target: [0, 14, -10],
  },
  district: {
    position: [-145, 76, 130],
    target: [0, 18, -18],
  },
  street: {
    position: [-18, 4.2, 64],
    target: [12, 14, -36],
  },
  waterfront: {
    position: [118, 28, 224],
    target: [-8, 16, 40],
  },
  topdown: {
    position: [0, 290, 16],
    target: [0, 0, -10],
  },
};

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _spherical = new THREE.Spherical();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

function findInspectableFeature(obj: THREE.Object3D | null): InspectedFeature | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (curr.userData && curr.userData.inspectFeature) {
      return curr.userData.inspectFeature as InspectedFeature;
    }
    curr = curr.parent;
  }
  return null;
}

export function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const {camera, scene} = useThree();
  const anchor = useTwinStore((s) => s.anchor);
  const cameraPreset = useTwinStore((s) => s.cameraPreset);
  const cameraRequestNonce = useTwinStore((s) => s.cameraRequestNonce);
  const handControlEnabled = useTwinStore((s) => s.handControlEnabled);
  const handInputMode = useTwinStore((s) => s.handInputMode);
  const setLiveCameraWgs84 = useTwinStore((s) => s.setLiveCameraWgs84);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);

  const transitionActive = useRef(false);
  const lastReportTime = useRef(0);
  const lastSelectionCount = useRef(sharedHandControlRef.current.selectionTriggerCount);
  const softwareGl = isSoftwareWebGL();

  // Trigger smooth camera transition whenever preset or anchor changes
  useEffect(() => {
    const view = CAMERA_PRESETS[cameraPreset];
    _desiredPos.set(...view.position);
    _desiredTarget.set(...view.target);
    transitionActive.current = true;
  }, [cameraPreset, cameraRequestNonce, anchor.id]);

  // Cancel automated flight immediately when the user grabs the controls
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const handleStart = () => {
      transitionActive.current = false;
    };
    controls.addEventListener('start', handleStart);
    return () => {
      controls.removeEventListener('start', handleStart);
    };
  }, []);

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const dt = Math.min(delta, 0.05);

    // Apply hand gesture camera motion (decoupled from React render cycle)
    const hand = sharedHandControlRef.current;
    const handActive =
      handControlEnabled && hand.active && handInputMode !== 'mouse-only';

    if (handActive) {
      const hasRotation =
        Math.abs(hand.azimuthDelta) > 1e-5 || Math.abs(hand.polarDelta) > 1e-5;
      const hasZoom = Math.abs(hand.zoomDelta) > 1e-5;

      if ((hasRotation || hasZoom) && hand.gesture !== 'CLOSED_FIST') {
        transitionActive.current = false;

        _offset.copy(camera.position).sub(controls.target);
        _spherical.setFromVector3(_offset);

        _spherical.theta -= hand.azimuthDelta;
        _spherical.phi = THREE.MathUtils.clamp(
          _spherical.phi + hand.polarDelta,
          0.08,
          Math.PI * 0.48,
        );
        if (hasZoom) {
          const zoomFactor = THREE.MathUtils.clamp(1 + hand.zoomDelta, 0.72, 1.38);
          _spherical.radius = THREE.MathUtils.clamp(_spherical.radius * zoomFactor, 8, 4200);
        }

        _offset.setFromSpherical(_spherical);
        camera.position.copy(controls.target).add(_offset);
      }

      // Consume accumulated deltas cleanly each frame
      hand.azimuthDelta = 0;
      hand.polarDelta = 0;
      hand.zoomDelta = 0;

      // Edge-triggered Two-Finger Selection Raycast
      if (hand.selectionTriggerCount !== lastSelectionCount.current) {
        lastSelectionCount.current = hand.selectionTriggerCount;
        _ndc.set(hand.cursorX01 * 2 - 1, -(hand.cursorY01 * 2 - 1));
        _raycaster.setFromCamera(_ndc, camera);
        const hits = _raycaster.intersectObjects(scene.children, true);
        for (const hit of hits) {
          const feature = findInspectableFeature(hit.object);
          if (feature) {
            setInspectedFeature(feature);
            break;
          }
        }
      }
    } else {
      hand.azimuthDelta = 0;
      hand.polarDelta = 0;
      hand.zoomDelta = 0;
      lastSelectionCount.current = hand.selectionTriggerCount;
    }

    if (transitionActive.current) {
      const lambda = 4.8;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, lambda, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, lambda, dt);

      if (
        camera.position.distanceTo(_desiredPos) < 0.35 &&
        controls.target.distanceTo(_desiredTarget) < 0.25
      ) {
        transitionActive.current = false;
      }
    }

    // Clamp camera above ground / water level
    if (camera.position.y < 1.6) {
      camera.position.y = 1.6;
    }

    controls.update();

    // Throttled live WGS84 coordinate telemetry (~5 Hz)
    if (state.clock.elapsedTime - lastReportTime.current > 0.2) {
      lastReportTime.current = state.clock.elapsedTime;
      const wgs = threeLocalToWgs84(
        {
          x: controls.target.x,
          y: Math.max(0, camera.position.y),
          z: controls.target.z,
        },
        anchor,
      );
      setLiveCameraWgs84({
        lat: wgs.lat,
        lon: wgs.lon,
        heightM: camera.position.y + anchor.heightM,
      });
    }
  });

  const pointerControlsEnabled = !(handControlEnabled && handInputMode === 'hand-only');

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={pointerControlsEnabled}
      enableDamping={!softwareGl}
      dampingFactor={0.07}
      rotateSpeed={0.68}
      panSpeed={0.85}
      zoomSpeed={1.05}
      minDistance={6}
      maxDistance={4200}
      minPolarAngle={0.04}
      maxPolarAngle={Math.PI * 0.482}
      screenSpacePanning={false}
    />
  );
}
