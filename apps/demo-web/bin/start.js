#!/usr/bin/env node
import { startDemo } from '../dist/index.js';

const port = process.env.PORT ? Number(process.env.PORT) : undefined;
const demo = await startDemo({ port });
console.log(`LockerStack demo (SIMULATED, not the real DigiLocker service) running at ${demo.url}`);
console.log('Open that URL in a browser and click "Connect to DigiLocker (Simulated)".');
