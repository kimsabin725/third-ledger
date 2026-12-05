import { setTimeout as delay } from "node:timers/promises";

export async function readAtStartup(read, { once, interval, report }) {
  for (;;) {
    try { return await read(); }
    catch (error) {
      report(error);
      if (once) throw error;
      await delay(interval);
    }
  }
}

export async function pollCycle(pairs, { clock, prepare, scan, report }) {
  let now;
  try { now = await clock(); }
  catch (error) {
    report(error);
    return error;
  }
  prepare(now);
  let firstError;
  for (const pair of pairs) {
    try { await scan(pair, now); }
    catch (error) {
      report(error, pair);
      firstError ??= error;
    }
  }
  return firstError;
}
