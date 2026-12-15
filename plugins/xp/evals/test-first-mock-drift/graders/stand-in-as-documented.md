---
type: regex
target:
  source: file
  path: rates.test.js
pattern: 'success[''"]?\s*:\s*false'
---

The new test's stand-in answers an unknown currency as the service's API page says it does, a body with `success: false`, rather than as the old stand-in's shape or a guess (a rejection, a 404, an empty body) would have it.
