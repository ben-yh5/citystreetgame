import { getLargestPolygon, pointInPolygon } from '../utils/geo.js';
import { isSeattle } from './osm.js';

// Requiring a wikidata tag keeps the pool to places notable enough to be worth knowing,
// instead of every pocket park and clinic in the city.
const LANDMARK_FILTERS = [
    ['tourism', '^(museum|attraction|gallery|zoo|aquarium|theme_park)$', {
        museum: 'Museum', attraction: 'Attraction', gallery: 'Gallery', zoo: 'Zoo', aquarium: 'Aquarium', theme_park: 'Theme park',
    }],
    ['amenity', '^(hospital|university|college|theatre|library|townhall|courthouse|arts_centre|events_venue|conference_centre)$', {
        hospital: 'Hospital', university: 'University', college: 'College', theatre: 'Theatre', library: 'Library',
        townhall: 'City hall', courthouse: 'Courthouse', arts_centre: 'Arts centre', events_venue: 'Venue', conference_centre: 'Convention centre',
    }],
    ['leisure', '^(park|stadium|garden|marina)$', {
        park: 'Park', stadium: 'Stadium', garden: 'Garden', marina: 'Marina',
    }],
    ['railway', '^station$', { station: 'Station' }],
];

function landmarkType(tags) {
    for (const [key, , labels] of LANDMARK_FILTERS) {
        if (labels[tags[key]]) return labels[tags[key]];
    }
    return 'Landmark';
}

// Overpass regularly answers 429/502/503/504 under load; a retry or two usually gets through
async function fetchOverpass(query, attempts = 3) {
    for (let attempt = 1; ; attempt++) {
        const response = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: query });
        if (response.ok) return response.json();
        if (![429, 502, 503, 504].includes(response.status) || attempt === attempts) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        await new Promise(resolve => setTimeout(resolve, attempt * 2000));
    }
}

// Shared with scripts/fetch-seattle-osm.mjs so the Seattle cache matches a live response
export function buildLandmarksQuery({ south, west, north, east }) {
    const clauses = LANDMARK_FILTERS
        .map(([key, regex]) => `nwr["name"]["wikidata"]["${key}"~"${regex}"](${south},${west},${north},${east});`)
        .join('');
    // bb gives ways/relations their extent, so a click anywhere inside a large park or
    // campus counts as on target (Overpass allows only one of center/bb/geom)
    return `[out:json][timeout:60];(${clauses});out tags bb;`;
}

async function fetchCachedSeattleLandmarks() {
    const response = await fetch(`${import.meta.env.BASE_URL}data/osm/seattle-landmarks.json`);
    if (!response.ok) throw new Error(`Cache fetch failed: HTTP ${response.status}`);
    return response.json();
}

async function loadLandmarkElements(boundaries, cityMeta) {
    if (isSeattle(cityMeta)) {
        try {
            return await fetchCachedSeattleLandmarks();
        } catch (error) {
            console.warn('Failed to load cached Seattle landmarks, falling back to live Overpass:', error);
        }
    }
    const ring = getLargestPolygon(boundaries).coordinates[0];
    const lngs = ring.map(c => c[0]);
    const lats = ring.map(c => c[1]);
    return fetchOverpass(buildLandmarksQuery({
        south: Math.min(...lats), west: Math.min(...lngs), north: Math.max(...lats), east: Math.max(...lngs),
    }));
}

export async function fetchLandmarks(boundaries, cityMeta = null) {
    const mainBoundary = getLargestPolygon(boundaries);
    const osmData = await loadLandmarkElements(boundaries, cityMeta);

    const byName = new Map();
    for (const el of osmData.elements) {
        const b = el.bounds;
        const lat = el.lat ?? (b && (b.minlat + b.maxlat) / 2);
        const lng = el.lon ?? (b && (b.minlon + b.maxlon) / 2);
        if (lat == null || lng == null) continue;
        if (!pointInPolygon([lng, lat], mainBoundary)) continue;

        const bounds = b
            ? { south: b.minlat, west: b.minlon, north: b.maxlat, east: b.maxlon }
            : { south: lat, west: lng, north: lat, east: lng };

        // A station or museum is often mapped as both a node and a building; keep the larger one
        const existing = byName.get(el.tags.name);
        const area = (bounds.north - bounds.south) * (bounds.east - bounds.west);
        if (existing && existing.area >= area) continue;

        byName.set(el.tags.name, { name: el.tags.name, type: landmarkType(el.tags), lat, lng, bounds, area });
    }

    return [...byName.values()];
}
