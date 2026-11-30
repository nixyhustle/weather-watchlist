# Weather Watchlist

A small web app for keeping a list of cities and seeing their current temperature, humidity and wind speed. Cities are looked up by name and weather is fetched from [Open-Meteo](https://open-meteo.com/) (no API key needed). All Open-Meteo calls are made by the Express backend; the browser only talks to this server.

## Requirements

- Node.js 20 or newer (includes npm)
- Git
- Outbound internet access to `geocoding-api.open-meteo.com` and `api.open-meteo.com`
- Port 3000 free

## Install and run

```bash
git clone https://github.com/nixyhustle/weather-watchlist.git
cd weather-watchlist
npm ci
node server.js
```

Open http://localhost:3000. Stop the server with `Ctrl+C`.

There is no `npm start` script and no build step. The port is fixed at 3000 in `server.js`. `npm ci` installs the exact versions from `package-lock.json`; the only dependency is Express 5.

## Using the app

- Type a city name and press **Add**. The server picks the first Open-Meteo geocoding match. Unknown cities, duplicates and lookup failures are shown as a message under the input.
- Each saved city is a card showing its name, country, temperature (°C), humidity (%) and wind speed (km/h). Each card loads its weather independently and shows its own loading, error (with Retry) or "last known weather" state.
- **Remove** deletes a city.

## Architecture

```
public/        Static frontend: index.html, app.js, style.css (vanilla, no build)
server.js      Express app: routes, input validation, error-to-status mapping
storage.js     locations.json persistence: mutation queue, atomic writes
weather.js     All Open-Meteo calls: geocoding, current weather, in-memory cache
```

- **server.js** serves `public/` and the JSON API. Express 5 forwards errors thrown in async handlers to one error handler, which maps invalid JSON to 400, Open-Meteo failures to 502/504 and anything else to 500.
- **storage.js** keeps all locations in a single JSON file. Writes (add, delete) run one at a time through a shared Promise queue. Reads go straight to the file.
- **weather.js** uses native `fetch` with a 5-second timeout (`AbortSignal.timeout`). Successful weather results are cached in memory for 10 minutes per location.

## API

Responses are JSON, except a successful `DELETE`, which returns `204 No Content` with an empty body. Errors have the shape `{ "error": "message" }`.

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /api/locations` | — | `200` array of locations | `500` |
| `POST /api/locations` | `{ "name": "Berlin" }` | `201` new location | `400` invalid name or JSON · `404` no geocoding match · `409` already saved (also returns `location`) · `502`/`504` geocoding failed |
| `DELETE /api/locations/:id` | — | `204`, no body | `404` unknown ID |
| `GET /api/locations/:id/weather` | — | `200` weather | `404` unknown ID · `502`/`504` weather fetch failed and nothing cached |

`name` must be a non-empty string of at most 100 characters (it is trimmed).

A location:

```json
{ "id": "b2191f15-…", "providerId": 2950159, "name": "Berlin", "country": "Germany",
  "latitude": 52.52437, "longitude": 13.41053 }
```

A weather response:

```json
{ "locationId": "b2191f15-…", "name": "Berlin", "temperatureC": -1, "humidityPercent": 77,
  "windSpeedKmh": 10.7, "observedAt": "2026-11-30T01:15", "fetchedAt": "2026-11-30T01:21:28.768Z",
  "cached": false, "stale": false }
```

- `cached: true` means the result came from the in-memory cache.
- `stale: true` means a refresh failed and the last successful result is being returned instead. A `staleReason` field then describes the failure.

Example:

```bash
curl -X POST localhost:3000/api/locations -H 'Content-Type: application/json' -d '{"name":"Berlin"}'
curl localhost:3000/api/locations

# Set ID to an "id" value from the list above, then:
ID="paste-an-id-here"
curl "localhost:3000/api/locations/$ID/weather"
curl -i -X DELETE "localhost:3000/api/locations/$ID"   # -i shows the 204 status; the body is empty
```

## Storage behavior

- Locations are stored in `locations.json` in the project root. The file is git-ignored. If it does not exist, the list is empty; it is created on the first add.
- Add and delete each read the file, change the list and write it back. These read-modify-write steps are chained on one shared Promise, so concurrent requests cannot overwrite each other's changes.
- The duplicate check (same Open-Meteo `providerId`) runs inside that queue, so two simultaneous requests for the same city produce one `201` and one `409`.
- Geocoding happens before the queue, so a slow lookup does not block other writes.
- Each write goes to `locations.json.tmp` and is then renamed over `locations.json`. The rename replaces the file in one step, so the file is never half-written. For the same reason, reads do not need to wait in the queue.
- If Open-Meteo is unavailable, requests fail before any write, so saved locations are unaffected.
- The weather cache is in memory only. It is empty after a restart.
