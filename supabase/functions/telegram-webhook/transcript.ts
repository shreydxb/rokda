// What was said in Telegram, kept for 90 days (docs/decisions.md, "The bot
// keeps 90 days of what was said"): every message in from a linked member and
// every message out to one, for Settings → Telegram. Recording is best
// effort: a row that could not be written never stops a reply or a reminder.
// A link code is never recorded: index.ts answers one before it records the
// message it came in.
import { AsyncLocalStorage } from "node:async_hooks";
import { supabase } from "./env.ts";

export type InKind = "message" | "photo" | "file" | "button" | "reaction";
export type OutKind = "reply" | "morning" | "edit";

// How long the record is kept. The morning run deletes older rows.
export const TRANSCRIPT_DAYS = 90;

// Which run a message out belongs to. The morning run's sends are marked as
// such; everything else answers an update. Carried with the run rather than
// in a variable, as a reply and the morning run can be under way at once.
const run = new AsyncLocalStorage<"morning">();

export function asMorning<T>(fn: () => Promise<T>): Promise<T> {
  return run.run("morning", fn);
}

export async function recordEvent(telegramUserId: unknown, direction: "in" | "out", kind: InKind | OutKind, body: string, updateId?: unknown): Promise<void> {
  if (typeof telegramUserId !== "number") return;
  try {
    await supabase.rpc("record_telegram_event", {
      p_telegram_user_id: telegramUserId,
      p_direction: direction,
      p_kind: kind,
      p_body: body,
      p_update_id: typeof updateId === "number" ? updateId : null,
    });
  } catch {
    // Best effort, as above.
  }
}

// A message the bot sent or changed, once Telegram has taken it. In a private
// chat the chat is the member's own Telegram account.
export async function recordSent(method: string, payload: Record<string, unknown>, result: unknown): Promise<void> {
  if (method !== "sendMessage" && method !== "editMessageText") return;
  if (!(result as { ok?: boolean } | null)?.ok || typeof payload.text !== "string") return;
  const kind: OutKind = method === "editMessageText" ? "edit" : run.getStore() === "morning" ? "morning" : "reply";
  await recordEvent(payload.chat_id, "out", kind, payload.text);
}

// What a message in says, for the record: its text, a photo's caption, or a
// file's name with its caption. Null for what the bot does not read (a
// sticker, a voice note).
export function messageEvent(message: Record<string, unknown>): { kind: InKind; body: string } | null {
  const caption = typeof message.caption === "string" ? message.caption : "";
  if (typeof message.text === "string") return { kind: "message", body: message.text };
  if (Array.isArray(message.photo)) return { kind: "photo", body: caption };
  const doc = message.document as { file_name?: unknown } | undefined;
  if (doc) {
    const name = typeof doc.file_name === "string" ? doc.file_name : "";
    return { kind: "file", body: [name, caption].filter(Boolean).join("\n") };
  }
  return null;
}

// The label of the button a tap was on, found by its data among the message's
// buttons; empty when the message no longer shows it.
export function tapLabel(tap: Record<string, unknown>): string {
  const keyboard = ((tap.message as Record<string, unknown> | undefined)?.reply_markup as { inline_keyboard?: unknown } | undefined)?.inline_keyboard;
  if (!Array.isArray(keyboard)) return "";
  for (const row of keyboard) {
    if (!Array.isArray(row)) continue;
    for (const button of row) {
      if (button && typeof button === "object" && (button as Record<string, unknown>).callback_data === tap.data) {
        const text = (button as Record<string, unknown>).text;
        return typeof text === "string" ? text : "";
      }
    }
  }
  return "";
}

// The emoji a reaction added; empty when it took one away.
export function reactionEmoji(reaction: Record<string, unknown>): string {
  const added = reaction.new_reaction;
  if (!Array.isArray(added)) return "";
  return added.map((r) => (r && typeof r === "object" && typeof (r as Record<string, unknown>).emoji === "string" ? (r as Record<string, unknown>).emoji : "")).join("");
}

// Deletes what is older than TRANSCRIPT_DAYS. Best effort: the next morning
// tries again.
export async function pruneTranscript(now = Date.now()): Promise<void> {
  try {
    await supabase.from("telegram_events").delete().lt("created_at", new Date(now - TRANSCRIPT_DAYS * 24 * 60 * 60 * 1000).toISOString());
  } catch {
    // Best effort, as above.
  }
}
