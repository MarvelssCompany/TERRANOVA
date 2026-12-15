import {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import type {UrbanMaterialLibrary} from '@/src/engine/pbrMaterials';
import {
  buildExtrudedPolygonGeometry,
  projectGeoJsonToLocalEnu,
  type ParsedGeoJsonBuilding,
} from '@/src/geo/geoJsonLoader';
import {buildLocalSampleDistrictGeoJson} from '@/src/data/sampleDistrictGeoJson';
import {sampleDemGridHeightM} from '@/src/providers/openGeospatialProvider';
import {useTwinStore, type InspectedFeature} from '@/src/store/useTwinStore';

interface GeoJsonBuildingsLayerProps {
  materials: UrbanMaterialLibrary;
}

function getGeoJsonMaterial(facade: string, materials: UrbanMaterialLibrary): THREE.Material {
  const key = facade.toLowerCase();
  if (key.includes('blue')) return materials.glassBlueSteel;
  if (key.includes('emerald')) return materials.glassEmerald;
  if (key.includes('bronze') || key.includes('glass')) return materials.glassBronze;
  if (key.includes('brick')) return materials.terracottaBrick;
  if (key.includes('concrete')) return materials.concreteWarm;
  return materials.limestone;
}

function GeoJsonBuildingMesh({
  building,
  baseY,
  sourceName,
  isUserDataset,
  materials,
  isSelected,
  onSelect,
}: {
  building: ParsedGeoJsonBuilding;
  baseY: number;
  sourceName: string;
  isUserDataset: boolean;
  materials: UrbanMaterialLibrary;
  isSelected: boolean;
  onSelect: (feature: InspectedFeature) => void;
}) {
  const geometries = useMemo(
    () => building.localRings.map((ring) => buildExtrudedPolygonGeometry(ring, building.heightM, 0.3)),
    [building.localRings, building.heightM],
  );

  useEffect(() => {
    return () => {
      geometries.forEach((g) => g.dispose());
    };
  }, [geometries]);

  const material = useMemo(
    () => getGeoJsonMaterial(building.facade, materials),
    [building.facade, materials],
  );

  const inspectPayload = useMemo<InspectedFeature>(
    () => ({
      id: building.id,
      category: 'building',
      provenance: isUserDataset ? 'user-imported' : 'procedural-fallback',
      title: building.name,
      subtitle: `${sourceName} · ${building.facade}`,
      localPosition: [
        building.centroidLocal[0],
        baseY + building.heightM * 0.5,
        building.centroidLocal[2],
      ],
      wgs84: building.centroidWgs84,
      metrics: [
        {label: 'Height', value: `${building.heightM.toFixed(1)} m`},
        {label: 'Floors', value: `${building.floors}`},
        {label: 'Footprint', value: `${building.footprintAreaM2} m²`},
        {label: 'Source', value: isUserDataset ? 'User GeoJSON' : 'Sample GeoJSON'},
      ],
    }),
    [building, baseY, sourceName, isUserDataset],
  );

  return (
    <group
      position={[0, baseY, 0]}
      userData={{inspectFeature: inspectPayload}}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(inspectPayload);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {geometries.map((geom, idx) => (
        <mesh
          key={idx}
          geometry={geom}
          material={material}
          castShadow
          receiveShadow
          userData={{inspectFeature: inspectPayload}}
        />
      ))}

      {isSelected && (
        <mesh
          position={[building.centroidLocal[0], building.heightM + 0.65, building.centroidLocal[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[14, 15.5, 32]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

export function GeoJsonBuildingsLayer({materials}: GeoJsonBuildingsLayerProps) {
  const anchor = useTwinStore((s) => s.anchor);
  const demGrid = useTwinStore((s) => s.demGrid);
  const customGeoJsonDatasets = useTwinStore((s) => s.customGeoJsonDatasets);
  const showIllustrativeFallback = useTwinStore((s) => s.showIllustrativeFallback);
  const inspectedFeature = useTwinStore((s) => s.inspectedFeature);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);

  const parsedCollections = useMemo(() => {
    const datasets: Array<{col: ReturnType<typeof buildLocalSampleDistrictGeoJson>; isUser: boolean}> = [];
    if (showIllustrativeFallback) {
      datasets.push({col: buildLocalSampleDistrictGeoJson(anchor, anchor.id), isUser: false});
    }
    for (const userCol of customGeoJsonDatasets) {
      datasets.push({col: userCol, isUser: true});
    }
    return datasets.map(({col, isUser}) => ({
      parsed: projectGeoJsonToLocalEnu(col, anchor),
      isUser,
    }));
  }, [anchor, customGeoJsonDatasets, showIllustrativeFallback]);

  return (
    <group name="geojson-extruded-buildings">
      {parsedCollections.map(({parsed, isUser}, cIdx) =>
        parsed.buildings.map((b) => {
          const baseY = demGrid
            ? sampleDemGridHeightM(demGrid, b.centroidLocal[0], b.centroidLocal[2])
            : 0.16;
          return (
            <GeoJsonBuildingMesh
              key={`${cIdx}-${b.id}`}
              building={b}
              baseY={baseY}
              sourceName={parsed.sourceName}
              isUserDataset={isUser}
              materials={materials}
              isSelected={inspectedFeature?.id === b.id}
              onSelect={setInspectedFeature}
            />
          );
        }),
      )}
    </group>
  );
}
