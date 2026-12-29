# Decisions

This file records the design choices made for the initial Lost-phone drill framework, keeping everything as close as possible to `README.md`.

## 1. Zero dependencies, offline-first plain HTML/CSS/JS
- **Choice:** Use vanilla HTML, CSS, and JavaScript with no build step, bundler, or npm dependencies. Use Node's built-in test runner (`node --test`) for tests.
- **Why:** The tool must be a single web page that works completely offline, even when opened directly via `file://`. ES module `<script type="module">` imports are blocked by browsers on `file://` due to CORS, so `src/engine.js` and `src/sample-data.js` use a small dual-mode export (`window.LostPhoneDrill` in the browser, `module.exports` in Node). That keeps the engine cleanly separated from the UI while working offline with zero setup.

## 2. Recovery model: methods and locations, never secrets
- **Choice:** Each account has an `id`, `name`, and a list of `methods`. Each method has a `type` (`authenticator`, `sms`, `passkey`, `backup_codes`, `recovery_email`, `signed_in_device`), a `location` (`phone`, `paper`, `laptop`, `security_key`, `other_device`, `trusted_person`) for non-email methods, or a `targetAccountId` when `type` is `recovery_email`.
- **Why:** Matches the README directly ("list how each of your accounts can be recovered"). No fields exist for passwords, codes, keys, or recovery phrases.

## 3. Reachability and cycle detection
- **Choice:** Losing the phone is modeled as removing `location === 'phone'` (generalized in the engine as a `lostLocations` list defaulting to `['phone']` for future extension). Reachability is computed as a least fixed point (BFS from accounts with at least one surviving non-email method). Any account not reached is locked out.
- **Why:** Least fixed-point reachability naturally handles arbitrarily deep chains (`A -> B -> C`) and cycles (`A -> B -> A` has no base-case entry point, so both remain locked). For locked accounts, a depth-first trace with a path-visited set produces a short human-readable chain of reasons and flags circular dependencies explicitly.

## 4. Fix-first ranking
- **Choice:** For each locked account, the engine simulates adding one phone-independent recovery method (printing its backup codes) and re-runs reachability to count how many locked accounts that single fix would rescue. Fixes are sorted by rescued count descending, breaking ties by cycle membership, upstream dependents, and name.
- **Why:** Directly answers "what to fix first" by impact, so fixing an upstream email account that unlocks several downstream accounts always ranks above fixing a single leaf account.

## 5. Browser-only persistence
- **Choice:** Save the user's account list only in `localStorage` under a single key (`lost-phone-drill.accounts.v1`), with a "Delete all data" button. Both that button and "Load sample accounts" ask first if there is a list to lose.
- **Why:** Keeps all data strictly in the browser, works offline, and lets the user erase it at any time.
