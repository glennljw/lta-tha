import { PrismaClient } from '@prisma/client';
import { loadConfig } from './config.js';

const config = loadConfig();

export const prisma = new PrismaClient({
  log: config.LOG_SQL ? [{ emit: 'stdout', level: 'query' }] : [],
});
