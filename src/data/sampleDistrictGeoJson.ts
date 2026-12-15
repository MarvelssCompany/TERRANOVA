import {threeLocalToWgs84, type Wgs84Coordinate} from '@/src/geo/coordinates';
import type {GeoJsonFeature, GeoJsonFeatureCollection} from '@/src/geo/geospatialProvider';

function localRectToGeoJsonRing(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  origin: Wgs84Coordinate,
  chamfer = 0,
): Array<[number, number]> {
  const pts: Array<[number, number]> =
    chamfer > 0
      ? [
          [cx - halfW + chamfer, cz - halfD],
          [cx + halfW - chamfer, cz - halfD],
          [cx + halfW, cz - halfD + chamfer],
          [cx + halfW, cz + halfD - chamfer],
          [cx + halfW - chamfer, cz + halfD],
          [cx - halfW + chamfer, cz + halfD],
          [cx - halfW, cz + halfD - chamfer],
          [cx - halfW, cz - halfD + chamfer],
          [cx - halfW + chamfer, cz - halfD],
        ]
      : [
          [cx - halfW, cz - halfD],
          [cx + halfW, cz - halfD],
          [cx + halfW, cz + halfD],
          [cx - halfW, cz + halfD],
          [cx - halfW, cz - halfD],
        ];

  return pts.map(([x, z]) => {
    const wgs = threeLocalToWgs84({x, y: 0, z}, origin);
    return [Number(wgs.lon.toFixed(7)), Number(wgs.lat.toFixed(7))];
  });
}

/**
 * Generates an authentic local RFC 7946 GeoJSON FeatureCollection around the active
 * WGS84 anchor—zero external API calls required.
 */
export function buildLocalSampleDistrictGeoJson(
  origin: Wgs84Coordinate,
  anchorId: string,
): GeoJsonFeatureCollection {
  const features: GeoJsonFeature[] = [
    {
      type: 'Feature',
      id: `geojson-civic-hall-${anchorId}`,
      properties: {
        name: 'Civic Research Conservatory',
        use: 'civic',
        levels: 5,
        height: 21.5,
        facade: 'limestone',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [localRectToGeoJsonRing(-111, 111, 19, 13, origin, 3.2)],
      },
    },
    {
      type: 'Feature',
      id: `geojson-ferry-terminal-${anchorId}`,
      properties: {
        name: 'Waterfront Maritime Terminal',
        use: 'civic',
        levels: 3,
        height: 13.8,
        facade: 'emerald-glass',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [localRectToGeoJsonRing(-37, 111, 21, 11, origin, 2.5)],
      },
    },
    {
      type: 'Feature',
      id: `geojson-climate-lab-${anchorId}`,
      properties: {
        name: 'Urban Climate Observatory',
        use: 'commercial',
        levels: 9,
        height: 36.0,
        facade: 'blue-glass',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [localRectToGeoJsonRing(111, 111, 16, 16, origin, 4.0)],
      },
    },
  ];

  return {
    type: 'FeatureCollection',
    name: `Local Sample GeoJSON (${anchorId})`,
    features,
  };
}
