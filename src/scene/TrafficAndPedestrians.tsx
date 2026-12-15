import {useEffect, useMemo, useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import type {QualitySettings} from '@/src/engine/qualityConfig';
import {useTwinStore} from '@/src/store/useTwinStore';
import type {TrafficRoute} from './urbanDistrictData';

interface TrafficAndPedestriansProps {
  trafficRoutes: TrafficRoute[];
  pedestrianLoops: Array<{x: number; z: number; halfW: number; halfD: number}>;
  quality: QualitySettings;
  showVehicles: boolean;
  showPedestrians: boolean;
}

const VEHICLE_COLORS = ['#dce1e6', '#2c333b', '#475569', '#1e293b', '#64748b', '#7c2d12', '#1e3a5f'];
const PEDESTRIAN_COATS = ['#334155', '#475569', '#1f2937', '#6b7280', '#57534e', '#293241', '#4b5563'];

// Pre-allocated scratch helpers (zero GC inside useFrame)
const _dummy = new THREE.Object3D();
const _wheelOffsets: ReadonlyArray<[number, number]> = [
  [-0.88, -1.35],
  [0.88, -1.35],
  [-0.88, 1.35],
  [0.88, 1.35],
];

interface VehicleAgent {
  routeIdx: number;
  progress: number; // [0..1] along route
  speedMps: number;
}

interface PedestrianAgent {
  loopIdx: number;
  perimeterT: number; // [0..4] around block sides
  speedMps: number;
  phase: number;
}

export function TrafficAndPedestrians({
  trafficRoutes,
  pedestrianLoops,
  quality,
  showVehicles,
  showPedestrians,
}: TrafficAndPedestriansProps) {
  const simulationRunning = useTwinStore((s) => s.simulationRunning);

  const carBodyRef = useRef<THREE.InstancedMesh>(null);
  const carCabinRef = useRef<THREE.InstancedMesh>(null);
  const carWheelRef = useRef<THREE.InstancedMesh>(null);

  const pedTorsoRef = useRef<THREE.InstancedMesh>(null);
  const pedLegsRef = useRef<THREE.InstancedMesh>(null);
  const pedHeadRef = useRef<THREE.InstancedMesh>(null);

  const carBodyMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.24,
        metalness: 0.68,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
      }),
    [],
  );
  const carGlassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#1e293b',
        roughness: 0.1,
        metalness: 0.3,
        clearcoat: 1.0,
      }),
    [],
  );
  const tireMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#18181b',
        roughness: 0.88,
        metalness: 0.05,
      }),
    [],
  );
  const pedTorsoMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.85,
        metalness: 0.02,
      }),
    [],
  );
  const pedLegMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#1f2937',
        roughness: 0.9,
        metalness: 0.0,
      }),
    [],
  );
  const pedHeadMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#d4a383',
        roughness: 0.72,
        metalness: 0.0,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      carBodyMat.dispose();
      carGlassMat.dispose();
      tireMat.dispose();
      pedTorsoMat.dispose();
      pedLegMat.dispose();
      pedHeadMat.dispose();
    };
  }, [carBodyMat, carGlassMat, tireMat, pedTorsoMat, pedLegMat, pedHeadMat]);

  const vehicleAgents = useMemo<VehicleAgent[]>(() => {
    const count = quality.vehicleCount;
    const agents: VehicleAgent[] = [];
    for (let i = 0; i < count; i++) {
      agents.push({
        routeIdx: i % Math.max(1, trafficRoutes.length),
        progress: ((i * 0.37) % 1),
        speedMps: 8.5 + (i % 5) * 1.4, // ~30-50 km/h urban speed
      });
    }
    return agents;
  }, [quality.vehicleCount, trafficRoutes.length]);

  const pedestrianAgents = useMemo<PedestrianAgent[]>(() => {
    const count = quality.pedestrianCount;
    const agents: PedestrianAgent[] = [];
    for (let i = 0; i < count; i++) {
      agents.push({
        loopIdx: i % Math.max(1, pedestrianLoops.length),
        perimeterT: (i * 0.61) % 4,
        speedMps: 1.25 + (i % 4) * 0.12, // ~4.5-5.5 km/h walking speed
        phase: i * 1.3,
      });
    }
    return agents;
  }, [quality.pedestrianCount, pedestrianLoops.length]);

  // Initialize instance colors once per vehicle/pedestrian count change
  useEffect(() => {
    if (carBodyRef.current) {
      const c = new THREE.Color();
      vehicleAgents.forEach((_, idx) => {
        c.set(VEHICLE_COLORS[idx % VEHICLE_COLORS.length]);
        carBodyRef.current!.setColorAt(idx, c);
      });
      if (carBodyRef.current.instanceColor) {
        carBodyRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (pedTorsoRef.current) {
      const c = new THREE.Color();
      pedestrianAgents.forEach((_, idx) => {
        c.set(PEDESTRIAN_COATS[idx % PEDESTRIAN_COATS.length]);
        pedTorsoRef.current!.setColorAt(idx, c);
      });
      if (pedTorsoRef.current.instanceColor) {
        pedTorsoRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [vehicleAgents, pedestrianAgents]);

  // Synchronize initial positions immediately and animate at 60fps
  useFrame((state, delta) => {
    const dt = simulationRunning ? Math.min(delta, 0.05) : 0;
    const elapsed = state.clock.elapsedTime;

    if (showVehicles && carBodyRef.current && carCabinRef.current && carWheelRef.current) {
      for (let i = 0; i < vehicleAgents.length; i++) {
        const agent = vehicleAgents[i];
        const route = trafficRoutes[agent.routeIdx];
        if (!route) continue;

        const span = route.maxCoord - route.minCoord;
        if (dt > 0) {
          agent.progress = (agent.progress + (agent.speedMps * dt) / span) % 1;
        }

        const along =
          route.direction === 1
            ? route.minCoord + agent.progress * span
            : route.maxCoord - agent.progress * span;

        const vx = route.axis === 'x' ? along : route.fixedCoord;
        const vz = route.axis === 'z' ? along : route.fixedCoord;
        const yaw =
          route.axis === 'x'
            ? route.direction === 1
              ? Math.PI / 2
              : -Math.PI / 2
            : route.direction === 1
              ? 0
              : Math.PI;

        // Lower Chassis (grounded on y = 0.02 road surface)
        _dummy.position.set(vx, 0.56, vz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        carBodyRef.current.setMatrixAt(i, _dummy.matrix);

        // Cabin Glasshouse
        _dummy.position.set(vx - Math.sin(yaw) * 0.18, 1.08, vz - Math.cos(yaw) * 0.18);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.updateMatrix();
        carCabinRef.current.setMatrixAt(i, _dummy.matrix);

        // 4 Wheels
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        for (let w = 0; w < 4; w++) {
          const [lx, lz] = _wheelOffsets[w];
          const wx = vx + lx * cosY + lz * sinY;
          const wz = vz - lx * sinY + lz * cosY;
          _dummy.position.set(wx, 0.34, wz);
          _dummy.rotation.set(0, yaw, Math.PI / 2);
          _dummy.updateMatrix();
          carWheelRef.current.setMatrixAt(i * 4 + w, _dummy.matrix);
        }
      }
      carBodyRef.current.instanceMatrix.needsUpdate = true;
      carCabinRef.current.instanceMatrix.needsUpdate = true;
      carWheelRef.current.instanceMatrix.needsUpdate = true;
    }

    if (showPedestrians && pedTorsoRef.current && pedLegsRef.current && pedHeadRef.current) {
      for (let i = 0; i < pedestrianAgents.length; i++) {
        const ped = pedestrianAgents[i];
        const loop = pedestrianLoops[ped.loopIdx];
        if (!loop) continue;

        const perimeterLen = (loop.halfW * 2 + loop.halfD * 2);
        if (dt > 0) {
          ped.perimeterT = (ped.perimeterT + (ped.speedMps * dt * 4) / perimeterLen) % 4;
        }

        const t = ped.perimeterT;
        let px = loop.x;
        let pz = loop.z;
        let yaw = 0;

        if (t < 1) {
          px = loop.x - loop.halfW + t * loop.halfW * 2;
          pz = loop.z - loop.halfD;
          yaw = Math.PI / 2;
        } else if (t < 2) {
          px = loop.x + loop.halfW;
          pz = loop.z - loop.halfD + (t - 1) * loop.halfD * 2;
          yaw = 0;
        } else if (t < 3) {
          px = loop.x + loop.halfW - (t - 2) * loop.halfW * 2;
          pz = loop.z + loop.halfD;
          yaw = -Math.PI / 2;
        } else {
          px = loop.x - loop.halfW;
          pz = loop.z + loop.halfD - (t - 3) * loop.halfD * 2;
          yaw = Math.PI;
        }

        const strideBob = simulationRunning ? Math.abs(Math.sin(elapsed * 5.2 + ped.phase)) * 0.04 : 0;
        const baseSidewalkY = 0.165;

        // Legs
        _dummy.position.set(px, baseSidewalkY + 0.42, pz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        pedLegsRef.current.setMatrixAt(i, _dummy.matrix);

        // Torso
        _dummy.position.set(px, baseSidewalkY + 1.12 + strideBob, pz);
        _dummy.updateMatrix();
        pedTorsoRef.current.setMatrixAt(i, _dummy.matrix);

        // Head
        _dummy.position.set(px, baseSidewalkY + 1.62 + strideBob, pz);
        _dummy.updateMatrix();
        pedHeadRef.current.setMatrixAt(i, _dummy.matrix);
      }

      pedLegsRef.current.instanceMatrix.needsUpdate = true;
      pedTorsoRef.current.instanceMatrix.needsUpdate = true;
      pedHeadRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="urban-mobility">
      {showVehicles && (
        <group name="instanced-vehicles">
          <instancedMesh
            key={`car-body-${vehicleAgents.length}`}
            ref={carBodyRef}
            args={[undefined, undefined, vehicleAgents.length]}
            castShadow
            receiveShadow
            frustumCulled={false}
            material={carBodyMat}
          >
            <boxGeometry args={[1.86, 0.62, 4.35]} />
          </instancedMesh>
          <instancedMesh
            key={`car-cabin-${vehicleAgents.length}`}
            ref={carCabinRef}
            args={[undefined, undefined, vehicleAgents.length]}
            castShadow
            frustumCulled={false}
            material={carGlassMat}
          >
            <boxGeometry args={[1.56, 0.5, 2.25]} />
          </instancedMesh>
          <instancedMesh
            key={`car-wheel-${vehicleAgents.length}`}
            ref={carWheelRef}
            args={[undefined, undefined, vehicleAgents.length * 4]}
            castShadow
            frustumCulled={false}
            material={tireMat}
          >
            <cylinderGeometry args={[0.33, 0.33, 0.24, 12]} />
          </instancedMesh>
        </group>
      )}

      {showPedestrians && (
        <group name="instanced-pedestrians">
          <instancedMesh
            key={`ped-legs-${pedestrianAgents.length}`}
            ref={pedLegsRef}
            args={[undefined, undefined, pedestrianAgents.length]}
            castShadow
            frustumCulled={false}
            material={pedLegMat}
          >
            <capsuleGeometry args={[0.13, 0.62, 4, 8]} />
          </instancedMesh>
          <instancedMesh
            key={`ped-torso-${pedestrianAgents.length}`}
            ref={pedTorsoRef}
            args={[undefined, undefined, pedestrianAgents.length]}
            castShadow
            frustumCulled={false}
            material={pedTorsoMat}
          >
            <capsuleGeometry args={[0.17, 0.44, 4, 8]} />
          </instancedMesh>
          <instancedMesh
            key={`ped-head-${pedestrianAgents.length}`}
            ref={pedHeadRef}
            args={[undefined, undefined, pedestrianAgents.length]}
            castShadow
            frustumCulled={false}
            material={pedHeadMat}
          >
            <sphereGeometry args={[0.12, 10, 10]} />
          </instancedMesh>
        </group>
      )}
    </group>
  );
}
