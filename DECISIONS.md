# Decisions

## Architecture
- **JSON file + Promise queue.** Add and delete are chained on one Promise so their read-modify-write steps can't interleave. *Rejected:* SQLite (extra dependency for a few records) and file locks (unneeded in one process).
- **Temp file, then rename.** `locations.json` is replaced in one step, so it is never half-written.
- **Server-side geocoding outside the queue; `providerId` duplicate check inside it.** Slow lookups don't block writes, and concurrent adds of one city can't both be saved. *Rejected:* matching on name, since spellings vary.
- **All Open-Meteo calls in `weather.js`.** These calls use native `fetch` with a 5 s timeout. Failures map to 502 (network or HTTP error) or 504 (timeout).
- **In-memory `Map` cache with a 10-minute TTL, storing successful results only.** On a failed refresh, the last good result is returned with `stale: true`. *Rejected:* caching errors, which would hide recovery for the full TTL.
- **Vanilla frontend, one weather request per card.** Each card loads independently. API text is set only with `textContent`.

## Corrections made during review
1. **Reads removed from the mutation queue** (`f90eb66`). Atomic rename already means a reader sees a complete old or new file, so queuing reads only added latency behind writes.
2. **Cache timestamp recorded after a successful fetch** (`e9534d6`). It was taken before the request, so a slow response expired early and reported an earlier `fetchedAt`.

## Limitations and changes at scale
- **Single process.** The queue and cache only work within one process. Several instances would need a transactional database and a shared cache such as Redis.
- **Whole-file storage.** Every write rewrites the whole file and every read parses it. There is no `fsync`, so durability after a power loss isn't guaranteed.
- **Cache housekeeping.** Entries aren't cleared on delete, concurrent cache misses aren't deduplicated, and there is no rate limiting.
- **One shared watchlist.** There are no users or authentication.
- **First geocoding match only.** Ambiguous names can't be chosen between.
- **Fixed settings.** The port, units and geocoding language are hard-coded.

## Scope reductions for three hours
- No automated test suite.
- No disambiguation picker, forecasts, editing or auto-refresh.
- No environment configuration, structured logging or deployment setup.

## Testing performed
- **Manual curl tests: persistence phase** (coordinate-based POST, since replaced):
  - 201 for a valid add; 400 for invalid latitude, invalid JSON and a missing body
  - 20 concurrent POSTs all saved
  - DELETE 204, then 404
- **Manual curl tests: current API**, against live Open-Meteo:
  - "Berlin" 201, "berlin" 409, a nonsense name 404, a blank name 400
  - 5 concurrent "Tokyo" POSTs → one 201 and four 409s
  - weather `cached: false` (0.37 s), then `cached: true` (0.002 s); unknown ID 404
- **Simulated backend failures.** A Node script replaced `fetch` and `Date.now` and called `getWeather` directly. It was re-run after correction 2.
  - A cache hit made no new request.
  - After TTL expiry with the network down: stale result with `staleReason`.
  - The next successful call refetched.
  - With nothing cached: network error 502, simulated timeout 504, HTTP 500 502.
  - Failures were not cached.
  - The script is not in the repo, and no real 5 s timeout was triggered.
- **Clean install** in a sandbox without network access: fresh clone, `npm ci`, `node server.js`.
  - The page and `GET /api/locations` (`[]`) worked.
  - POST returned 502 from a real geocoding failure, and no file was written.
- **Frontend:** headless Firefox screenshots at 800 px and 375 px showed the list with weather loaded.
- **Not tested:**
  - adding and removing in the browser UI
  - the empty, error and stale states as rendered
  - the weather endpoint during a real outage
  - other browsers and accessibility
  - Node 20–25 (all runs used Node 26)
  - load
