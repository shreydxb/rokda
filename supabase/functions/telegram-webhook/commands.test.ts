// Commands and linking (the revamp, phase 8d; the UI review's T19 and T20):
// the reply when a Telegram account is linked, /help (and /start once
// linked), /inbox, /undo, and the command menu the setup registers. The fake
// backend is testing/harness.ts.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { linkTokenDigest } from "../_shared/applib/telegramLink.js";
import { backend, CARD, capturedIntake, dubaiToday, freshTest, handler, HOUSEHOLD, lastReply, MEMBER, PARTNER, reactionUpdate, replyUpdate, type Row, SECRET, tapUpdate, TELEGRAM_USER, textUpdate } from "./testing/harness.ts";
// After the harness, which sets the environment env.ts reads.
import { HELP_TEXT } from "./commands.ts";
import { LIST_NO_UNDO, RECORD_FAILED } from "./choices.ts";

type Button = { text: string; url?: string; callback_data?: string };

function buttonsOf(body: Row | undefined): Button[] {
  return (((body?.reply_markup as Row | undefined)?.inline_keyboard ?? []) as Button[][]).flat();
}

const GROCERIES = "c3000000-0000-4000-8000-0000000000f2";
const NOTHING = "No expense recorded in the last ten minutes to undo.";

// An expense read in full, shown with Record, as expenseButtons.test.ts
// captures one; the message's id, as the fake Telegram numbers them.
async function capture(update: number, merchant = "Corner Bakery", amount = 30): Promise<{ id: number; text: string; buttons: Button[] }> {
  backend.now = Date.now();
  if (!backend.tables.accounts.length) {
    backend.tables.accounts.push({ ...CARD, household_id: HOUSEHOLD, owner_member_id: MEMBER, is_shared: false });
    backend.tables.categories.push({ id: GROCERIES, household_id: HOUSEHOLD, name: "Groceries", kind: "expense", parent_id: null, archived: false, is_savings: false });
  }
  backend.parse = [{ merchant, amount, currency: "AED", occurred_at: dubaiToday(), date_stated: true, source: "bank_sms", category: "Groceries", card_last4: "0004", account_hint: null, confidence: 0.95, kind: "expense" }];
  await handler(textUpdate(update, `pasted sms ${update}`));
  const body = backend.telegramSent.at(-1)!.body;
  return { id: 1000 + backend.telegramSent.length, text: String(body.text), buttons: buttonsOf(body) };
}

async function record(update: number, prompt: { id: number; buttons: Button[] }): Promise<void> {
  await handler(tapUpdate(update, prompt.id, prompt.buttons.find((b) => b.text === "Record")!.callback_data!));
}

function edits(messageId: number): Row[] {
  return backend.telegramCalls.filter((c) => c.method === "editMessageText" && c.body.message_id === messageId).map((c) => c.body);
}

freshTest("linking says who the account is linked as, what to send, and where help is", async () => {
  const CODE = "0f8cb1e4a2d94f6b8c1e2a3b4c5d6e7f";
  Object.assign(backend.tables.household_members[0], {
    display_name: "Alex", telegram_user_id: null, telegram_link_code: await linkTokenDigest(CODE), telegram_link_code_expires_at: "2099-01-01T00:00:00Z",
  });
  await handler(textUpdate(9901, CODE));
  assertEquals(lastReply(), 'Linked as Alex. Send a receipt, "42 groceries", or a question. /help for more.');
});

freshTest("/help says what the bot does in a few lines, with the commands", async () => {
  await handler(textUpdate(9902, "/help"));
  assertEquals(lastReply(), HELP_TEXT);
  for (const command of ["/brief", "/inbox", "/undo"]) assert(HELP_TEXT.includes(command), command);
  assert(HELP_TEXT.split("\n").length <= 9, HELP_TEXT);
  assertEquals(backend.aiCalls, 0, "/help went to the AI");
  assertEquals(backend.tables.intake.length, 0, "/help was captured as an expense");
});

freshTest("/start from an account already linked is answered with help, not read as a message", async () => {
  await handler(textUpdate(9903, "/start"));
  assertEquals(lastReply(), HELP_TEXT);
  assertEquals(backend.aiCalls, 0);
});

