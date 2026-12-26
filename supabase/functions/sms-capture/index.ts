// Takes a bank SMS a household phone forwards and puts it in the Inbox
// (docs/decisions.md, "Bank messages arrive by themselves").
//
// The phone sends its key in X-Rokda-Key. verify_jwt is off, because a phone's
// automation has no login, so the key is checked here before anything is
// read. It is looked up by its digest, and it can do one thing only: add an
// Inbox entry. Nothing in an answer says anything about the household.
import "jsr:@supabase/functions-js@2.117.2/edge-runtime.d.ts";
import { categoryForEntry, loadCategoryKnowledge, loadFileableCategories, matchAccountByCardLast4 } from "../telegram-webhook/intake.ts";
import { supabase } from "../telegram-webhook/env.ts";
import { readBankSms } from "./bankSms.js";

const MAX_BODY = 8_000;
const MAX_TEXT = 2_000;
const DAY_MS = 86_400_000;

const answer = (result: string, status = 200) => new Response(JSON.stringify({ result }), { status, headers: { "Content-Type": "application/json" } });

async function digest(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// When the phone received it, from the forwarder's own stamp in milliseconds.
// A stamp that is missing (iPhone's Shortcuts sends none) or not from the last
// week is the moment it reached here.
function receivedAt(stamp: unknown, now: number): number {
  const at = Number(stamp);
  return Number.isFinite(at) && at <= now + 5 * 60_000 && at > now - 7 * DAY_MS ? at : now;
}

async function handle(req: Request): Promise<Response> {
  if (req.method !== "POST") return answer("method_not_allowed", 405);
  const key = (req.headers.get("X-Rokda-Key") ?? "").trim();
  if (!/^[0-9a-f]{64}$/.test(key)) return answer("unauthorized", 401);
  const { data: phone, error: phoneError } = await supabase.from("capture_phones").select("id, household_id").eq("key_digest", await digest(key)).maybeSingle();
  // Not answered as a wrong key: the forwarder tries again on a 503.
  if (phoneError) return answer("try_again", 503);
  if (!phone) return answer("unauthorized", 401);

  const body = await req.text();
  if (body.length > MAX_BODY) return answer("too_long", 413);
  let sent: { text?: unknown; receivedStamp?: unknown };
  try {
    sent = JSON.parse(body);
  } catch {
    return answer("bad_request", 400);
  }
  const text = typeof sent?.text === "string" ? sent.text.trim() : "";
  if (!text) return answer("bad_request", 400);
  const now = Date.now();
  const at = receivedAt(sent.receivedStamp, now);

  // Too long for a bank's alert, so not read as one.
  const read = readBankSms(text.length <= MAX_TEXT ? text : "", at);
  let entry: Record<string, unknown> | null = null;
  if (read.keep) {
    const householdId = phone.household_id as string;
    // A lookup that fails leaves its field for the Inbox to ask about, never
    // the message lost: it has already been read.
    const [account, category] = await Promise.all([
      matchAccountByCardLast4(householdId, read.last4),
      Promise.all([loadCategoryKnowledge(householdId), loadFileableCategories(householdId, read.kind === "income" ? "income" : "expense")])
        .then(([knowledge, fileable]) => categoryForEntry(knowledge, read.merchant, null, fileable))
        .catch(() => null),
    ]);
    entry = {
      raw_text: text,
      kind: read.kind,
      amount: read.amount,
      currency: read.currency,
      merchant: read.merchant,
      date: read.date,
      confidence: read.confidence,
      account_id: account?.id ?? null,
      category_id: category?.id ?? null,
    };
  }

  const { data: result, error } = await supabase.rpc("record_captured_sms", {
    p_phone_id: phone.id,
    // Two phones can space the same message differently.
    p_digest: await digest(text.replace(/\s+/g, " ")),
    p_received_at: new Date(at).toISOString(),
    p_result: read.keep ? "kept" : read.reason,
    p_entry: entry,
  });
  // Never the text or the database's words in the log.
  if (error) {
    console.error("sms-capture: not recorded", error.code ?? "unknown");
    return answer("try_again", 503);
  }
  if (result === "no_phone") return answer("unauthorized", 401);
  if (result === "too_many") return answer("too_many", 429);
  return answer(String(result));
}

Deno.serve(handle);
