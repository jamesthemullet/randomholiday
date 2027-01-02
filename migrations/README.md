# D1 migrations

Schema changes for the `randomholiday` D1 database (bound as `DB` in `wrangler.jsonc`).
Empty for now — the first tables land with ROADMAP.md feature 6's "Accounts" and "Saved trips
in D1" steps.

Create a migration:

```
yarn wrangler d1 migrations create randomholiday <name>
```

Apply it locally (against `.wrangler/state`) or to production:

```
yarn wrangler d1 migrations apply randomholiday --local
yarn wrangler d1 migrations apply randomholiday --remote
```

The `randomholiday-preview` database (used for PR previews, see `wrangler.jsonc`'s `previews`
block) needs the same migrations applied separately.