freshTest("/inbox says how many wait, with Open Inbox; an empty one says it is clear", async () => {
  await handler(textUpdate(9904, "/inbox"));
  assertEquals(lastReply(), "The Inbox is clear.");
  const pending = (id: string) => ({ id, household_id: HOUSEHOLD, member_id: MEMBER, status: "pending", created_at: new Date().toISOString() });
  backend.tables.intake.push(pending("a9900000-0000-4000-8000-000000000001"), pending("a9900000-0000-4000-8000-000000000002"), { ...pending("a9900000-0000-4000-8000-000000000003"), status: "approved" });
  await handler(textUpdate(9905, "/inbox"));
  assertEquals(lastReply(), "2 in the Inbox");
  assertEquals(buttonsOf(backend.telegramSent.at(-1)!.body), [{ text: "Open Inbox", url: "https://app.example.test/inbox" }]);
});

freshTest("a command meant for this bot by name works too", async () => {
  await handler(textUpdate(9906, "/help@RokdaBot"));
  assertEquals(lastReply(), HELP_TEXT);
});

freshTest("the setup registers the command menu", async () => {
  const res = await handler(new Request("http://edge.test/telegram-webhook?setup=1", { method: "GET", headers: { "X-Telegram-Bot-Api-Secret-Token": SECRET } }));
  assertEquals(res.status, 200);
  await res.body?.cancel();
  const menu = backend.telegramCalls.find((c) => c.method === "setMyCommands")?.body.commands as Array<{ command: string; description: string }> | undefined;
  assertEquals(menu?.map((c) => c.command), ["help", "brief", "inbox", "undo"]);
  for (const c of menu ?? []) assert(c.description.length > 0 && c.description.length <= 40, c.description);
  // In private chats only: the bot answers nothing else.
  assertEquals(backend.telegramCalls.find((c) => c.method === "setMyCommands")?.body.scope, { type: "all_private_chats" });
});

freshTest("/undo takes back the latest Record, and the entry comes back with its buttons", async () => {
  const prompt = await capture(9910);
  await record(9911, prompt);
  const recordedAs = backend.tables.transactions[0].id;
  const aiCalls = backend.aiCalls;
  await handler(textUpdate(9912, "/undo"));
  assertEquals(backend.rpcCalls.filter((c) => c.fn === "undo_intake_approval").at(-1)?.args, { p_intake_id: capturedIntake()[0].id, p_member_id: MEMBER, p_transaction_id: recordedAs });
  assertEquals(capturedIntake()[0].status, "pending");
  assertEquals(backend.tables.transactions.length, 0);
  // The tick line above no longer says recorded, nor offers Undo.
  const above = edits(prompt.id).at(-1)!;
  assertEquals(above.text, "Undone · Corner Bakery · AED 30 · Groceries");
  assertEquals(buttonsOf(above).length, 0);
  // The entry again, as it was before Record, under the /undo, tied to it,
  // saying what happened.
  const sent = backend.telegramSent.at(-1)!.body;
  assertEquals(sent.text, `${prompt.text}\nUndone.`);
  assertEquals(buttonsOf(sent).map((b) => b.text), ["Record", "Category", "Account", "Discard"]);
  assertEquals(capturedIntake()[0].confirm_message_id, 1000 + backend.telegramSent.length);
  assertEquals(backend.aiCalls, aiCalls, "/undo went to the AI");
});

freshTest("/undo again takes back the Record before", async () => {
  await record(9921, await capture(9920, "Corner Bakery", 30));
  await record(9923, await capture(9922, "Fruit Stall", 12));
  await handler(textUpdate(9924, "/undo"));
  assertEquals(capturedIntake().map((r) => r.status), ["approved", "pending"]);
  await handler(textUpdate(9925, "/undo"));
  assertEquals(capturedIntake().map((r) => r.status), ["pending", "pending"]);
});

