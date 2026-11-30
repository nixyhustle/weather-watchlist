const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = path.join(__dirname, 'locations.json');
const TEMP_FILE = DATA_FILE + '.tmp';

// Every operation that touches the file is chained onto this promise,
// so only one read-modify-write runs at a time.
let queue = Promise.resolve();

function enqueue(task) {
    const result = queue.then(task);
    // Keep the queue alive even if this task fails.
    queue = result.catch(() => {});
    return result;
}

async function readLocations() {
    try {
        const text = await fs.readFile(DATA_FILE, 'utf8');
        return JSON.parse(text);
    } catch (err) {
        if (err.code === 'ENOENT') {
            return []; // No file yet: start with an empty list.
        }
        throw err;
    }
}

async function writeLocations(locations) {
    // Write to a temp file first, then rename. Rename is atomic,
    // so locations.json is never left half-written.
    await fs.writeFile(TEMP_FILE, JSON.stringify(locations, null, 2));
    await fs.rename(TEMP_FILE, DATA_FILE);
}

function getLocations() {
    return enqueue(() => readLocations());
}

function addLocation({ name, latitude, longitude }) {
    return enqueue(async () => {
        const locations = await readLocations();
        const location = { id: crypto.randomUUID(), name, latitude, longitude };
        locations.push(location);
        await writeLocations(locations);
        return location;
    });
}

// Resolves to true if a location was removed, false if the ID was not found.
function deleteLocation(id) {
    return enqueue(async () => {
        const locations = await readLocations();
        const remaining = locations.filter((location) => location.id !== id);
        if (remaining.length === locations.length) {
            return false;
        }
        await writeLocations(remaining);
        return true;
    });
}

module.exports = { getLocations, addLocation, deleteLocation };
