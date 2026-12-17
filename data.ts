/*
 * DATA · where your agent's information comes from.
 * This implementation now fetches on‑chain data from two independent Sepolia JSON‑RPC endpoints.
 * The request string is expected to be a JSON object with at least an "address"
 * field (a checksummed hex string). Optionally a "blockTag" can be supplied
 * (e.g. "latest" or a hex block number). The function returns the balance in
 * wei from both sources, the block number used for the query, and a flag that
 * indicates whether the two balances differ by more than 2%.
 */

export type Data = {
  /** The original request string */
  request: string;
  /** The address whose balance was queried */
  address: string;
  /** Block tag used for the RPC call */
  blockTag: string;
  /** Balance in wei from the primary RPC (decimal string) */
  balanceWeiPrimary: string;
  /** Balance in wei from the secondary RPC (decimal string) */
  balanceWeiSecondary: string;
  /** True if the two balances differ by more than 2% */
  discrepancy: boolean;
  /** Block number (hex string) at which the balance was read */
  blockNumber: string;
  /** Timestamp of when the data was fetched */
  fetchedAt: string;
};

/**
 * Calls a JSON‑RPC endpoint with the given method.
 * The URL is taken from the provided environment variable.
 */
async function rpcCall(url: string, method: string, params: unknown[]): Promise<any> {
  const body = { jsonrpc: "2.0", id: 1, method, params };
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    throw new Error(`RPC request failed with status ${resp.status}`);
  }
  const json = await resp.json();
  if (json.error) {
    throw new Error(`RPC error: ${json.error.message}`);
  }
  return json.result;
}

/**
 * Helper to compute whether two numeric strings differ by more than `threshold`
 * (expressed as a fraction, e.g. 0.02 for 2%).
 */
function isDiscrepant(a: string, b: string, threshold: number): boolean {
  const bigA = BigInt(a);
  const bigB = BigInt(b);
  if (bigA === 0n && bigB === 0n) return false;
  const diff = bigA > bigB ? bigA - bigB : bigB - bigA;
  const larger = bigA > bigB ? bigA : bigB;
  // diff / larger > threshold ?
  // Multiply to avoid floating point.
  return diff * 100n > BigInt(Math.round(threshold * 100)) * larger;
}

/**
 * Fetches the balance for a given address from two independent RPC endpoints.
 * The request string should be JSON, e.g. `{ "address": "0x...", "blockTag": "latest" }`.
 */
export async function fetchData(request: string): Promise<Data> {
  let parsed: { address: string; blockTag?: string };
  try {
    parsed = JSON.parse(request);
  } catch (e) {
    throw new Error("Request must be a JSON string with an \"address\" field");
  }
  const address = parsed.address?.toLowerCase();
  if (!address || !/^0x[0-9a-f]{40}$/.test(address)) {
    throw new Error("Invalid or missing Ethereum address in request");
  }
  const blockTag = parsed.blockTag ?? "latest";

  const primaryUrl = process.env.RPC_URL;
  const secondaryUrl = process.env.SECONDARY_RPC_URL;
  if (!primaryUrl) {
    throw new Error("RPC_URL not configured in environment");
  }
  if (!secondaryUrl) {
    throw new Error("SECONDARY_RPC_URL not configured in environment");
  }

  // Get balances from both sources
  const [balanceWeiPrimary, balanceWeiSecondary, blockNumber] = await Promise.all([
    rpcCall(primaryUrl, "eth_getBalance", [address, blockTag]),
    rpcCall(secondaryUrl, "eth_getBalance", [address, blockTag]),
    rpcCall(primaryUrl, "eth_blockNumber", []),
  ]);

  const discrepancy = isDiscrepant(balanceWeiPrimary, balanceWeiSecondary, 0.02);

  return {
    request,
    address,
    blockTag,
    balanceWeiPrimary,
    balanceWeiSecondary,
    discrepancy,
    blockNumber,
    fetchedAt: new Date().toISOString(),
  };
}
