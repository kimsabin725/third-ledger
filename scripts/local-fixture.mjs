import assert from "node:assert/strict";
import path from "node:path";
import { realpathSync } from "node:fs";
import { Connection } from "@solana/web3.js";
import { clusterFor } from "../app/cluster.mjs";

export async function checkLocalFixture() {
  const rpc = new URL(process.env.RPC_URL);
  assert.equal(rpc.hostname, "127.0.0.1");
  assert.ok(process.env.LOCAL_RUN_DIR && process.env.DEPLOYER, "저장소 밖의 로컬 시험 디렉터리와 시험용 배포 키가 필요하다.");
  const repo = realpathSync(new URL("../", import.meta.url));
  for (const file of [process.env.LOCAL_RUN_DIR, process.env.DEPLOYER]) {
    assert.ok(path.relative(repo, realpathSync(file)).startsWith(".." + path.sep));
  }
  const probe = new Connection(rpc.href);
  assert.equal(clusterFor(await probe.getGenesisHash(), rpc.href), "local");
}
