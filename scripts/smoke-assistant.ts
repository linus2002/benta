/**
 * Smoke test for the shopping assistant: budget parsing, the deterministic fallback,
 * and (when ANTHROPIC_API_KEY is set) one real Claude call.
 *   npx tsx --conditions=react-server scripts/smoke-assistant.ts
 */
import "dotenv/config";
import assert from "node:assert/strict";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { parseBudget, keywords, askAssistant } = await import("@/server/ai/assistant");

  assert.deepEqual(parseBudget("earbuds under ₱1,500"), { max: 150000, min: undefined });
  assert.deepEqual(parseBudget("shoes 2k-3.5k"), { min: 200000, max: 350000 });
  assert.deepEqual(keywords("I need wireless earbuds under 1500 please"), ["wireless", "earbuds"]);
  console.log("✓ parsing");

  const key = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "";
  const fb = await askAssistant(null, { message: "coffee under 400" });
  assert.equal(fb.provider, "fallback");
  assert.ok(fb.products.every((p) => p.price <= 40000), "budget respected");
  console.log(`✓ fallback: ${fb.products.length} products — ${fb.reply}`);
  const faq = await askAssistant(null, { message: "how do returns work?" });
  assert.equal(faq.products.length, 0);
  console.log("✓ fallback FAQ");

  if (key) {
    process.env.ANTHROPIC_API_KEY = key;
    const t = Date.now();
    const ai = await askAssistant(null, { message: "Looking for wireless earbuds, budget around 2000" });
    console.log(`✓ ${ai.provider} (${Date.now() - t} ms): ${ai.reply}\n  picks: ${ai.products.map((p) => p.name).join(" | ") || "(none)"}`);
  } else console.log("- skipped Claude call (no ANTHROPIC_API_KEY)");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
