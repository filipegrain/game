// One balance-sim worker thread: loads the game once, then runs each job it is sent and posts back the result.
import { parentPort, workerData } from 'node:worker_threads';
import { loadGame, applyOverrides } from './realm.mjs';

loadGame(workerData.repo);
applyOverrides(globalThis.CONFIG, workerData.overrides);
parentPort.on('message', (job) => parentPort.postMessage(globalThis.SimRunner.run(job)));
