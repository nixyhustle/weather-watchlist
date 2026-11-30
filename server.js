const express = require('express');
const path = require('path');
const storage = require('./storage');
const weather = require('./weather');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Returns an error message, or null if the body is valid.
function validateCityName(body) {
    const { name } = body || {};

    if (typeof name !== 'string' || name.trim() === '') {
        return 'name must be a non-empty string';
    }
    if (name.trim().length > 100) {
        return 'name must be at most 100 characters';
    }
    return null;
}

app.get('/api/locations', async (req, res) => {
    const locations = await storage.getLocations();
    res.json(locations);
});

app.post('/api/locations', async (req, res) => {
    const error = validateCityName(req.body);
    if (error) {
        return res.status(400).json({ error });
    }

    const cityName = req.body.name.trim();
    // Geocode outside the queue so a slow external call doesn't block other writes.
    const place = await weather.geocodeCity(cityName);
    if (!place) {
        return res.status(404).json({ error: `No city found matching "${cityName}"` });
    }

    const { location, created } = await storage.addLocation(place);
    if (!created) {
        return res.status(409).json({ error: `${location.name} is already in the watchlist`, location });
    }
    res.status(201).json(location);
});

app.get('/api/locations/:id/weather', async (req, res) => {
    const location = await storage.getLocationById(req.params.id);
    if (!location) {
        return res.status(404).json({ error: 'Location not found' });
    }

    const report = await weather.getWeather(location);
    res.json(report);
});

app.delete('/api/locations/:id', async (req, res) => {
    const deleted = await storage.deleteLocation(req.params.id);
    if (!deleted) {
        return res.status(404).json({ error: 'Location not found' });
    }
    res.status(204).end();
});

// Express 5 forwards errors from async handlers here automatically.
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON body' });
    }
    if (err instanceof weather.ExternalServiceError) {
        return res.status(err.status).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, (err) => {
    if (err) {
        throw err; // e.g. EADDRINUSE: port already taken
    }
    console.log(`Server running at http://localhost:${PORT}`);
});