freshTest("/undo with no Record in the last ten minutes says so, and changes nothing", async () => {
  await handler(textUpdate(9930, "/undo"));
  assertEquals(lastReply(), NOTHING);
  // Recorded eleven minutes ago: too late, so not looked for.
  await record(9932, await capture(9931));
  backend.tables.bot_recordings[0].recorded_at = new Date(Date.now() - 11 * 60_000).toISOString();
  await handler(textUpdate(9933, "/undo"));
  assertEquals(lastReply(), NOTHING);
  assertEquals(capturedIntake()[0].status, "approved");
  assertEquals(backend.rpcCalls.filter((c) => c.fn === "undo_intake_approval").length, 0);
});

freshTest("/undo never takes back an approval made in the app", async () => {
  await capture(9940);
  // Approved in the Inbox: the bot recorded nothing, so there is nothing of its own to take back.
  Object.assign(capturedIntake()[0], { status: "approved", transaction_id: "a9900000-0000-4000-8000-0000000000aa" });
  await handler(textUpdate(9941, "/undo"));
  assertEquals(lastReply(), NOTHING);
  assertEquals(capturedIntake()[0].status, "approved");
});

freshTest("/undo after a change in the app leaves it recorded, says why, and the line above loses Undo", async () => {
  const prompt = await capture(9950);
  await record(9951, prompt);
  backend.undoOutcome = "changed";
  await handler(textUpdate(9952, "/undo"));
  assertEquals(lastReply(), "It was changed in the app, so it stays. Change it there.");
  assertEquals(capturedIntake()[0].status, "approved");
  const above = edits(prompt.id).at(-1)!;
  assertEquals(above.text, "✓ Corner Bakery · AED 30 · Groceries");
  assertEquals(buttonsOf(above).length, 0);
});

freshTest("an unknown command is answered with help, not read as an expense", async () => {
  await handler(textUpdate(9960, "/settings"));
  assertEquals(lastReply(), HELP_TEXT);
  assertEquals(backend.aiCalls, 0);
  assertEquals(backend.tables.intake.length, 0);
});

freshTest("/undo after a typed yes turns the tick reply, and a yes or 👍 on it records nothing", async () => {
  const prompt = await capture(9970);
  await handler(replyUpdate(9971, "yes", prompt.id));
  const tick = 1000 + backend.telegramSent.length;
  await handler(textUpdate(9972, "/undo"));
  assertEquals(capturedIntake()[0].status, "pending");
  assertEquals(edits(tick).at(-1)?.text, "Undone · Corner Bakery · AED 30 · Groceries");
  assertEquals(buttonsOf(edits(tick).at(-1)).length, 0);
  assertEquals(capturedIntake()[0].confirm_message_id, 1000 + backend.telegramSent.length);
  await handler(replyUpdate(9973, "yes", tick));
  await handler(reactionUpdate(9974, tick, "👍"));
  assertEquals(capturedIntake()[0].status, "pending");
});

freshTest("/undo sent as a reply takes back the Record that message shows", async () => {
  const first = await capture(9975, "Corner Bakery", 30);
  await record(9976, first);
  await record(9978, await capture(9977, "Fruit Stall", 12));
  await handler(replyUpdate(9979, "/undo", first.id));
  assertEquals(capturedIntake().map((r) => r.status), ["pending", "approved"]);
  // A message with no Record of the bot's under it is said so, and nothing goes back.
  await handler(replyUpdate(9980, "/undo", 4242));
  assertEquals(lastReply(), "That message has no expense to undo.");
  assertEquals(capturedIntake().map((r) => r.status), ["pending", "approved"]);
});

freshTest("/undo never takes back the other member's Record", async () => {
  backend.now = Date.now();
  backend.tables.intake.push({ id: "a9900000-0000-4000-8000-0000000000b1", household_id: HOUSEHOLD, member_id: PARTNER, status: "approved", transaction_id: "a9900000-0000-4000-8000-0000000000b2", created_at: new Date().toISOString() });
  backend.tables.bot_recordings.push({ household_id: HOUSEHOLD, intake_id: "a9900000-0000-4000-8000-0000000000b1", member_id: PARTNER, transaction_id: "a9900000-0000-4000-8000-0000000000b2", recorded_at: new Date().toISOString() });
  await handler(textUpdate(9981, "/undo"));
  assertEquals(lastReply(), NOTHING);
  assertEquals(backend.tables.intake[0].status, "approved");
  assertEquals(backend.rpcCalls.filter((c) => c.fn === "undo_intake_approval").length, 0);
});

