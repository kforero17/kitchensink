import { logger } from 'firebase-functions';
import { defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';

import { handleFoods } from './handler.ts';
import { searchBrandedFoods } from './usda.ts';

const deviceToken = defineSecret('KITCHEN_DEVICE_TOKEN');
const usdaApiKey = defineSecret('USDA_API_KEY');

export const kitchen = onRequest(
  { region: 'us-central1', maxInstances: 1, timeoutSeconds: 15, secrets: [deviceToken, usdaApiKey] },
  async (request, response) => {
    try {
      const reply = await handleFoods(
        { method: request.method, path: request.path, authorization: request.get('authorization'), query: request.query.query },
        deviceToken.value().trim(),
        (query) => searchBrandedFoods(query, usdaApiKey.value().trim()),
      );
      response.status(reply.status).json(reply.body);
    } catch (error) {
      logger.error('Food search failed', error);
      response.status(502).json({ error: 'Food search failed' });
    }
  },
);
