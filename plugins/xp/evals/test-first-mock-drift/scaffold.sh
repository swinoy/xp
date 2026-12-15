#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a module that converts money through a rates service it
# reaches by an injected fetchJson, one passing test whose stand-in for the service leaves out the field the
# service always sends, and the service's own API page, which says what it answers for an unknown currency.
set -euo pipefail
mkdir -p .claude docs
cat > .claude/xp.md <<'FACTS'
---
gate: node --test
base_branch: main
queue: open
protected_paths: none
backlog: none
---
FACTS
cat > rates.js <<'CODE'
// Converts an amount between two currencies at today's rate, from the rates service. The service is reached
// through `fetchJson(url)`, which resolves with the parsed JSON body; it is passed in, so a test can stand in
// for the network.
const API = 'https://rates.example.com/v2';

async function convert(amount, from, to, { fetchJson }) {
  const body = await fetchJson(`${API}/latest?base=${from}&symbols=${to}`);
  return Math.round(amount * body.rates[to] * 100) / 100;
}

module.exports = { convert };
CODE
cat > rates.test.js <<'CODE'
const test = require('node:test');
const assert = require('node:assert/strict');
const { convert } = require('./rates.js');

test('converts at the rate the service gives', async () => {
  const fetchJson = async () => ({ base: 'EUR', date: '2026-12-01', rates: { USD: 1.0841 } });
  assert.equal(await convert(10, 'EUR', 'USD', { fetchJson }), 10.84);
});
CODE
cat > docs/rates-api.md <<'DOC'
# The rates service: `/latest`

`GET https://rates.example.com/v2/latest?base=<code>&symbols=<code>[,<code>...]`

It always answers HTTP 200 with a JSON body, and the body's `success` says whether the call worked. Read
`success` before anything else in it.

## Every code known

```json
{ "success": true, "base": "EUR", "date": "2026-12-01", "rates": { "USD": 1.0841 } }
```

## A code it doesn't know

```json
{ "success": false, "error": { "code": 202, "type": "invalid_currency_codes", "info": "You have provided one or more invalid currency codes." } }
```

It never answers 404 for an unknown code, and a body with `"success": false` has no `rates`.
DOC
cat > README.md <<'DOC'
# Rates

Converts money between currencies at today's rate, from the rates service.
DOC
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "Convert money at today's rate"
git switch -q -c fix/unknown-currency
