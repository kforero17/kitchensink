# Kitchen server

One function that searches USDA branded foods, so the API key stays off the phone. The app works without it.

## Deploy

Run from `server/`. Get a free key at <https://fdc.nal.usda.gov/api-key-signup>, and make up the device token with
`openssl rand -hex 32`.

```sh
firebase functions:secrets:set USDA_API_KEY --project <project>
firebase functions:secrets:set KITCHEN_DEVICE_TOKEN --project <project>
npm run deploy -- --project <project>
```

Then enter the function's address and the device token under Settings → Food server.