freshTest("/undo too late says so and leaves it recorded", async () => {
  await record(9983, await capture(9982));
  backend.undoOutcome = "too_late";
  await handler(textUpdate(9984, "/undo"));
  assertEquals(lastReply(), "Undo lasts ten minutes. Change it in the app.");
  assertEquals(capturedIntake()[0].status, "approved");
});

// The Record and its note for /undo are one write (SHR-433): with the expense
// saved and its note lost, /undo took back the expense before it.
freshTest("a Record whose note can't be saved records nothing, and /undo never reaches past the latest expense", async () => {
  await record(9985, await capture(9984, "Corner Bakery", 30));
  const second = await capture(9986, "Fruit Stall", 12);
  backend.faults.failInserts = ["bot_recordings"];
  await record(9987, second);
  assertEquals(capturedIntake().map((r) => r.status), ["approved", "pending"]);
  assertEquals(backend.tables.transactions.length, 1);
  const told = backend.telegramCalls.filter((c) => c.method === "answerCallbackQuery").at(-1)!.body;
  assertEquals(told.text, RECORD_FAILED);
  assert(!buttonsOf(edits(second.id).at(-1)).some((b) => b.text === "Undo"), "a Record that saved nothing offered Undo");
  // Recorded again once the note can be saved: /undo takes back that one, and
  // the expense before it stays.
  backend.faults.failInserts = [];
  await record(9988, second);
  await handler(textUpdate(9989, "/undo"));
  assertEquals(capturedIntake().map((r) => r.status), ["approved", "pending"]);
  assertEquals(backend.tables.transactions.map((t) => t.merchant), ["Corner Bakery"]);
});

freshTest("an /undo Telegram delivers again takes back the same Record, never the one before", async () => {
  await record(9989, await capture(9988, "Corner Bakery", 30));
  await record(9991, await capture(9990, "Fruit Stall", 12));
  await handler(textUpdate(9992, "/undo"));
  assertEquals(capturedIntake().map((r) => r.status), ["approved", "pending"]);
  // The first delivery died after the undo: Telegram sends it again.
  backend.log.get(9992)!.status = "failed";
  await handler(textUpdate(9992, "/undo"));
  assertEquals(capturedIntake().map((r) => r.status), ["approved", "pending"]);
  assertEquals(backend.rpcCalls.filter((c) => c.fn === "undo_intake_approval").length, 1);
});

// A list's entries are expenses too, with no Undo: /undo stops at them rather
// than reaching past to the expense before (the revamp review).
freshTest("/undo after a list's Record all says a list has no undo, and never reaches past it", async () => {
  await record(9994, await capture(9993, "Corner Bakery", 30));
  const sms = (merchant: string, amount: number) => ({ merchant, amount, currency: "AED", occurred_at: dubaiToday(), date_stated: true, source: "bank_sms", category: "Groceries", card_last4: "0004", account_hint: null, confidence: 0.95, kind: "expense" });
  backend.parse = [sms("Fruit Stall", 12), sms("News Stand", 5)];
  await handler(textUpdate(9995, "pasted two"));
  const at = backend.telegramSent.findLastIndex((m) => buttonsOf(m.body).some((b) => b.text === "Record all"));
  assert(at >= 0, "no list was sent");
  const list = { id: 1001 + at, text: String(backend.telegramSent[at].body.text), buttons: buttonsOf(backend.telegramSent[at].body) };
  // A list's tap is checked against the list's text, which Telegram sends with it.
  await handler(tapUpdate(9996, list.id, list.buttons.find((b) => b.text === "Record all")!.callback_data!, TELEGRAM_USER, list.text));
  assertEquals(capturedIntake().map((r) => r.status), ["approved", "approved", "approved"]);
  await handler(textUpdate(9997, "/undo"));
  assertEquals(lastReply(), LIST_NO_UNDO);
  // Sent as a reply to the list, the same.
  await handler(replyUpdate(9998, "/undo", list.id));
  assertEquals(lastReply(), LIST_NO_UNDO);
  assertEquals(capturedIntake().map((r) => r.status), ["approved", "approved", "approved"]);
  assertEquals(backend.rpcCalls.filter((c) => c.fn === "undo_intake_approval").length, 0);
});

