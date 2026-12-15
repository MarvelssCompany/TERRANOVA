import {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {UrbanMaterialLibrary} from '@/src/engine/pbrMaterials';
import type {QualitySettings} from '@/src/engine/qualityConfig';
import {buildExtrudedPolygonGeometry} from '@/src/geo/geoJsonLoader';
import type {
  DemElevationGrid,
  OsmBuildingFootprint,
  OsmParkFeature,
  OsmRoadSegment,
  OsmWaterFeature,
} from '@/src/providers/geospatialDataTypes';
import {
  fetchOsmDistrictData,
  sampleDemGridHeightM,
} from '@/src/providers/openGeospatialProvider';
import {useTwinStore, type InspectedFeature} from '@/src/store/useTwinStore';

interface OsmUrbanLayerProps {
  materials: UrbanMaterialLibrary;
  quality: QualitySettings;
  showBuildings: boolean;
  showRoadsWaterParks: boolean;
}

function getFacadeMaterial(
  kind: OsmBuildingFootprint['facadeKind'],
  materials: UrbanMaterialLibrary,
): THREE.Material {
  switch (kind) {
    case 'glass':
      return materials.glassBlueSteel;
    case 'brick':
      return materials.terracottaBrick;
    case 'limestone':
      return materials.limestone;
    case 'industrial':
      return materials.concreteCool;
    case 'concrete':
    default:
      return materials.concreteWarm;
  }
}

function buildRoadRibbonGeometry(
  points: Array<[number, number]>,
  widthM: number,
  demGrid: DemElevationGrid | null,
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = widthM * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    // Perpendicular normal in XZ plane
    const nx = -dz;
    const nz = dx;

    const lx = x + nx * halfW;
    const lz = z + nz * halfW;
    const rx = x - nx * halfW;
    const rz = z - nz * halfW;

    const ly = (demGrid ? sampleDemGridHeightM(demGrid, lx, lz) : 0) + 0.22;
    const ry = (demGrid ? sampleDemGridHeightM(demGrid, rx, rz) : 0) + 0.22;

    positions.push(lx, ly, lz, rx, ry, rz);

    if (i > 0) {
      const base = (i - 1) * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildFlatPolygonGeometry(
  points: Array<[number, number]>,
  yOffsetM: number,
  demGrid: DemElevationGrid | null,
): THREE.BufferGeometry | null {
  if (points.length < 3) return null;
  const shape = new THREE.Shape();
  points.forEach(([x, z], idx) => {
    const sy = -z;
    if (idx === 0) shape.moveTo(x, sy);
    else shape.lineTo(x, sy);
  });
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);

  if (demGrid) {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, sampleDemGridHeightM(demGrid, vx, vz) + yOffsetM);
    }
    pos.needsUpdate = true;
  } else {
    geo.translate(0, yOffsetM, 0);
  }

  geo.computeVertexNormals();
  return geo;
}

