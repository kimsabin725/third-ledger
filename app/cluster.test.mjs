import assert from "node:assert/strict";
import test from "node:test";
import { clusterFor } from "./cluster.mjs";

test("공개 체인은 로컬 프록시를 통해서도 전체 genesis hash로 구분한다", () => {
  for (const url of ["http://127.0.0.1:8899", "https://rpc.example"]) {
    assert.equal(clusterFor("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d", url), "mainnet");
    assert.equal(clusterFor("EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", url), "devnet");
    assert.equal(clusterFor("4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY", url), "testnet");
  }
});
