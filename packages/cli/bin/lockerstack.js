#!/usr/bin/env node
import { runDoctor, runInit, runSimulate } from '../dist/index.js';

function parseFlag(argv, name) {
  const index = argv.indexOf(`--${name}`);
  if (index === -1 || index === argv.length - 1) {
    return undefined;
  }
  return argv[index + 1];
}

const [command, ...rest] = process.argv.slice(2);

if (command === 'doctor') {
  const results = await runDoctor(process.env);
  let anyFailed = false;
  for (const result of results) {
    console.log(`${result.pass ? '✓' : '✗'} ${result.name}: ${result.message}`);
    if (!result.pass) {
      anyFailed = true;
    }
  }
  process.exit(anyFailed ? 1 : 0);
} else if (command === 'simulate') {
  const scenario = parseFlag(rest, 'scenario');
  const portFlag = parseFlag(rest, 'port');
  const port = portFlag !== undefined ? Number(portFlag) : undefined;

  try {
    const handle = await runSimulate({ scenario, port });
    console.log(
      `LockerStack simulator (SIMULATED, not the real DigiLocker service) listening at ${handle.url}`,
    );
    process.on('SIGINT', async () => {
      await handle.close();
      process.exit(0);
    });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
} else if (command === 'init') {
  const dirFlag = parseFlag(rest, 'dir');
  const force = rest.includes('--force');
  try {
    const result = await runInit({ dir: dirFlag ?? process.cwd(), force });
    for (const file of result.filesWritten) {
      console.log(`wrote ${file}`);
    }
    process.exit(0);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
} else {
  console.error(`Unknown command: ${command ?? '(none)'}`);
  console.error('Usage: lockerstack <doctor|simulate|init>');
  process.exit(1);
}
