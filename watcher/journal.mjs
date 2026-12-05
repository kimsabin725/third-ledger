import fs from "node:fs";
import { createInterface } from "node:readline";
import { finished } from "node:stream/promises";

export const eventId = e => [e.pair, e.signature, e.index].join("/");
const protective = new Set(["pause", "cancel_payee", "cancel_rotation"]);
const terminal = new Set(["확정", "기존 사건", "종료된 제안"]);

// Old logs identify an action by its trigger. The old executor ran them serially.
export class PendingActions {
  entries = new Map();

  remember(row) {
    if (row.event && protective.has(row.action)) {
      this.entries.set(eventId(row.event), { event: row.event, action: row.action });
      return;
    }
    if (!row.result || !protective.has(row.action)) return;
    const id = row.eventId ?? [...this.entries.keys()].reverse().find(id => {
      const item = this.entries.get(id);
      return item.event.pair === row.pair && item.event.signature === row.trigger && item.action === row.action;
    });
    const item = this.entries.get(id);
    if (!item) return;
    if (terminal.has(row.result)) this.entries.delete(id);
    else if (row.signature && ["전송 준비", "제출"].includes(row.result)) item.previousAttempt = row;
  }
}

export async function readJournal(file, remember, warn = console.error) {
  let input;
  try {
    const handle = await fs.promises.open(file, "r");
    input = handle.createReadStream({ encoding: "utf8" });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  const lines = createInterface({ input, crlfDelay: Infinity });
  let lineNumber = 0;
  try {
    for await (const line of lines) {
      lineNumber++;
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line); } catch { /* interrupted append */ }
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        warn(`감시자 로그 ${lineNumber}행을 읽을 수 없어 건너뛴다.`);
        continue;
      }
      remember(row);
    }
  } finally {
    lines.close();
    input.destroy();
    await finished(input);
  }
}
