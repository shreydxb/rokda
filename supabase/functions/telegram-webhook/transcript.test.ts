// What was said in Telegram, kept for 90 days (docs/decisions.md, "The bot
// keeps 90 days of what was said"; transcript.ts).
import { assert, assertEquals } from "jsr:@std/assert@1";
import { backend, BANK, dailyCheck, documentUpdate, dubaiDaysAgo, freshTest, handler, HOUSEHOLD, photoUpdate, reactionUpdate, tapUpdate, textUpdate, transcript } from "./testing/harness.ts";
import { messageEvent, pruneTranscript, reactionEmoji, tapLabel } from "./transcript.ts";

freshTest("a message and the reply to it are recorded in order", async () => {
  await handler(textUpdate(8101, "/help"));
  const said = transcript();
  assertEquals(said[0], ["in", "message", "/help"]);
  assertEquals(said[1][0], "out");
  assertEquals(said[1][1], "reply");
  assert(String(said[1][2]).length > 0);
  assertEquals(backend.tables.telegram_events[0].household_id, HOUSEHOLD);
});

freshTest("a photo is recorded with its caption", async () => {
  await handler(photoUpdate(8102, "lunch 40"));
  assertEquals(transcript()[0], ["in", "photo", "lunch 40"]);
});

freshTest("a reaction is recorded as its emoji", async () => {
  await handler(reactionUpdate(8103, 77, "👍"));
  assertEquals(transcript()[0], ["in", "reaction", "👍"]);
});

// A link code is a credential: the bot answers it before recording anything.
freshTest("a link code sent from a linked account is never recorded", async () => {
  const code = "0123456789abcdef0123456789abcdef";
  await handler(textUpdate(8104, `my code is ${code}`));
  assertEquals(transcript().filter(([direction]) => direction === "in"), []);
  assert(!JSON.stringify(backend.tables.telegram_events).includes(code));
});

// A file's name is recorded too, so a code in it is answered like one in the
// text (SHR-415).
freshTest("a link code in a file's name is never recorded", async () => {
  const code = "0123456789abcdef0123456789abcdef";
  await handler(documentUpdate(8106, `${code}.csv`));
  await handler(documentUpdate(8110, `code_${code}_v2.csv`));
  assertEquals(transcript().filter(([direction]) => direction === "in"), []);
  assert(!JSON.stringify(backend.tables.telegram_events).includes(code));
});

// The same tap or reaction, moved to a group the member is in.
async function inGroup(req: Request): Promise<Request> {
  const body = await req.json();
  const chat = body.callback_query?.message?.chat ?? body.message_reaction?.chat;
  Object.assign(chat, { id: -1001, type: "group" });
  return new Request(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(body) });
}

// What happens in a group is not the household's to keep (SHR-415).
freshTest("a linked member's tap or reaction in a group is not recorded", async () => {
  await handler(await inGroup(tapUpdate(8107, 77, "x", undefined, "")));
  await handler(await inGroup(reactionUpdate(8108, 77, "👍")));
  assertEquals(transcript().filter(([direction]) => direction === "in"), []);
});

freshTest("a tap in the member's own chat is recorded", async () => {
  await handler(tapUpdate(8109, 77, "x"));
  assertEquals(transcript().filter(([direction]) => direction === "in").map(([, kind]) => kind), ["button"]);
});

freshTest("nothing is recorded for a Telegram account no member has linked", async () => {
  backend.tables.household_members[0].telegram_user_id = null;
  await handler(textUpdate(8105, "hello"));
  assertEquals(transcript(), []);
});

freshTest("what the morning run sends is recorded as a morning message", async () => {
  // The run prunes by the real clock, so the message it sends is stamped by it.
  backend.now = Date.now();
  backend.tables.recurring_nudges = [];
  backend.tables.recurring.push({
    id: "a9000000-0000-4000-8000-0000000000f1", household_id: HOUSEHOLD, name: "Rent", owner_member_id: null, is_shared: true, amount: -500,
    next_due_date: dubaiDaysAgo(4), ends_on: null, cadence: "monthly", interval_count: 1, account_id: BANK, category_id: null, active: true, autopay: false,
  });
  const res = await handler(dailyCheck());
  await res.body?.cancel();
  const sent = transcript();
  assert(sent.length > 0, "the morning message was not recorded");
  assert(sent.every(([direction, kind]) => direction === "out" && kind === "morning"), JSON.stringify(sent));
  assert(sent.some(([, , body]) => String(body).includes("Rent")));
});

freshTest("the morning run deletes what is older than 90 days", async () => {
  const day = 24 * 60 * 60 * 1000;
  backend.tables.telegram_events = [
    { id: 1, household_id: HOUSEHOLD, direction: "in", kind: "message", body: "old", created_at: new Date(Date.now() - 91 * day).toISOString() },
    { id: 2, household_id: HOUSEHOLD, direction: "in", kind: "message", body: "recent", created_at: new Date(Date.now() - 89 * day).toISOString() },
  ];
  await pruneTranscript();
  assertEquals(backend.tables.telegram_events.map((e) => e.body), ["recent"]);
});

Deno.test("a message in is read as its text, a photo's caption or a file's name", () => {
  assertEquals(messageEvent({ text: "42 groceries" }), { kind: "message", body: "42 groceries" });
  assertEquals(messageEvent({ photo: [{}], caption: "lunch" }), { kind: "photo", body: "lunch" });
  assertEquals(messageEvent({ photo: [{}] }), { kind: "photo", body: "" });
  assertEquals(messageEvent({ document: { file_name: "holdings.csv" }, caption: "holdings" }), { kind: "file", body: "holdings.csv\nholdings" });
  assertEquals(messageEvent({ sticker: {} }), null);
});

Deno.test("a tap is read as the label of its button, and a reaction as its emoji", () => {
  const tap = { data: "rec:1", message: { reply_markup: { inline_keyboard: [[{ text: "Record", callback_data: "rec:1" }, { text: "Skip", callback_data: "skip:1" }]] } } };
  assertEquals(tapLabel(tap), "Record");
  assertEquals(tapLabel({ data: "gone" }), "");
  assertEquals(reactionEmoji({ new_reaction: [{ type: "emoji", emoji: "👍" }] }), "👍");
  assertEquals(reactionEmoji({ new_reaction: [] }), "");
});
