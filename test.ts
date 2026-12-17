// TEST · runs your method on a few realistic requests, without Elyra.
// Run it with: npm test
// The requests are JSON strings that contain an "address" field.
// Optionally you can add a "blockTag" (e.g. "latest" or a hex block number).
import { run } from "./method.js";

// Example 1: a typical user wallet on Sepolia
const request1 = JSON.stringify({
  address: "0x1234567890abcdef1234567890abcdef12345678",
  blockTag: "latest",
});

// Example 2: a known smart‑money address (replace with a real one when testing)
const request2 = JSON.stringify({
  address: "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
});

// Example 3: an address with a specific historic block (hex string)
const request3 = JSON.stringify({
  address: "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
  blockTag: "0xA1B2C3",
});

// Edge case 1: unknown asset (address that likely has no token balances)
const request4 = JSON.stringify({
  address: "0x0000000000000000000000000000000000000000",
  blockTag: "latest",
});

// Edge case 2: missing data (no address field at all)
const request5 = JSON.stringify({
  blockTag: "latest",
});

// Edge case 3: source that does not answer (simulate by using an invalid RPC URL via env)
// The method should handle fetch errors and return a clear error message.
const request6 = JSON.stringify({
  address: "0x1111111111111111111111111111111111111111",
  blockTag: "latest",
});

async function safeRun(req: string) {
  try {
    const result = await run(req);
    console.log(result);
  } catch (e) {
    // Ensure the agent returns a readable error instead of throwing.
    console.error({ error: (e as Error).message || String(e) });
  }
}

async function runTests() {
  console.log("--- Test 1 ---");
  await safeRun(request1);
  console.log("\n--- Test 2 ---");
  await safeRun(request2);
  console.log("\n--- Test 3 ---");
  await safeRun(request3);
  console.log("\n--- Edge Case: Unknown Asset ---");
  await safeRun(request4);
  console.log("\n--- Edge Case: Missing Data ---");
  await safeRun(request5);
  console.log("\n--- Edge Case: Source Failure ---");
  await safeRun(request6);
}

await runTests();
