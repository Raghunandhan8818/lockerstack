#!/usr/bin/env node
import { startDemo } from '../dist/index.js';

let port;
if (process.env.PORT) {
  port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Invalid PORT env var: "${process.env.PORT}" is not a valid port number.`);
    process.exit(1);
  }
}

const demo = await startDemo({ port });
console.log(`LockerStack demo (SIMULATED, not the real DigiLocker service) running at ${demo.url}`);
console.log('Open that URL in a browser and click "Connect to DigiLocker (Simulated)".');

process.on('SIGINT', async () => {
  await demo.close();
  process.exit(0);
});