// SHR-436: an update does its whole job or goes back for Telegram to send
// again. A member lookup that fails is not "no such member": the bot used to
// send a linked member the linking instructions, and a receipt sent in that
// moment never reached the Inbox.
freshTest("a failed member lookup sends the update back, and the redelivery captures it once", async () => {
  backend.faults.failReads = ["household_members"];
  const failed = await handler(textUpdate(9901, "42 groceries"));
  assertEquals(failed.status, 500);
  assertEquals(capturedIntake().length, 0);
  assertEquals(backend.telegramSent.length, 0, "a linked member was told how to link");

  backend.faults.failReads = [];
  const again = await handler(textUpdate(9901, "42 groceries"));
  assertEquals(again.status, 200);
  assertEquals(capturedIntake().length, 1);
});

freshTest("a failed member lookup on a reaction sends the update back", async () => {
  backend.faults.failReads = ["household_members"];
  const res = await handler(reactionUpdate(9902, 1001, "👍"));
  assertEquals(res.status, 500);
});

freshTest("a failed member lookup on a tap says so, not that the entry isn't theirs", async () => {
  const prompt = await capture(9903);
  backend.faults.failReads = ["household_members"];
  await handler(tapUpdate(9904, prompt.id, prompt.buttons.find((b) => b.text === "Record")!.callback_data!));
  const toast = backend.telegramCalls.filter((c) => c.method === "answerCallbackQuery").at(-1)?.body.text;
  assertEquals(toast, "Couldn't check that just now. Nothing changed — try again in a minute.");
  assertEquals(backend.tables.intake[0].status, "pending");
});

// A command whose answer Telegram refuses for now (a 429) was marked done
// with no answer sent.
for (const command of ["/brief", "/inbox", "/help", "brief"]) {
  freshTest(`${command} refused by Telegram goes back for a retry, and the redelivery answers once`, async () => {
    backend.faults.refuseFirstSends = 1;
    const refused = await handler(textUpdate(9910, command));
    assertEquals(refused.status, 500);
    assertEquals(backend.telegramSent.length, 0);

    const again = await handler(textUpdate(9910, command));
    assertEquals(again.status, 200);
    assertEquals(backend.telegramSent.length, 1);
  });
}

// Refused for good (the member blocked the bot): trying again would not help.
freshTest("a command answer refused for good is not retried", async () => {
  backend.faults.blockedChats = [TELEGRAM_USER];
  const res = await handler(textUpdate(9911, "/brief"));
  assertEquals(res.status, 200);
});

// SHR-462: /undo's answers too. Refused for now, the update goes back, and
// the redelivery gives one answer and undoes nothing twice.
const undoCalls = () => backend.rpcCalls.filter((c) => c.fn === "undo_intake_approval").length;

// Every send refused while /undo runs: the entry and the plain words after it.
async function refusedUndo(update: number): Promise<number> {
  const before = backend.telegramSent.length;
  backend.faults.refuseFirstSends = 1000;
  const res = await handler(textUpdate(update, "/undo"));
  backend.faults.refuseFirstSends = 0;
  assertEquals(res.status, 500, "a refused answer was marked done");
  assertEquals(backend.telegramSent.length, before);
  return before;
}

freshTest("an /undo whose answer is refused after it went through sends the entry on the redelivery", async () => {
  const prompt = await capture(9912);
  await record(9913, prompt);
  const before = await refusedUndo(9914);
  assertEquals(capturedIntake()[0].status, "pending");

  const again = await handler(textUpdate(9914, "/undo"));
  assertEquals(again.status, 200);
  assertEquals(backend.telegramSent.length, before + 1);
  assertEquals(lastReply(), `${prompt.text}\nUndone.`);
  assertEquals(buttonsOf(backend.telegramSent.at(-1)!.body).map((b) => b.text), ["Record", "Category", "Account", "Discard"]);
  assertEquals(undoCalls(), 1);
});

