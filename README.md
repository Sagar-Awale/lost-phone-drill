# Lost-phone drill

**Problem:** Login codes, passkeys and backups often all live on one phone. People find out which accounts they're locked out of only after they lose it.

**Solution:** List how each of your accounts can be recovered, then pretend to lose the phone. The tool shows which accounts would lock you out and what to fix first.

## How to run it

### Open the app (offline)
Open `index.html` directly in any web browser — no server, build step, or internet connection is required.

1. Click **Load sample accounts** (or add your own accounts and recovery methods).
2. Click **Lose my phone** to see which accounts remain reachable, which would lock you out, and what to fix first.
3. Click **Delete all data** at any time to clear your list from the browser.

### Run the tests
Requires Node.js (uses the built-in test runner, no dependencies to install):

```sh
node --test
```
