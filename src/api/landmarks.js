import { getLargestPolygon, pointInPolygon } from '../utils/geo.js';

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

export async function fetchLandmarks(boundaries) {
    const mainBoundary = getLargestPolygon(boundaries);
    const ring = mainBoundary.coordinates[0];
    const lngs = ring.map(c => c[0]);
    const lats = ring.map(c => c[1]);
    const bbox = `${Math.min(...lats)},${Math.min(...lngs)},${Math.max(...lats)},${Math.max(...lngs)}`;

    const clauses = LANDMARK_FILTERS
        .map(([key, regex]) => `nwr["name"]["wikidata"]["${key}"~"${regex}"](${bbox});`)
        .join('');
    // center gives a point for ways/relations; bb gives their extent so a click anywhere
    // inside a large park or campus counts as on target
    const query = `[out:json][timeout:60];(${clauses});out tags center bb;`;

    const response = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: query });
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const osmData = await response.json();

    const byName = new Map();
    for (const el of osmData.elements) {
        const lat = el.lat ?? el.center?.lat;
        const lng = el.lon ?? el.center?.lon;
        if (lat == null || lng == null) continue;
        if (!pointInPolygon([lng, lat], mainBoundary)) continue;

        const bounds = el.bounds
            ? { south: el.bounds.minlat, west: el.bounds.minlon, north: el.bounds.maxlat, east: el.bounds.maxlon }
            : { south: lat, west: lng, north: lat, east: lng };

        // A station or museum is often mapped as both a node and a building; keep the larger one
        const existing = byName.get(el.tags.name);
        const area = (bounds.north - bounds.south) * (bounds.east - bounds.west);
        if (existing && existing.area >= area) continue;

        byName.set(el.tags.name, { name: el.tags.name, type: landmarkType(el.tags), lat, lng, bounds, area });
    }

    return [...byName.values()];
}