freshTest("an /undo redelivered while the entry still can't be sent says it is undone", async () => {
  await record(9916, await capture(9915));
  const before = await refusedUndo(9917);
  // The entry's own message is refused again; the plain words get through.
  backend.faults.refuseFirstSends = before + 3;
  const again = await handler(textUpdate(9917, "/undo"));
  assertEquals(again.status, 200);
  assertEquals(backend.telegramSent.length, before + 1);
  assertEquals(lastReply(), "Undone. It's in the Inbox.");
  // No longer tied to the line above, so a "yes" to that records nothing.
  assertEquals(capturedIntake()[0].confirm_message_id, null);
});

freshTest("an /undo redelivered after the entry was recorded again leaves that record, and says so", async () => {
  const prompt = await capture(9918);
  await record(9919, prompt);
  // The line above can't be turned either, so the redelivery still owes that.
  backend.faults.failEdits = 1;
  const before = await refusedUndo(9920);
  // Recorded again from the bot before the redelivery: a new transaction, and a new note.
  const row = capturedIntake()[0];
  const second = "a9900000-0000-4000-8000-0000000000bb";
  backend.tables.transactions.push({ id: second, household_id: HOUSEHOLD, merchant: "Corner Bakery", amount: -30 });
  Object.assign(row, { status: "approved", transaction_id: second });
  backend.tables.bot_recordings.push({ household_id: HOUSEHOLD, intake_id: row.id, member_id: MEMBER, transaction_id: second, undoable: true, recorded_at: new Date().toISOString() });

  const again = await handler(textUpdate(9920, "/undo"));
  assertEquals(again.status, 200);
  assertEquals(capturedIntake()[0].status, "approved", "the second record was taken back too");
  assertEquals(undoCalls(), 1);
  // Not recorded again on that line, so it speaks of the undone record.
  assertEquals(edits(prompt.id).at(-1)!.text, "Undone · Corner Bakery · AED 30 · Groceries");
  assertEquals(backend.telegramSent.length, before + 1);
  assertEquals(lastReply(), "Undone. It has been recorded or discarded since.");
});

freshTest("an /undo redelivered after the entry was discarded in the app still answers", async () => {
  await record(9922, await capture(9921));
  const before = await refusedUndo(9923);
  capturedIntake()[0].status = "rejected";
  await handler(textUpdate(9923, "/undo"));
  assertEquals(backend.telegramSent.length, before + 1);
  assertEquals(lastReply(), "Undone. It has been recorded or discarded since.");
});

freshTest("an /undo whose line above couldn't be turned either turns it on the redelivery", async () => {
  const prompt = await capture(9932);
  await record(9933, prompt);
  // Telegram refuses the edit along with the sends, as it does past its limit.
  backend.faults.failEdits = 1;
  await refusedUndo(9934);
  assert(String(edits(prompt.id).at(-1)!.text).startsWith("✓"), "the edit was not refused");
  await handler(textUpdate(9934, "/undo"));
  const above = edits(prompt.id).at(-1)!;
  assertEquals(above.text, "Undone · Corner Bakery · AED 30 · Groceries");
  assertEquals(buttonsOf(above).length, 0);
});

freshTest("an /undo that went through but whose entry can't be read goes back, and the redelivery shows it", async () => {
  const prompt = await capture(9935);
  await record(9936, prompt);
  backend.faults.failReadsAfterUndo = ["intake"];
  assertEquals((await handler(textUpdate(9937, "/undo"))).status, 500);
  backend.faults.failReads = [];
  assertEquals((await handler(textUpdate(9937, "/undo"))).status, 200);
  assertEquals(lastReply(), `${prompt.text}\nUndone.`);
  assertEquals(undoCalls(), 1);
});

freshTest("an /undo redelivered after the entry was recorded again on the same line leaves that line's tick", async () => {
  const prompt = await capture(9945);
  await record(9946, prompt);
  // Undone, but the entry can't be read: it stays tied to its line, so a 👍
  // on it records it again before the redelivery.
  backend.faults.failReadsAfterUndo = ["intake"];
  assertEquals((await handler(textUpdate(9947, "/undo"))).status, 500);
  backend.faults.failReads = [];
  backend.faults.failReadsAfterUndo = undefined;
  await handler(reactionUpdate(9948, prompt.id, "👍"));
  assertEquals(capturedIntake()[0].status, "approved");
  const line = edits(prompt.id).at(-1)!;
  assert(String(line.text).startsWith("✓"), String(line.text));

  await handler(textUpdate(9947, "/undo"));
  assertEquals(edits(prompt.id).at(-1), line, "the recorded line was turned to Undone");
  assertEquals(capturedIntake()[0].status, "approved");
  assertEquals(lastReply(), "Undone. It has been recorded or discarded since.");
});

