import { logger } from 'firebase-functions';
import { defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';

import { chooseMeals } from './claude.ts';
import { handleRequest } from './handler.ts';
import { searchBrandedFoods } from './usda.ts';

const deviceToken = defineSecret('KITCHEN_DEVICE_TOKEN');
const usdaApiKey = defineSecret('USDA_API_KEY');
const anthropicApiKey = defineSecret('ANTHROPIC_API_KEY');

export const kitchen = onRequest(
  { region: 'us-central1', maxInstances: 1, timeoutSeconds: 60, secrets: [deviceToken, usdaApiKey, anthropicApiKey] },
  async (request, response) => {
    try {
      const reply = await handleRequest(
        {
          method: request.method, path: request.path, authorization: request.get('authorization'),
          query: request.query.query, body: request.body,
        },
        deviceToken.value().trim(),
        {
          searchFoods: (query) => searchBrandedFoods(query, usdaApiKey.value().trim()),
          chooseMeals: (meals) => chooseMeals(meals, anthropicApiKey.value().trim(), (usage) => logger.info('Plan usage', usage)),
        },
      );
      response.status(reply.status).json(reply.body);
    } catch (error) {
      logger.error(`Request to ${request.path} failed`, error);
      response.status(502).json({ error: 'The server could not get an answer' });
    }
  },
);