function OsmBuildingMesh({
  building,
  baseY,
  materials,
  castShadow,
  isSelected,
  onSelect,
}: {
  building: OsmBuildingFootprint;
  baseY: number;
  materials: UrbanMaterialLibrary;
  castShadow: boolean;
  isSelected: boolean;
  onSelect: (b: OsmBuildingFootprint) => void;
}) {
  const geometry = useMemo(
    () => buildExtrudedPolygonGeometry(building.localRing, building.heightM, 0),
    [building.localRing, building.heightM],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  const material = useMemo(
    () => getFacadeMaterial(building.facadeKind, materials),
    [building.facadeKind, materials],
  );

  const inspectPayload = useMemo<InspectedFeature>(
    () => ({
      id: building.id,
      category: 'building',
      provenance: 'open-source',
      title: building.name,
      subtitle: `OpenStreetMap · building=${building.buildingTag}`,
      localPosition: [building.centroidLocal[0], baseY + building.heightM * 0.5, building.centroidLocal[2]],
      wgs84: building.centroidWgs84,
      metrics: [
        {label: 'Height', value: `${building.heightM.toFixed(1)} m`},
        {label: 'Height Basis', value: building.heightSource.replace(/-/g, ' ')},
        {label: 'Floors', value: `${building.floors}`},
        {label: 'Footprint', value: `${building.footprintAreaM2} m²`},
      ],
    }),
    [building, baseY],
  );

  return (
    <group
      position={[0, baseY - 0.35, 0]}
      userData={{inspectFeature: inspectPayload}}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(building);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <mesh
        geometry={geometry}
        material={material}
        castShadow={castShadow}
        receiveShadow
        userData={{inspectFeature: inspectPayload}}
      />
      {isSelected && (
        <mesh
          position={[building.centroidLocal[0], building.heightM + 0.8, building.centroidLocal[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[8, 9.6, 28]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.92} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function OsmParksVegetation({
  parks,
  demGrid,
  materials,
  quality,
}: {
  parks: OsmParkFeature[];
  demGrid: DemElevationGrid | null;
  materials: UrbanMaterialLibrary;
  quality: QualitySettings;
}) {
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);

  const parkMeshes = useMemo(() => {
    return parks
      .map((p) => ({
        park: p,
        geometry: buildFlatPolygonGeometry(p.pointsLocal, 0.14, demGrid),
      }))
      .filter((x): x is {park: OsmParkFeature; geometry: THREE.BufferGeometry} => x.geometry !== null);
  }, [parks, demGrid]);

  useEffect(() => {
    return () => {
      parkMeshes.forEach((p) => p.geometry.dispose());
    };
  }, [parkMeshes]);

  const treeSpots = useMemo(() => {
    const spots: Array<{x: number; y: number; z: number; scale: number}> = [];
    for (const p of parks) {
      if (p.pointsLocal.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of p.pointsLocal) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const span = Math.max(12, Math.min(48, Math.hypot(maxX - minX, maxZ - minZ)));
      const count = Math.min(18, Math.max(4, Math.round(span / 4)));
      for (let i = 0; i < count; i++) {
        const angle = i * 2.39996;
        const r = (0.15 + (i / count) * 0.35) * Math.min(maxX - minX, maxZ - minZ);
        const tx = p.centroidLocal[0] + Math.cos(angle) * r;
        const tz = p.centroidLocal[1] + Math.sin(angle) * r;
        const ty = demGrid ? sampleDemGridHeightM(demGrid, tx, tz) : 0;
        spots.push({x: tx, y: ty, z: tz, scale: 0.8 + ((i % 4) * 0.14)});
      }
      if (spots.length >= 220) break;
    }
    return spots;
  }, [parks, demGrid]);

  useEffect(() => {
    if (!trunkRef.current || !canopyRef.current || treeSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    treeSpots.forEach((t, i) => {
      dummy.position.set(t.x, t.y + 1.5 * t.scale, t.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunkRef.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 4.0 * t.scale, t.z);
      dummy.scale.set(1.1 * t.scale, 0.95 * t.scale, 1.1 * t.scale);
      dummy.updateMatrix();
      canopyRef.current!.setMatrixAt(i, dummy.matrix);
    });
    trunkRef.current.instanceMatrix.needsUpdate = true;
    canopyRef.current.instanceMatrix.needsUpdate = true;
  }, [treeSpots]);

  const canopyMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#3f6e39',
        roughness: 0.88,
        metalness: 0.0,
      }),
    [],
  );

  useEffect(() => {
    return () => canopyMat.dispose();
  }, [canopyMat]);

  return (
    <group name="osm-parks-and-vegetation">
      {parkMeshes.map(({park, geometry}) => (
        <mesh
          key={park.id}
          geometry={geometry}
          material={materials.grass}
          receiveShadow
        />
      ))}

      {treeSpots.length > 0 && (
        <>
          <instancedMesh
            key={`osm-trunks-${treeSpots.length}`}
            ref={trunkRef}
            args={[undefined, undefined, treeSpots.length]}
            castShadow={quality.shadowsEnabled}
            material={materials.treeBark}
          >
            <cylinderGeometry args={[0.14, 0.24, 3.0, 6]} />
          </instancedMesh>
          <instancedMesh
            key={`osm-canopy-${treeSpots.length}`}
            ref={canopyRef}
            args={[undefined, undefined, treeSpots.length]}
            castShadow={quality.shadowsEnabled}
            receiveShadow
            material={canopyMat}
          >
            <dodecahedronGeometry args={[1.6, 0]} />
          </instancedMesh>
        </>
      )}
    </group>
  );
}

export function OsmUrbanLayer({
  materials,
  quality,
  showBuildings,
  showRoadsWaterParks,
}: OsmUrbanLayerProps) {
  const anchor = useTwinStore((s) => s.anchor);
  const visualizationMode = useTwinStore((s) => s.visualizationMode);
  const osmDataset = useTwinStore((s) => s.osmDataset);
  const demGrid = useTwinStore((s) => s.demGrid);
  const google3DTilesEnabled = useTwinStore((s) => s.google3DTilesEnabled);
  const inspectedFeature = useTwinStore((s) => s.inspectedFeature);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);
  const setOsmState = useTwinStore((s) => s.setOsmState);
  const setShowIllustrativeFallback = useTwinStore((s) => s.setShowIllustrativeFallback);

  const isOpenDataMode = visualizationMode === 'open-data';

  // Fetch real OpenStreetMap district data only when Open Data mode is active
  useEffect(() => {
    if (!isOpenDataMode) return;

    const controller = new AbortController();
    setOsmState({dataset: null, status: 'loading', error: null});

    fetchOsmDistrictData(anchor, controller.signal)
      .then((dataset) => {
        if (controller.signal.aborted) return;
        setOsmState({dataset, status: 'ready', error: null});
        if (dataset.buildings.length === 0) {
          setShowIllustrativeFallback(true);
        } else {
          setShowIllustrativeFallback(false);
        }
      })
      .catch((err: Error) => {
        if (controller.signal.aborted || err.name === 'AbortError') return;
        setOsmState({
          dataset: null,
          status: 'offline-fallback',
          error: err.message,
        });
        setShowIllustrativeFallback(true);
      });

    return () => {
      controller.abort();
    };
  }, [anchor, isOpenDataMode, setOsmState, setShowIllustrativeFallback]);

  const roadMeshes = useMemo(() => {
    if (!osmDataset || !showRoadsWaterParks || !isOpenDataMode) return [];
    return osmDataset.roads
      .map((road: OsmRoadSegment) => ({
        road,
        geometry: buildRoadRibbonGeometry(road.pointsLocal, road.widthM, demGrid),
      }))
      .filter((x): x is {road: OsmRoadSegment; geometry: THREE.BufferGeometry} => x.geometry !== null);
  }, [osmDataset, showRoadsWaterParks, isOpenDataMode, demGrid]);

  useEffect(() => {
    return () => {
      roadMeshes.forEach((r) => r.geometry.dispose());
    };
  }, [roadMeshes]);

  const waterMeshes = useMemo(() => {
    if (!osmDataset || !showRoadsWaterParks || !isOpenDataMode) return [];
    return osmDataset.waterFeatures
      .map((w: OsmWaterFeature) => ({
        water: w,
        geometry: w.isPolygon
          ? buildFlatPolygonGeometry(w.pointsLocal, 0.1, demGrid)
          : buildRoadRibbonGeometry(
              w.pointsLocal,
              w.kind === 'coastline' ? 6 : 8,
              demGrid,
            ),
      }))
      .filter((x): x is {water: OsmWaterFeature; geometry: THREE.BufferGeometry} => x.geometry !== null);
  }, [osmDataset, showRoadsWaterParks, isOpenDataMode, demGrid]);

  useEffect(() => {
    return () => {
      waterMeshes.forEach((w) => w.geometry.dispose());
    };
  }, [waterMeshes]);

  if (!isOpenDataMode || !osmDataset || google3DTilesEnabled) return null;

  const roadOverlayMat = materials.asphalt;
  const maxRenderedBuildings =
    quality.preset === 'performance' ? 420 : quality.preset === 'balanced' ? 850 : 1400;

  return (
    <group name="open-source-osm-layer">
      {showBuildings &&
        osmDataset.buildings.slice(0, maxRenderedBuildings).map((b, idx) => {
          const baseY = demGrid
            ? sampleDemGridHeightM(demGrid, b.centroidLocal[0], b.centroidLocal[2])
            : 0;
          return (
            <OsmBuildingMesh
              key={b.id}
              building={b}
              baseY={baseY}
              materials={materials}
              castShadow={quality.shadowsEnabled && idx < 400 && b.heightM >= 6}
              isSelected={inspectedFeature?.id === b.id}
              onSelect={(item) =>
                setInspectedFeature({
                  id: item.id,
                  category: 'building',
                  provenance: 'open-source',
                  title: item.name,
                  subtitle: `OpenStreetMap · building=${item.buildingTag}`,
                  localPosition: [
                    item.centroidLocal[0],
                    baseY + item.heightM * 0.5,
                    item.centroidLocal[2],
                  ],
                  wgs84: item.centroidWgs84,
                  metrics: [
                    {label: 'Height', value: `${item.heightM.toFixed(1)} m`},
                    {label: 'Height Basis', value: item.heightSource.replace(/-/g, ' ')},
                    {label: 'Floors', value: `${item.floors}`},
                    {label: 'Footprint', value: `${item.footprintAreaM2} m²`},
                  ],
                })
              }
            />
          );
        })}

      {showRoadsWaterParks && (
        <group name="osm-roads">
          {roadMeshes.map(({road, geometry}) => (
            <mesh
              key={road.id}
              geometry={geometry}
              material={roadOverlayMat}
              receiveShadow
            />
          ))}
        </group>
      )}

      {showRoadsWaterParks && (
        <group name="osm-waterways">
          {waterMeshes.map(({water, geometry}) => (
            <mesh
              key={water.id}
              geometry={geometry}
              material={materials.water}
              receiveShadow
            />
          ))}
        </group>
      )}

      {showRoadsWaterParks && osmDataset.parks.length > 0 && (
        <OsmParksVegetation
          parks={osmDataset.parks}
          demGrid={demGrid}
          materials={materials}
          quality={quality}
        />
      )}
    </group>
  );
}
