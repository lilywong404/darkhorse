/*
 * PRACTICE LAP · a real, current snapshot → your racer's decision, without Elyra.
 * Run it with: npm run practice
 */
import { snapshot } from "./data.js";
import { decide } from "./racer.js";

const snap = await snapshot(process.argv[2] ?? "BTC");
console.log(await decide(snap));
