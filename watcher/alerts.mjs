import fs from "node:fs/promises";

export async function alerts(genesis, pair) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{20,50}$/.test(genesis)) throw new Error("체인 식별자 오류");
  const file = new URL("./log/" + genesis + ".jsonl", import.meta.url);
  let handle;
  try {
    handle = await fs.open(file, "r");
    const {size} = await handle.stat();
    const length = Math.min(size, 256 * 1024);
    const {buffer,bytesRead} = await handle.read(Buffer.alloc(length), 0, length, size-length);
    const lines = buffer.toString("utf8",0,bytesRead).split("\n");
    if (length < size) lines.shift();
    const result = [];
    for (const line of lines) {
      if (!line) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      if (row.pair === pair && (row.rules?.length || row.result || row.error)) result.push({
        time: row.loggedAt, rules: row.rules, action: row.action, model: row.answer?.model, result: row.result ?? row.error ?? row.answer?.reason, signature: row.signature ?? row.trigger ?? row.event?.signature
      });
    }
    return result.slice(-30).reverse();
  } catch(e) { if(e.code === "ENOENT") return []; throw e; }
  finally { await handle?.close(); }
}
