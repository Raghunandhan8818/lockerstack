#!/usr/bin/env node
import { startSimulator } from '../dist/index.js';

const port = process.env.PORT ? Number(process.env.PORT) : undefined;
const { url } = await startSimulator({ port });
console.log(
  `LockerStack simulator (SIMULATED, not the real DigiLocker service) listening at ${url}`,
);
