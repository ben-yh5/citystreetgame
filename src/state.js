
export const state = {
    // Mapbox
    map: null,
    mapLoaded: false, // set once by the map's 'load' event, which never fires again

    // Game Data
    cityBoundaries: null,
    streetData: null,
    streetSegmentsData: null,
    foundStreets: new Set(),
    foundIntersections: new Set(),
    totalLength: 0,

    // Game Config
    GAME_CENTER: [-122.3321, 47.6062], // Seattle [lng, lat]
    currentCityName: null,
    isPreviewMode: false,
    previewCity: null,
    selectedCityOsmId: null,
    selectedCityOsmType: null,
    gameMode: 'streets', // 'streets' | 'intersections' | 'cuesheet' | 'landmarks'
    intersectionDifficulty: 'major-major', // 'major-major', 'major-all', 'all-all'

    // Intersection Mode State
    currentIntersection: null,
    intersectionScore: 0,
    intersectionAccuracy: [],
    userGuessMarker: null,
    hasPlacedGuess: false,
    validIntersectionLocations: [],

    // Landmark Mode State (also uses userGuessMarker / hasPlacedGuess)
    landmarks: null, // [{ name, type, lat, lng, bounds }]
    landmarksBoundaries: null, // cityBoundaries the landmarks were fetched for
    currentLandmark: null,
    foundLandmarks: new Set(),
    landmarkScore: 0,
    landmarkAccuracy: [],

    // UI State
    highlightedStreet: null,
    streetTooltip: null,

    // Undo/Redo
    undoHistory: [],
    redoHistory: [],
    maxHistorySize: 50,

    // Cuesheet Mode State
    streetGraph: null,
    cuesheetChallenge: null,
    cuesheetCues: [],
    cuesheetResults: null,
    _cuesheetCustomPicking: null, // null | 'start' | 'end'

    // OSM Data
    roundaboutCoords: null, // Set<coordKey> from unnamed roundabout ways
    roundaboutRings: null, // coordKey[] per small closed traffic circle
};
