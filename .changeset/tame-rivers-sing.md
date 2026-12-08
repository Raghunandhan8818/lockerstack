---
"@lockerstack/react": minor
---

Add `@lockerstack/react`: a `useDigiLocker()` hook driving the session
lifecycle (redirect mode only) against your own `@lockerstack/server`-
backed routes. `start()` POSTs to your configured `sessionEndpoint` and
navigates to the returned `authorizeUrl`; on return, the hook reads
`?sid=`/`?error=` from the URL, fetches
`GET {sessionEndpoint}/{id}/documents` on success, and strips the query
string either way. `status` is `'idle' | 'authorizing' | 'processing' |
'ready' | 'denied' | 'cancelled' | 'expired' | 'failed'`. `react` is a
peer dependency. Popup auth mode and React Native are not implemented
this round.