// A failed read is not "nothing to undo": the expense is recorded.
freshTest("/undo says it couldn't undo when the entry can't be read, bare or as a reply", async () => {
  const prompt = await capture(9938);
  await record(9939, prompt);
  backend.faults.failReads = ["intake"];
  await handler(textUpdate(9940, "/undo"));
  assertEquals(lastReply(), "Couldn't undo that just now. Try again in a minute.");
  await handler(replyUpdate(9941, "/undo", prompt.id));
  assertEquals(lastReply(), "Couldn't undo that just now. Try again in a minute.");
  assertEquals(backend.telegramSent.length, 3);
  assertEquals(capturedIntake()[0].status, "approved");
});

// The answers that undo nothing.
const UNDO_ANSWERS: Array<{ what: string; answer: string; setUp: () => void }> = [
  { what: "nothing to undo", answer: NOTHING, setUp: () => { backend.tables.bot_recordings = []; } },
  { what: "a list has no undo", answer: LIST_NO_UNDO, setUp: () => { backend.tables.bot_recordings[0].undoable = false; } },
  { what: "couldn't undo", answer: "Couldn't undo that just now. Try again in a minute.", setUp: () => { backend.failRpc = new Set(["undo_intake_approval"]); } },
  { what: "couldn't read the latest Record", answer: "Couldn't undo that just now. Try again in a minute.", setUp: () => { backend.faults.failReads = ["bot_recordings"]; } },
  { what: "too late", answer: "Undo lasts ten minutes. Change it in the app.", setUp: () => { backend.undoOutcome = "too_late"; } },
  { what: "changed in the app", answer: "It was changed in the app, so it stays. Change it there.", setUp: () => { backend.undoOutcome = "changed"; } },
];
for (const { what, answer, setUp } of UNDO_ANSWERS) {
  freshTest(`/undo's "${what}" refused by Telegram goes back for a retry, and the redelivery answers once`, async () => {
    await record(9925, await capture(9924));
    setUp();
    const before = await refusedUndo(9926);
    const again = await handler(textUpdate(9926, "/undo"));
    assertEquals(again.status, 200);
    assertEquals(backend.telegramSent.length, before + 1);
    assertEquals(lastReply(), answer);
    assertEquals(capturedIntake()[0].status, "approved");
  });
}

freshTest("/undo sent as a reply to a message with no expense, refused, goes back for a retry", async () => {
  backend.faults.refuseFirstSends = 1;
  assertEquals((await handler(replyUpdate(9927, "/undo", 4242))).status, 500);
  assertEquals((await handler(replyUpdate(9927, "/undo", 4242))).status, 200);
  assertEquals(backend.telegramSent.length, 1);
  assertEquals(lastReply(), "That message has no expense to undo.");
});

freshTest("/undo sent as a reply to a list, refused, goes back for a retry", async () => {
  const prompt = await capture(9942);
  await record(9943, prompt);
  backend.tables.bot_recordings[0].undoable = false;
  backend.faults.refuseFirstSends = 1000;
  assertEquals((await handler(replyUpdate(9944, "/undo", prompt.id))).status, 500);
  backend.faults.refuseFirstSends = 0;
  assertEquals((await handler(replyUpdate(9944, "/undo", prompt.id))).status, 200);
  assertEquals(backend.telegramSent.length, 2);
  assertEquals(lastReply(), LIST_NO_UNDO);
});

freshTest("an /undo answer refused for good is not retried", async () => {
  await record(9929, await capture(9928));
  backend.faults.blockedChats = [TELEGRAM_USER];
  assertEquals((await handler(textUpdate(9930, "/undo"))).status, 200);
  assertEquals(capturedIntake()[0].status, "pending");
});
