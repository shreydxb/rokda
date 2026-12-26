// The real handler, with only the database faked: who is let in, what reaches
// the Inbox, and what the phone is told. That a message is taken once, and
// that a key can do nothing else, is proven against Postgres in
// supabase/test.
import { assert, assertEquals } from "jsr:@std/assert@1";

Deno.env.set("SUPABASE_URL", "http://supabase.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

const KEY = "ab".repeat(32);
const HOUSEHOLD = "11111111-1111-4111-8111-111111111111";
const digestOf = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

type Fake = { fail?: string; result?: string; saved: Record<string, unknown>[]; touched: string[] };
let fake: Fake = { saved: [], touched: [] };
const keyDigest = await digestOf(KEY);

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  assertEquals(url.hostname, "supabase.test", "nothing but the database is ever called");
  const table = url.pathname.split("/rest/v1/")[1];
  fake.touched.push(table);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  if (fake.fail === table) return json({ code: "57014", message: "timeout" }, 500);
  switch (table) {
    case "capture_phones":
      return json(url.searchParams.get("key_digest") === `eq.${keyDigest}` ? [{ id: "phone-1", household_id: HOUSEHOLD }] : []);
    case "accounts":
      return json([{ id: "acc-1", name: "Bank card •0001", type: "credit_card" }, { id: "acc-2", name: "Other card •0002", type: "credit_card" }]);
    case "categories":
      return json(url.searchParams.has("id") ? { id: "cat-1", name: "Groceries", archived: false } : [{ id: "cat-1", name: "Groceries", kind: "expense", parent_id: null, archived: false, is_savings: false }]);
    case "category_rules":
      return json([{ pattern: "corner market", match_type: "contains", category_id: "cat-1", archived: false }]);
    case "rpc/merchant_category_counts":
      return json([]);
    case "rpc/record_captured_sms":
      fake.saved.push(await req.json());
      return json(fake.result ?? fake.saved.at(-1)!.p_result);
    default:
      throw new Error(`unexpected call to ${table}`);
  }
}) as typeof fetch;

let handler!: (req: Request) => Promise<Response>;
const serve = Deno.serve;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => ((handler = h), {} as Deno.HttpServer);
await import("./index.ts");
Deno.serve = serve;

const PURCHASE = "Purchase of AED 42.50 with Credit Card ending 0001 at CORNER MARKET, DUBAI. Avl Cr. Limit is AED 9,000.00";
async function send(body: unknown, { key = KEY, method = "POST", ...set }: { key?: string | null; method?: string } & Partial<Fake> = {}) {
  fake = { saved: [], touched: [], ...set };
  const res = await handler(new Request("http://x/sms-capture", { method, headers: key ? { "X-Rokda-Key": key } : {}, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined }));
  return { status: res.status, ...(await res.json()) as { result: string } };
}

Deno.test("a purchase is saved with its card, category and day", async () => {
  const receivedStamp = Date.now() - 3_600_000;
  assertEquals(await send({ from: "BANK", text: PURCHASE, receivedStamp: String(receivedStamp) }), { status: 200, result: "kept" });
  const [saved] = fake.saved;
  assertEquals(saved.p_phone_id, "phone-1");
  assertEquals(saved.p_received_at, new Date(receivedStamp).toISOString());
  assertEquals(saved.p_digest, await digestOf(PURCHASE));
  const entry = saved.p_entry as Record<string, unknown>;
  assertEquals([entry.amount, entry.currency, entry.merchant, entry.kind, entry.account_id, entry.category_id, entry.confidence], [42.5, "AED", "CORNER MARKET", "expense", "acc-1", "cat-1", 0.95]);
  assertEquals(entry.raw_text, PURCHASE);
});

Deno.test("a wrong, missing or malformed key gets nowhere, and its message isn't read", async () => {
  for (const key of ["cd".repeat(32), null, "short", `${KEY}'; drop table intake;--`]) {
    assertEquals(await send({ text: PURCHASE }, { key }), { status: 401, result: "unauthorized" });
    assertEquals(fake.saved, []);
  }
});

Deno.test("a one-time code is counted, and its words go nowhere", async () => {
  const text = "445566 is your OTP for AED 42.50 at CORNER MARKET on card ending 0001";
  assertEquals(await send({ text }), { status: 200, result: "code" });
  assertEquals(fake.saved[0].p_entry, null);
  assert(!JSON.stringify(fake.saved).includes("445566"));
  assertEquals(fake.touched, ["capture_phones", "rpc/record_captured_sms"]);
});

Deno.test("an unknown card or an unread category still reaches the Inbox, without them", async () => {
  await send({ text: PURCHASE.replace("0001", "0009") });
  assertEquals((fake.saved[0].p_entry as Record<string, unknown>).account_id, null);
  assertEquals(await send({ text: PURCHASE }, { fail: "categories" }), { status: 200, result: "kept" });
  assertEquals((fake.saved[0].p_entry as Record<string, unknown>).category_id, null);
});

Deno.test("a database that can't answer asks the phone to try again", async () => {
  assertEquals(await send({ text: PURCHASE }, { fail: "capture_phones" }), { status: 503, result: "try_again" });
  assertEquals(await send({ text: PURCHASE }, { fail: "rpc/record_captured_sms" }), { status: 503, result: "try_again" });
});

Deno.test("what the database decided is what the phone is told", async () => {
  assertEquals(await send({ text: PURCHASE }, { result: "repeat" }), { status: 200, result: "repeat" });
  assertEquals(await send({ text: PURCHASE }, { result: "too_many" }), { status: 429, result: "too_many" });
  assertEquals(await send({ text: PURCHASE }, { result: "no_phone" }), { status: 401, result: "unauthorized" });
});

Deno.test("a body that isn't a message is refused", async () => {
  assertEquals((await send("not json")).status, 400);
  assertEquals((await send({ text: "" })).status, 400);
  assertEquals((await send({ text: "x".repeat(9_000) })).status, 413);
  assertEquals((await send(null, { method: "GET" })).status, 405);
  assertEquals(await send({ text: `${PURCHASE} ${"x".repeat(3_000)}` }), { status: 200, result: "other" });
});

Deno.test("a stamp from another time is not believed", async () => {
  for (const receivedStamp of [undefined, "soon", 0, Date.now() + 86_400_000, Date.now() - 30 * 86_400_000]) {
    await send({ text: PURCHASE, receivedStamp });
    assert(Math.abs(Date.parse(String(fake.saved[0].p_received_at)) - Date.now()) < 5_000);
  }
});
