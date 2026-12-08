#!/usr/bin/env node
import { startDocs } from '../dist/index.js';

let port;
if (process.env.PORT) {
  port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Invalid PORT env var: "${process.env.PORT}" is not a valid port number.`);
    process.exit(1);
  }
}

const docs = await startDocs({ port });
console.log(`LockerStack docs site running at ${docs.url}`);

process.on('SIGINT', async () => {
  await docs.close();
  process.exit(0);
});
