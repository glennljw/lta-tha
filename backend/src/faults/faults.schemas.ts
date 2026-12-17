import { z } from 'zod';
import { STATUSES } from '../domain/lifecycle.js';

export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export const statusSchema = z.enum(STATUSES);
export const severitySchema = z.enum(SEVERITIES);

/** Same rule as the description_len CHECK constraint: 10-2000 chars after trimming. */
export const descriptionSchema = z.string().trim().min(10).max(2000);

export const listFaultsQuery = z.object({
  status: statusSchema.optional(),
  severity: severitySchema.optional(),
  station: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListFaultsQuery = z.infer<typeof listFaultsQuery>;

export const createFaultBody = z.object({
  assetId: z.string().trim().min(1),
  description: descriptionSchema,
  severity: severitySchema,
});
export type CreateFaultBody = z.infer<typeof createFaultBody>;

export const transitionBody = z.object({
  to: statusSchema,
  version: z.number().int().min(1),
  note: z.string().max(2000).optional(),
  reason: z.string().max(2000).optional(),
});
export type TransitionBody = z.infer<typeof transitionBody>;
