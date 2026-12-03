import { state } from '../state.js';
import { fetchLandmarks } from '../api/landmarks.js';
import { updateStats, showAccuracyFeedback, showMessage, setLoadingState } from './ui.js';
import { calculateDistanceMeters } from '../utils/geo.js';
import { saveGameState } from '../cache.js';

const REVEAL_LAYERS = ['landmark-extent-fill', 'landmark-extent-line', 'guess-line'];
const REVEAL_SOURCES = ['landmark-extent', 'guess-line'];

let revealMarker = null;
let revealTimer = null;

async function ensureLandmarks() {
    if (state.landmarks && state.landmarksBoundaries === state.cityBoundaries) return true;

    const boundaries = state.cityBoundaries;
    setLoadingState(true, 'Fetching landmarks...');
    try {
        const landmarks = await fetchLandmarks(boundaries, {
            osmId: state.selectedCityOsmId,
            osmType: state.selectedCityOsmType,
        });
        if (boundaries !== state.cityBoundaries) return false; // a different city was loaded meanwhile
        state.landmarks = landmarks;
        state.landmarksBoundaries = boundaries;
        return true;
    } catch (error) {
        console.error('Error fetching landmarks:', error);
        showMessage('Could not load landmarks from OpenStreetMap.', 'error');
        setDisplay('Could not load landmarks', '', 'OpenStreetMap is busy; reload the page to try again');
        return false;
    } finally {
        setLoadingState(false);
    }
}

function setDisplay(name, type, instructions) {
    const nameEl = document.getElementById('target-landmark');
    const typeEl = document.getElementById('target-landmark-type');
    const instructionsEl = document.querySelector('.landmark-instructions');
    const submitBtn = document.getElementById('submit-landmark-btn');
    if (nameEl) nameEl.textContent = name;
    if (typeEl) typeEl.textContent = type;
    if (instructionsEl) instructionsEl.textContent = instructions;
    if (submitBtn) submitBtn.style.display = 'none';
}

export async function nextLandmark() {
    clearReveal();
    state.currentLandmark = null;
    state.hasPlacedGuess = false;

    if (!state.streetData || !state.cityBoundaries) {
        setDisplay('Load a city first', '', 'Load an area to start finding landmarks');
        return;
    }

    if (!(await ensureLandmarks()) || state.gameMode !== 'landmarks') return;

    const remaining = state.landmarks.filter(l => !state.foundLandmarks.has(l.name));
    if (remaining.length === 0) {
        const message = state.landmarks.length === 0 ? 'No landmarks found in this area' : 'You have found every landmark!';
        setDisplay(message, '', 'Reset progress or load a different area');
        return;
    }

    state.currentLandmark = remaining[Math.floor(Math.random() * remaining.length)];
    setDisplay(state.currentLandmark.name, state.currentLandmark.type, 'Click on the map to place your guess');
}

export function handleLandmarkClick(e) {
    if (!state.currentLandmark || revealTimer) return;

    if (state.userGuessMarker) state.userGuessMarker.remove();
    state.userGuessMarker = new mapboxgl.Marker({ color: '#ff6464' })
        .setLngLat(e.lngLat)
        .addTo(state.map);
    state.hasPlacedGuess = true;

    const submitBtn = document.getElementById('submit-landmark-btn');
    const instructionsEl = document.querySelector('.landmark-instructions');
    if (submitBtn) submitBtn.style.display = 'inline-block';
    if (instructionsEl) instructionsEl.textContent = 'Click Submit Guess or press Enter to confirm';
}

// Nearest point of the landmark's extent to the guess, so anywhere inside a park counts as 0m
function closestPointInBounds(lat, lng, bounds) {
    return {
        lat: Math.min(Math.max(lat, bounds.south), bounds.north),
        lng: Math.min(Math.max(lng, bounds.west), bounds.east),
    };
}

export function submitLandmarkGuess() {
    const landmark = state.currentLandmark;
    if (!landmark || !state.hasPlacedGuess || !state.userGuessMarker || revealTimer) return;

    const guess = state.userGuessMarker.getLngLat();
    const target = closestPointInBounds(guess.lat, guess.lng, landmark.bounds);
    const distance = calculateDistanceMeters(guess.lat, guess.lng, target.lat, target.lng);
    const points = Math.floor(Math.max(0, 1000 - distance));

    showReveal(landmark, guess, target);

    state.foundLandmarks.add(landmark.name);
    state.landmarkScore += points;
    state.landmarkAccuracy.push(distance);

    showAccuracyFeedback(distance, points);
    updateStats();
    saveGameState();

    const submitBtn = document.getElementById('submit-landmark-btn');
    const instructionsEl = document.querySelector('.landmark-instructions');
    if (submitBtn) submitBtn.style.display = 'none';
    if (instructionsEl) instructionsEl.textContent = '';

    revealTimer = setTimeout(() => {
        revealTimer = null;
        if (state.gameMode === 'landmarks') nextLandmark();
    }, 2500);
}

function showReveal(landmark, guess, target) {
    const { south, west, north, east } = landmark.bounds;
    const hasExtent = north > south && east > west;

    if (hasExtent) {
        state.map.addSource('landmark-extent', {
            type: 'geojson',
            data: {
                type: 'Feature',
                geometry: {
                    type: 'Polygon',
                    coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
                },
            },
        });
        state.map.addLayer({
            id: 'landmark-extent-fill',
            type: 'fill',
            source: 'landmark-extent',
            paint: { 'fill-color': '#00c8ff', 'fill-opacity': 0.15 },
        });
        state.map.addLayer({
            id: 'landmark-extent-line',
            type: 'line',
            source: 'landmark-extent',
            paint: { 'line-color': '#00c8ff', 'line-width': 2 },
        });
    }

    revealMarker = new mapboxgl.Marker({ color: '#00c8ff' })
        .setLngLat([landmark.lng, landmark.lat])
        .addTo(state.map);

    state.map.addSource('guess-line', {
        type: 'geojson',
        data: {
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: [[guess.lng, guess.lat], [target.lng, target.lat]] },
        },
    });
    state.map.addLayer({
        id: 'guess-line',
        type: 'line',
        source: 'guess-line',
        paint: { 'line-color': '#ffff00', 'line-width': 3, 'line-dasharray': [2, 2] },
    });

    // Bring the answer into view; the target overlay covers the top of the map
    const view = new mapboxgl.LngLatBounds([west, south], [east, north]).extend(guess);
    state.map.fitBounds(view, { padding: { top: 160, bottom: 60, left: 60, right: 60 }, maxZoom: 15, duration: 600 });
}

export function clearReveal() {
    if (revealTimer) {
        clearTimeout(revealTimer);
        revealTimer = null;
    }
    if (revealMarker) {
        revealMarker.remove();
        revealMarker = null;
    }
    if (state.userGuessMarker) {
        state.userGuessMarker.remove();
        state.userGuessMarker = null;
    }
    if (!state.map) return;
    REVEAL_LAYERS.forEach(id => { if (state.map.getLayer(id)) state.map.removeLayer(id); });
    REVEAL_SOURCES.forEach(id => { if (state.map.getSource(id)) state.map.removeSource(id); });
}
