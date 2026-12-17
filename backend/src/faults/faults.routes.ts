import { Router } from 'express';
import { currentUser } from '../auth/stubAuth.js';
import { createFaultBody, listFaultsQuery, transitionBody } from './faults.schemas.js';
import { changeStatus, createFault, getFault, listFaults } from './faults.service.js';

// HTTP only: parse -> call service -> respond. No business rules here.
export const faultsRouter = Router();

faultsRouter.get('/', async (req, res) => {
  const query = listFaultsQuery.parse(req.query);
  res.json(await listFaults(currentUser(req), query));
});

faultsRouter.post('/', async (req, res) => {
  const body = createFaultBody.parse(req.body);
  res.status(201).json(await createFault(currentUser(req), body));
});

faultsRouter.get('/:id', async (req, res) => {
  res.json(await getFault(currentUser(req), req.params.id));
});

faultsRouter.post('/:id/transitions', async (req, res) => {
  const body = transitionBody.parse(req.body);
  res.json(await changeStatus(currentUser(req), req.params.id, body));
});
