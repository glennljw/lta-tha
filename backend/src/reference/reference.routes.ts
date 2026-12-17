import { Router } from 'express';
import { currentUser } from '../auth/stubAuth.js';
import { listAssets, listStations } from './reference.service.js';

export const referenceRouter = Router();

referenceRouter.get('/me', (req, res) => {
  res.json(currentUser(req));
});

referenceRouter.get('/stations', async (_req, res) => {
  res.json(await listStations());
});

referenceRouter.get('/assets', async (_req, res) => {
  res.json(await listAssets());
});
