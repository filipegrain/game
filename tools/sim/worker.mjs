// One balance-sim worker thread: loads the game once, then runs each job it is sent and posts back the result.
import { parentPort, workerData } from 'node:worker_threads';
import { loadGame } from './realm.mjs';

loadGame(workerData.repo);
parentPort.on('message', (job) => parentPort.postMessage(globalThis.SimRunner.run(job)));
