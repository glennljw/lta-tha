import { z } from 'zod';
import { SEVERITIES } from '../api/types';

export const DESCRIPTION_MIN = 10;
export const DESCRIPTION_MAX = 2000;

// Same rules as the backend (faults.schemas.ts): the server stays the authority.
export const reportFaultSchema = z.object({
  assetId: z.string().min(1, 'Choose an asset'),
  severity: z.enum(SEVERITIES, { error: 'Choose a severity' }),
  description: z
    .string()
    .trim()
    .min(DESCRIPTION_MIN, `Describe the fault in at least ${DESCRIPTION_MIN} characters`)
    .max(DESCRIPTION_MAX, `Keep the description under ${DESCRIPTION_MAX} characters`),
});

export type ReportFaultInput = z.infer<typeof reportFaultSchema>;
export type ReportField = keyof ReportFaultInput;
export const REPORT_FIELDS: readonly ReportField[] = ['assetId', 'severity', 'description'];
