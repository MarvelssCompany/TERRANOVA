import {useMemo} from 'react';
import {type ThreeEvent} from '@react-three/fiber';
import * as THREE from 'three';
import {formatLatLon} from '@/src/geo/coordinates';
import type {EditableOverlayObject} from '@/src/providers/geospatialDataTypes';
import {useTwinStore, type InspectedFeature} from '@/src/store/useTwinStore';

function OverlayModelAssembly({category}: {category: EditableOverlayObject['category']}) {
  const palette = useMemo(
    () => ({
      concrete: new THREE.Color('#cbd5e1'),
      darkSteel: new THREE.Color('#334155'),
      glass: new THREE.Color('#38bdf8'),
      timber: new THREE.Color('#8b5a2b'),
      foliageA: new THREE.Color('#2f6f3e'),
      foliageB: new THREE.Color('#3d854b'),
      asphalt: new THREE.Color('#282d33'),
      marking: new THREE.Color('#e2e8f0'),
      accent: new THREE.Color('#f59e0b'),
      turf: new THREE.Color('#4a7c44'),
    }),
    [],
  );

  switch (category) {
    case 'building':
      return (
        <group>
          {/* Ground plinth */}
          <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
            <boxGeometry args={[14, 0.8, 12]} />
            <meshStandardMaterial color={palette.darkSteel} roughness={0.7} metalness={0.35} />
          </mesh>
          {/* Podium mass */}
          <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[12.4, 4.8, 10.4]} />
            <meshStandardMaterial color={palette.concrete} roughness={0.78} metalness={0.08} />
          </mesh>
          {/* Curtain-wall upper tower */}
          <mesh position={[-0.6, 10.1, -0.4]} castShadow receiveShadow>
            <boxGeometry args={[8.8, 9.0, 7.6]} />
            <meshStandardMaterial
              color={palette.glass}
              roughness={0.18}
              metalness={0.72}
              envMapIntensity={1.15}
            />
          </mesh>
          {/* Roof mechanical penthouse */}
          <mesh position={[-0.6, 15.1, -0.4]} castShadow receiveShadow>
            <boxGeometry args={[4.4, 1.0, 3.8]} />
            <meshStandardMaterial color={palette.darkSteel} roughness={0.55} metalness={0.5} />
          </mesh>
        </group>
      );

    case 'tree':
      return (
        <group>
          {/* Root flare / soil collar */}
          <mesh position={[0, 0.15, 0]} receiveShadow>
            <cylinderGeometry args={[0.9, 1.1, 0.3, 10]} />
            <meshStandardMaterial color="#4b3f33" roughness={0.95} />
          </mesh>
          {/* Tapered trunk */}
          <mesh position={[0, 2.2, 0]} castShadow>
            <cylinderGeometry args={[0.24, 0.42, 4.2, 8]} />
            <meshStandardMaterial color={palette.timber} roughness={0.9} />
          </mesh>
          {/* Multi-crown foliage cluster */}
          <mesh position={[0, 5.2, 0]} castShadow receiveShadow>
            <dodecahedronGeometry args={[2.3, 1]} />
            <meshStandardMaterial color={palette.foliageA} roughness={0.86} />
          </mesh>
          <mesh position={[1.1, 4.5, 0.7]} castShadow receiveShadow>
            <dodecahedronGeometry args={[1.55, 1]} />
            <meshStandardMaterial color={palette.foliageB} roughness={0.88} />
          </mesh>
          <mesh position={[-1.0, 4.7, -0.6]} castShadow receiveShadow>
            <dodecahedronGeometry args={[1.5, 1]} />
            <meshStandardMaterial color={palette.foliageA} roughness={0.87} />
          </mesh>
        </group>
      );

    case 'road':
      return (
        <group>
          {/* Sub-base */}
          <mesh position={[0, 0.12, 0]} receiveShadow>
            <boxGeometry args={[9.6, 0.24, 24]} />
            <meshStandardMaterial color={palette.concrete} roughness={0.88} />
          </mesh>
          {/* Asphalt carriageway */}
          <mesh position={[0, 0.26, 0]} receiveShadow>
            <boxGeometry args={[7.4, 0.08, 24]} />
            <meshStandardMaterial color={palette.asphalt} roughness={0.82} metalness={0.04} />
          </mesh>
          {/* Dashed center lane markings */}
          {[-7, 0, 7].map((zOff) => (
            <mesh key={zOff} position={[0, 0.32, zOff]}>
              <boxGeometry args={[0.24, 0.02, 3.6]} />
              <meshStandardMaterial color={palette.marking} roughness={0.6} />
            </mesh>
          ))}
        </group>
      );

    case 'park':
      return (
        <group>
          {/* Landscaped turf bed */}
          <mesh position={[0, 0.16, 0]} receiveShadow>
            <boxGeometry args={[18, 0.32, 16]} />
            <meshStandardMaterial color={palette.turf} roughness={0.92} />
          </mesh>
          {/* Paved central plaza cross-walk */}
          <mesh position={[0, 0.34, 0]} receiveShadow>
            <cylinderGeometry args={[3.6, 3.8, 0.08, 20]} />
            <meshStandardMaterial color={palette.concrete} roughness={0.8} />
          </mesh>
          {/* Two park trees */}
          {[
            [-5.5, -4.5],
            [5.5, 4.5],
          ].map(([tx, tz], i) => (
            <group key={i} position={[tx, 0.3, tz]}>
              <mesh position={[0, 1.5, 0]} castShadow>
                <cylinderGeometry args={[0.18, 0.26, 3.0, 7]} />
                <meshStandardMaterial color={palette.timber} roughness={0.9} />
              </mesh>
              <mesh position={[0, 3.6, 0]} castShadow>
                <dodecahedronGeometry args={[1.65, 1]} />
                <meshStandardMaterial color={palette.foliageB} roughness={0.86} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case 'infrastructure':
      return (
        <group>
          {/* Substation / transit utility concrete pad */}
          <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
            <boxGeometry args={[10, 0.6, 8]} />
            <meshStandardMaterial color={palette.concrete} roughness={0.82} />
          </mesh>
          {/* Transformer / solar canopy frame */}
          <mesh position={[-2.2, 2.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[3.4, 3.2, 4.2]} />
            <meshStandardMaterial color={palette.darkSteel} roughness={0.45} metalness={0.65} />
          </mesh>
          {/* Solar / clean-energy array deck */}
          <mesh position={[2.0, 2.7, 0]} rotation={[0.25, 0, 0]} castShadow>
            <boxGeometry args={[3.8, 0.18, 5.2]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.25} metalness={0.75} />
          </mesh>
          <mesh position={[2.0, 1.4, 0]} castShadow>
            <cylinderGeometry args={[0.22, 0.28, 2.4, 8]} />
            <meshStandardMaterial color={palette.darkSteel} roughness={0.5} metalness={0.6} />
          </mesh>
        </group>
      );

    case 'sensor':
    default:
      return (
        <group>
          {/* Base pedestal */}
          <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.85, 1.0, 0.5, 12]} />
            <meshStandardMaterial color={palette.concrete} roughness={0.78} />
          </mesh>
          {/* Telemetry mast */}
          <mesh position={[0, 3.1, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.18, 5.4, 10]} />
            <meshStandardMaterial color={palette.darkSteel} roughness={0.38} metalness={0.78} />
          </mesh>
          {/* Sensor housing + status beacon */}
          <mesh position={[0, 5.8, 0]} castShadow>
            <boxGeometry args={[1.1, 0.75, 1.1]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.3} />
          </mesh>
          <mesh position={[0, 6.4, 0]}>
            <sphereGeometry args={[0.3, 12, 12]} />
            <meshStandardMaterial
              color={palette.accent}
              emissive={palette.accent}
              emissiveIntensity={0.8}
              roughness={0.25}
            />
          </mesh>
        </group>
      );
  }
}

function EditableOverlayItem({
  obj,
  isSelected,
  onSelect,
}: {
  obj: EditableOverlayObject;
  isSelected: boolean;
  onSelect: (obj: EditableOverlayObject, payload: InspectedFeature) => void;
}) {
  const inspectPayload = useMemo<InspectedFeature>(() => {
    const formatted = formatLatLon(obj.wgs84.lat, obj.wgs84.lon, 5);
    return {
      id: obj.id,
      category: 'user-overlay',
      provenance: 'user-imported',
      title: obj.name,
      subtitle: `TERRA NOVA User Overlay · ${obj.category}`,
      localPosition: obj.localPosition,
      wgs84: obj.wgs84,
      metrics: [
        {label: 'Category', value: obj.category},
        {label: 'Scale', value: `${obj.scale.toFixed(2)}×`},
        {label: 'Rotation', value: `${Math.round((obj.rotationY * 180) / Math.PI)}°`},
        {label: 'Anchor WGS84', value: `${formatted.latStr}`},
      ],
    };
  }, [obj]);

  return (
    <group
      position={obj.localPosition}
      rotation={[0, obj.rotationY, 0]}
      scale={obj.scale}
      userData={{inspectFeature: inspectPayload}}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect(obj, inspectPayload);
      }}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <OverlayModelAssembly category={obj.category} />
      {isSelected && (
        <mesh position={[0, 0.35, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[8.4, 9.6, 36]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}

export function EditableOverlayLayer() {
  const showUserOverlays = useTwinStore((s) => s.layers.userOverlays);
  const editableObjects = useTwinStore((s) => s.editableObjects);
  const selectedEditableId = useTwinStore((s) => s.selectedEditableId);
  const setSelectedEditableId = useTwinStore((s) => s.setSelectedEditableId);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);

  if (!showUserOverlays || editableObjects.length === 0) return null;

  return (
    <group name="terranova-independent-user-overlays">
      {editableObjects.map((obj) => (
        <EditableOverlayItem
          key={obj.id}
          obj={obj}
          isSelected={selectedEditableId === obj.id}
          onSelect={(item, payload) => {
            setSelectedEditableId(item.id);
            setInspectedFeature(payload);
          }}
        />
      ))}
    </group>
  );
}
