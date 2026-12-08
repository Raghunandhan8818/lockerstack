#!/usr/bin/env node
import { startSimulator } from '../dist/index.js';

let port;
if (process.env.PORT) {
  port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Invalid PORT env var: "${process.env.PORT}" is not a valid port number.`);
    process.exit(1);
  }
}

const { url } = await startSimulator({ port });
console.log(
  `LockerStack simulator (SIMULATED, not the real DigiLocker service) listening at ${url}`,
);
