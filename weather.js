// All calls to external services (Open-Meteo) live in this file.

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// locationId -> { data, fetchedAt }. Only successful responses are stored.
const cache = new Map();

// An error from an external service, with the HTTP status the API should return.
class ExternalServiceError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

async function fetchJson(url, serviceName) {
    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
    } catch (err) {
        if (err.name === 'TimeoutError') {
            throw new ExternalServiceError(`${serviceName} timed out after ${TIMEOUT_MS / 1000} seconds`, 504);
        }
        throw new ExternalServiceError(`${serviceName} request failed: ${err.message}`, 502);
    }
}

// Resolves a city name to the first matching place, or null if nothing matches.
async function geocodeCity(name) {
    const url = new URL(GEOCODING_URL);
    url.searchParams.set('name', name);
    url.searchParams.set('count', '1');
    url.searchParams.set('language', 'en');
    url.searchParams.set('format', 'json');

    const data = await fetchJson(url, 'Geocoding service');
    const place = data.results && data.results[0];
    if (!place) {
        return null;
    }
    return {
        providerId: place.id,
        name: place.name,
        country: place.country,
        latitude: place.latitude,
        longitude: place.longitude,
    };
}

async function fetchCurrentWeather(latitude, longitude) {
    const url = new URL(FORECAST_URL);
    url.searchParams.set('latitude', latitude);
    url.searchParams.set('longitude', longitude);
    url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,wind_speed_10m');

    const data = await fetchJson(url, 'Weather service');
    const current = data.current;
    if (!current || typeof current.temperature_2m !== 'number') {
        throw new ExternalServiceError('Weather service returned an unexpected response', 502);
    }
    return {
        temperatureC: current.temperature_2m,
        humidityPercent: current.relative_humidity_2m,
        windSpeedKmh: current.wind_speed_10m,
        observedAt: current.time,
    };
}

// Returns current weather for a saved location, using the cache when possible.
// If the fetch fails but we have older data, that data is returned with stale: true.
async function getWeather(location) {
    const cached = cache.get(location.id);
    const now = Date.now();

    if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
        return formatResult(location, cached, { cached: true, stale: false });
    }

    try {
        const data = await fetchCurrentWeather(location.latitude, location.longitude);
        const entry = { data, fetchedAt: Date.now() };
        cache.set(location.id, entry);
        return formatResult(location, entry, { cached: false, stale: false });
    } catch (err) {
        if (cached) {
            return formatResult(location, cached, { cached: true, stale: true, staleReason: err.message });
        }
        throw err; // No fallback available: let the route return an error.
    }
}

function formatResult(location, entry, flags) {
    return {
        locationId: location.id,
        name: location.name,
        ...entry.data,
        fetchedAt: new Date(entry.fetchedAt).toISOString(),
        ...flags,
    };
}

module.exports = { geocodeCity, getWeather, ExternalServiceError };
