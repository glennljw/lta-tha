import express from 'express';
import { stubAuth } from './auth/stubAuth.js';
import { NotFoundError } from './errors/AppError.js';
import { errorHandler } from './errors/errorHandler.js';
import { faultsRouter } from './faults/faults.routes.js';
import { referenceRouter } from './reference/reference.routes.js';

export function createApp() {
  const app = express();
  app.use(express.json());

  // Public: no X-User-Id needed.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const api = express.Router();
  api.use(stubAuth);
  api.use(referenceRouter);
  api.use('/faults', faultsRouter);
  app.use('/api', api);

  app.use(() => {
    throw new NotFoundError('Route not found');
  });
  app.use(errorHandler);

  return app;
}
