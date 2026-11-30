const form = document.getElementById('add-form');
const input = document.getElementById('city-input');
const addButton = document.getElementById('add-button');
const message = document.getElementById('message');
const listStatus = document.getElementById('list-status');
const emptyState = document.getElementById('empty-state');
const list = document.getElementById('location-list');

// Calls our backend and returns the parsed JSON body.
// Throws an Error with the server's message when the request fails.
async function api(path, options = {}) {
    let response;
    try {
        response = await fetch(path, options);
    } catch {
        throw new Error('Could not reach the server. Check your connection and try again.');
    }

    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
        const error = new Error((data && data.error) || `Request failed (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return data;
}

// Creates an element with an optional class and text.
// textContent is used so text from the API is never interpreted as HTML.
function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function showMessage(text, type) {
    message.textContent = text;
    message.className = `message ${type || ''}`;
}

function updateEmptyState() {
    emptyState.hidden = list.children.length > 0;
}

function formatValue(value, unit) {
    return typeof value === 'number' ? `${value}${unit}` : '—';
}

// ---------- Weather (one request per card) ----------

async function loadWeather(location, card) {
    const weatherBox = card.querySelector('.weather');
    weatherBox.replaceChildren(createElement('p', 'weather-status', 'Loading weather…'));

    try {
        const weather = await api(`/api/locations/${encodeURIComponent(location.id)}/weather`);
        renderWeather(weatherBox, weather);
    } catch (err) {
        const retryButton = createElement('button', 'link-button', 'Retry');
        retryButton.type = 'button';
        retryButton.addEventListener('click', () => loadWeather(location, card));

        const errorText = createElement('p', 'weather-status error', `Weather unavailable: ${err.message} `);
        errorText.append(retryButton);
        weatherBox.replaceChildren(errorText);
    }
}

function renderWeather(weatherBox, weather) {
    const stats = createElement('dl', 'stats');
    const rows = [
        ['Temperature', formatValue(weather.temperatureC, '°C')],
        ['Humidity', formatValue(weather.humidityPercent, '%')],
        ['Wind', formatValue(weather.windSpeedKmh, ' km/h')],
    ];
    for (const [label, value] of rows) {
        const stat = createElement('div', 'stat');
        stat.append(createElement('dt', null, label), createElement('dd', null, value));
        stats.append(stat);
    }
    weatherBox.replaceChildren(stats);

    if (weather.stale) {
        const time = new Date(weather.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        weatherBox.append(createElement('p', 'weather-status stale',
            `Couldn't refresh. Showing last known weather from ${time}.`));
    }
}

// ---------- Location cards ----------

function createCard(location) {
    const card = createElement('li', 'card');

    const header = createElement('div', 'card-header');
    const title = createElement('div');
    title.append(createElement('h2', 'city', location.name));
    if (location.country) {
        title.append(createElement('p', 'country', location.country));
    }

    const removeButton = createElement('button', 'remove-button', 'Remove');
    removeButton.type = 'button';
    removeButton.setAttribute('aria-label', `Remove ${location.name}`);
    removeButton.addEventListener('click', () => removeLocation(location, card, removeButton));

    header.append(title, removeButton);
    card.append(header, createElement('div', 'weather'));
    return card;
}

function addCard(location) {
    const card = createCard(location);
    list.append(card);
    updateEmptyState();
    loadWeather(location, card); // Not awaited: each card loads on its own.
}

async function removeLocation(location, card, removeButton) {
    removeButton.disabled = true;
    try {
        await api(`/api/locations/${encodeURIComponent(location.id)}`, { method: 'DELETE' });
    } catch (err) {
        if (err.status !== 404) { // 404 means it is already gone, so remove the card anyway.
            showMessage(`Could not remove ${location.name}: ${err.message}`, 'error');
            removeButton.disabled = false;
            return;
        }
    }
    card.remove();
    updateEmptyState();
    showMessage(`Removed ${location.name}.`, 'success');
}

// ---------- Adding a city ----------

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) {
        showMessage('Please enter a city name.', 'error');
        return;
    }

    addButton.disabled = true;
    addButton.textContent = 'Adding…';
    showMessage('');

    try {
        const location = await api('/api/locations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name }),
        });
        addCard(location);
        input.value = '';
        const place = location.country ? `${location.name}, ${location.country}` : location.name;
        showMessage(`Added ${place}.`, 'success');
    } catch (err) {
        showMessage(err.message, 'error');
    } finally {
        addButton.disabled = false;
        addButton.textContent = 'Add';
        input.focus();
    }
});

// ---------- Initial load ----------

async function loadLocations() {
    try {
        const locations = await api('/api/locations');
        listStatus.hidden = true;
        locations.forEach(addCard);
        updateEmptyState();
    } catch (err) {
        listStatus.textContent = `Could not load your watchlist: ${err.message}`;
        listStatus.classList.add('error');
    }
}

loadLocations();
