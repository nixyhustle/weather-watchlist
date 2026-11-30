# Decisions

## Architecture
- **JSON file with a Promise queue.** Add and delete are serialized to prevent lost updates. Writes go to a temp file that is then renamed, so JSON is never partial. *Rejected:* SQLite (a dependency for a few records) and file locks (unneeded in one process).
- **Server-side geocoding.** It runs outside the queue, while the `providerId` duplicate check runs inside it. *Rejected:* name matching, because spellings vary.
- **All Open-Meteo calls in `weather.js`.** They use native `fetch` with a 5 s timeout and return 502 or 504 on failure.
- **10-minute in-memory cache of successful results only.** If a refresh fails, the last result is returned with `stale: true`. *Rejected:* caching errors, which would mask recovery.
- **Vanilla frontend.** Each card makes its own weather request, and API text uses `textContent`.

## Corrections to AI-generated code
1. **Reads removed from the mutation queue** (`f90eb66`). Atomic rename already guarantees reads see a complete file.
2. **Cache timestamp set after a successful fetch** (`e9534d6`). It was set before the request, so slow responses expired early.

## Limitations at scale
- The queue and cache are per process. Several instances would need a transactional database and a shared cache.
- Every write rewrites the whole file, with no `fsync`.
- The cache has no eviction, and there is no rate limiting.
- There is one shared watchlist with no authentication, and the first geocoding match is always used.

## Scope reductions
- No automated tests, disambiguation picker, forecasts, auto-refresh or environment configuration.

## Testing
- **Manual curl tests:** 400, 404 and 409 errors; concurrent adds all saved; concurrent duplicates gave one 201; DELETE 204; a weather cache hit on the second call.
- **Simulated failures** (mocked `fetch`, script not in the repo): stale fallback and recovery; 502 or 504 with nothing cached; failures not cached.
- **Clean clone, offline:** `npm ci` and startup succeeded; POST returned 502 with nothing written.
- **Manual browser tests (Firefox), all passed:**
  - adding and removing cities, and the list persisting after a page refresh
  - the empty state, and the weather error state during a network outage
  - the stale state with its warning, tested with the TTL temporarily set to 10 s and then restored to 10 minutes
  - the Network tab showed every API request going only to `localhost:3000`
- **Not tested:** other browsers, Node versions below 26, a real 5 s timeout, accessibility and load.
