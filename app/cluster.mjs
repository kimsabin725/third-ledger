const publicChains = new Map([
  ["EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", "devnet"],
  ["5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d", "mainnet"],
  ["4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY", "testnet"]
]);

export function clusterFor(genesis, endpoint) {
  if (publicChains.has(genesis)) return publicChains.get(genesis);
  return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(endpoint).hostname) ? "local" : "unknown";
}
