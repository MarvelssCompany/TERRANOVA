import {useMemo, useState} from 'react';
import * as THREE from 'three';
import type {ThreeEvent} from '@react-three/fiber';
import type {UrbanMaterialLibrary} from '@/src/engine/pbrMaterials';
import {useTwinStore} from '@/src/store/useTwinStore';
import type {BuildingSpec, FacadeMaterialType} from './urbanDistrictData';

interface ArchitecturalBuildingsProps {
  buildings: BuildingSpec[];
  materials: UrbanMaterialLibrary;
}

function getShaftMaterial(
  type: FacadeMaterialType,
  materials: UrbanMaterialLibrary,
): THREE.Material {
  switch (type) {
    case 'blue-glass':
      return materials.glassBlueSteel;
    case 'bronze-glass':
      return materials.glassBronze;
    case 'emerald-glass':
      return materials.glassEmerald;
    case 'limestone':
      return materials.limestone;
    case 'terracotta-brick':
      return materials.terracottaBrick;
    case 'warm-concrete':
    default:
      return materials.concreteWarm;
  }
}

function ArchitecturalBuilding({
  spec,
  materials,
  isSelected,
  onSelect,
}: {
  spec: BuildingSpec;
  materials: UrbanMaterialLibrary;
  isSelected: boolean;
  onSelect: (spec: BuildingSpec) => void;
}) {
  const [hovered, setHovered] = useState(false);

  const shaftMaterial = useMemo(
    () => getShaftMaterial(spec.facadeMaterial, materials),
    [spec.facadeMaterial, materials],
  );

  const podiumMaterial =
    spec.facadeMaterial === 'terracotta-brick' ? materials.limestone : materials.concreteCool;

  const isStepped = spec.archetype === 'stepped-highrise';
  const mainShaftH = isStepped
    ? (spec.heightM - spec.podiumHeightM) * 0.65
    : spec.heightM - spec.podiumHeightM;
  const upperTierH = isStepped ? (spec.heightM - spec.podiumHeightM) * 0.35 : 0;

  const shaftW = spec.width * 0.92;
  const shaftD = spec.depth * 0.92;
  const upperW = shaftW * 0.72;
  const upperD = shaftD * 0.72;

  // Floor slab spandrel cornice spacing (every 3 floors for crisp architectural reading)
  const bandStep = Math.max(11, Math.round(mainShaftH / Math.max(2, Math.floor(spec.floors / 3))));
  const corniceHeights = useMemo(() => {
    const heights: number[] = [];
    for (let y = spec.podiumHeightM + bandStep; y < spec.podiumHeightM + mainShaftH - 2; y += bandStep) {
      heights.push(y);
    }
    return heights;
  }, [spec.podiumHeightM, mainShaftH, bandStep]);

  // Vertical facade mullions/pilasters on the wide elevation
  const finOffsets = useMemo(() => {
    if (!spec.hasVerticalFins) return [];
    const count = Math.max(3, Math.floor(shaftW / 5.5));
    const arr: number[] = [];
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      arr.push((t - 0.5) * (shaftW - 1.2));
    }
    return arr;
  }, [spec.hasVerticalFins, shaftW]);

  const inspectPayload = useMemo(
    () => ({
      id: spec.id,
      category: 'building' as const,
      provenance: 'procedural-fallback' as const,
      title: spec.name,
      subtitle: `${spec.archetype.replace('-', ' ')} · ${spec.facadeMaterial.replace('-', ' ')}`,
      localPosition: [spec.x, spec.heightM * 0.5, spec.z] as [number, number, number],
      wgs84: spec.wgs84,
      metrics: [
        {label: 'Height', value: `${spec.heightM.toFixed(1)} m`},
        {label: 'Floors', value: `${spec.floors}`},
        {label: 'Footprint', value: `${Math.round(spec.width * spec.depth)} m²`},
        {label: 'Dimensions', value: `${spec.width} × ${spec.depth} m`},
      ],
    }),
    [spec],
  );

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(spec);
  };

  return (
    <group
      position={[spec.x, 0.15, spec.z]}
      rotation={[0, spec.rotationY, 0]}
      userData={{inspectFeature: inspectPayload}}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* 1. Grounded Granite Plinth / Curb Collar */}
      <mesh position={[0, 0.25, 0]} receiveShadow castShadow material={materials.graniteCurb}>
        <boxGeometry args={[spec.width + 0.8, 0.5, spec.depth + 0.8]} />
      </mesh>

      {/* 2. Architectural Podium Base with Recessed Ground-Floor Glazing */}
      <mesh
        position={[0, spec.podiumHeightM * 0.5, 0]}
        castShadow
        receiveShadow
        material={materials.glassBronze}
      >
        <boxGeometry args={[spec.width * 0.94, spec.podiumHeightM - 0.6, spec.depth * 0.94]} />
      </mesh>
      {/* Podium Colonnade Crown Slab */}
      <mesh
        position={[0, spec.podiumHeightM - 0.25, 0]}
        castShadow
        receiveShadow
        material={podiumMaterial}
      >
        <boxGeometry args={[spec.width, 0.65, spec.depth]} />
      </mesh>

      {/* Corner Podium Columns */}
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([sx, sz], idx) => (
        <mesh
          key={idx}
          position={[sx * (spec.width * 0.47), spec.podiumHeightM * 0.5, sz * (spec.depth * 0.47)]}
          castShadow
          receiveShadow
          material={podiumMaterial}
        >
          <boxGeometry args={[1.1, spec.podiumHeightM, 1.1]} />
        </mesh>
      ))}

      {/* 3. Primary Facade Shaft */}
      <mesh
        position={[0, spec.podiumHeightM + mainShaftH * 0.5, 0]}
        castShadow
        receiveShadow
        material={shaftMaterial}
        userData={{inspectFeature: inspectPayload}}
      >
        <boxGeometry args={[shaftW, mainShaftH, shaftD]} />
      </mesh>

      {/* 4. Architectural Slab Cornices / Spandrel Ledges */}
      {corniceHeights.map((yPos, idx) => (
        <mesh
          key={idx}
          position={[0, yPos, 0]}
          castShadow
          receiveShadow
          material={materials.brushedAluminum}
        >
          <boxGeometry args={[shaftW + 0.35, 0.35, shaftD + 0.35]} />
        </mesh>
      ))}

      {/* 5. Vertical Pilaster Fins (Curtain Wall Depth) */}
      {finOffsets.map((fx, idx) => (
        <group key={idx}>
          <mesh
            position={[fx, spec.podiumHeightM + mainShaftH * 0.5, shaftD * 0.5 + 0.14]}
            castShadow
            material={materials.darkSteel}
          >
            <boxGeometry args={[0.24, mainShaftH, 0.28]} />
          </mesh>
          <mesh
            position={[fx, spec.podiumHeightM + mainShaftH * 0.5, -shaftD * 0.5 - 0.14]}
            castShadow
            material={materials.darkSteel}
          >
            <boxGeometry args={[0.24, mainShaftH, 0.28]} />
          </mesh>
        </group>
      ))}

      {/* 6. Stepped Upper Tower Tier (for setback high-rises) */}
      {isStepped && upperTierH > 0 && (
        <group>
          <mesh
            position={[0, spec.podiumHeightM + mainShaftH + upperTierH * 0.5, 0]}
            castShadow
            receiveShadow
            material={shaftMaterial}
          >
            <boxGeometry args={[upperW, upperTierH, upperD]} />
          </mesh>
          <mesh
            position={[0, spec.podiumHeightM + mainShaftH + 0.3, 0]}
            castShadow
            receiveShadow
            material={materials.concreteCool}
          >
            <boxGeometry args={[shaftW + 0.2, 0.6, shaftD + 0.2]} />
          </mesh>
        </group>
      )}

      {/* 7. Roof Parapet Wall & Mechanical Penthouse / HVAC Equipment */}
      {(() => {
        const roofW = isStepped ? upperW : shaftW;
        const roofD = isStepped ? upperD : shaftD;
        const roofY = spec.heightM;
        return (
          <group position={[0, roofY, 0]}>
            <mesh position={[0, 0.45, 0]} castShadow receiveShadow material={podiumMaterial}>
              <boxGeometry args={[roofW + 0.45, 0.9, roofD + 0.45]} />
            </mesh>
            {spec.hasMechanicalPenthouse && (
              <>
                <mesh
                  position={[-roofW * 0.12, 1.9, -roofD * 0.08]}
                  castShadow
                  receiveShadow
                  material={materials.concreteCool}
                >
                  <boxGeometry args={[roofW * 0.42, 2.4, roofD * 0.38]} />
                </mesh>
                <mesh
                  position={[roofW * 0.22, 1.35, roofD * 0.16]}
                  castShadow
                  material={materials.brushedAluminum}
                >
                  <boxGeometry args={[roofW * 0.18, 1.1, roofD * 0.18]} />
                </mesh>
              </>
            )}
          </group>
        );
      })()}

      {/* Selection / Hover Subtle Roof Outline Ring */}
      {(isSelected || hovered) && (
        <mesh position={[0, 0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              Math.max(spec.width, spec.depth) * 0.56,
              Math.max(spec.width, spec.depth) * 0.6,
              32,
            ]}
          />
          <meshBasicMaterial
            color={isSelected ? '#38bdf8' : '#94a3b8'}
            transparent
            opacity={isSelected ? 0.88 : 0.45}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}

export function ArchitecturalBuildings({buildings, materials}: ArchitecturalBuildingsProps) {
  const inspectedFeature = useTwinStore((s) => s.inspectedFeature);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);

  const handleSelect = (spec: BuildingSpec) => {
    setInspectedFeature({
      id: spec.id,
      category: 'building',
      provenance: 'procedural-fallback',
      title: spec.name,
      subtitle: `${spec.archetype.replace('-', ' ')} · ${spec.facadeMaterial.replace('-', ' ')}`,
      localPosition: [spec.x, spec.heightM * 0.5, spec.z],
      wgs84: spec.wgs84,
      metrics: [
        {label: 'Height', value: `${spec.heightM.toFixed(1)} m`},
        {label: 'Floors', value: `${spec.floors}`},
        {label: 'Footprint', value: `${Math.round(spec.width * spec.depth)} m²`},
        {label: 'Dimensions', value: `${spec.width} × ${spec.depth} m`},
      ],
    });
  };

  return (
    <group name="urban-buildings">
      {buildings.map((b) => (
        <ArchitecturalBuilding
          key={b.id}
          spec={b}
          materials={materials}
          isSelected={inspectedFeature?.id === b.id}
          onSelect={handleSelect}
        />
      ))}
    </group>
  );
}
