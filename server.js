const express = require('express');
const path = require('path');
const storage = require('./storage');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Returns an error message, or null if the body is valid.
function validateLocation(body) {
    const { name, latitude, longitude } = body || {};

    if (typeof name !== 'string' || name.trim() === '') {
        return 'name must be a non-empty string';
    }
    if (name.trim().length > 100) {
        return 'name must be at most 100 characters';
    }
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
        return 'latitude must be a number between -90 and 90';
    }
    if (typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        return 'longitude must be a number between -180 and 180';
    }
    return null;
}

app.get('/api/locations', async (req, res) => {
    const locations = await storage.getLocations();
    res.json(locations);
});

app.post('/api/locations', async (req, res) => {
    const error = validateLocation(req.body);
    if (error) {
        return res.status(400).json({ error });
    }

    const location = await storage.addLocation({
        name: req.body.name.trim(),
        latitude: req.body.latitude,
        longitude: req.body.longitude,
    });
    res.status(201).json(location);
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
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
