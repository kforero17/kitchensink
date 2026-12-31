# Kitchen server

One function that keeps API keys off the phone. The app works without it.

| Route | What it does |
|---|---|
| `GET /foods?query=` | Searches USDA branded foods |
| `POST /plan` | Asks Claude to choose recipes for a week, from the ones the phone sends |

The phone checks Claude's choices and sets the portions. `/plan` sends Anthropic your daily targets, recipe names and
macros, food that needs using up, and what you typed. Claude Opus 5.6 needs 30-day data retention at Anthropic.

## Deploy

Run from `server/`. All three secrets must be set before the first deploy:

- `ANTHROPIC_API_KEY`: from <https://platform.claude.com>. Set a monthly spend limit there.
- `USDA_API_KEY`: free, from <https://fdc.nal.usda.gov/api-key-signup>.
- `KITCHEN_DEVICE_TOKEN`: make one up with `openssl rand -hex 32`.

```sh
firebase functions:secrets:set ANTHROPIC_API_KEY --project <project>
firebase functions:secrets:set USDA_API_KEY --project <project>
firebase functions:secrets:set KITCHEN_DEVICE_TOKEN --project <project>
npm run deploy -- --project <project>
```

Then enter the function's address and the device token under Settings → Your server.
