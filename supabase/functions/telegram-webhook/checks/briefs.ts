// Part of the Telegram webhook (index.ts), split out by responsibility in
// the round 2 cleanup (SHR-383). A brief says it gives cash cover, so the
// morning's cash cover nudge is not said twice (the revamp, phase 8c).
import { householdToday } from "../../_shared/applib/day.js";
import { supabase } from "../env.ts";
import { buildBriefMessage, buildMonthlyReviewMessage } from "../tools.ts";
import { type Digest, DIGEST_ORDER } from "./digest.ts";
import { householdsWithLinkedTelegram, prefEnabled, sendablePeriod, telegramPrefsMap, telegramRecipients } from "./recipients.ts";

// One brief for every household that wants it, at the head of that morning's
// digest (digest.ts): the reminder lines follow it. brief_sends dedupes per
// (household, kind, period), and is written once the digest has gone out, so
// a later run in the same period is a no-op and one refused is tried again.
async function runBrief(
  digest: Digest,
  brief: { kind: "weekly" | "monthly"; periodKey: string; order: number; message: (householdId: string) => Promise<string> },
): Promise<{ sent: number }> {
  let sent = 0;
  const prefs = await telegramPrefsMap();
  for (const householdId of await householdsWithLinkedTelegram()) {
    if (!prefEnabled(prefs, householdId, "brief_enabled")) continue;
    try {
      const { data: alreadySent } = await supabase
        .from("brief_sends")
        .select("household_id")
        .eq("household_id", householdId)
        .eq("kind", brief.kind)
        .eq("period_key", brief.periodKey)
        .maybeSingle();
      if (alreadySent) continue;

      const recipients = await telegramRecipients(householdId);
      if (!recipients.length) continue;

      digest.head(recipients, await brief.message(householdId), brief.order, () =>
        supabase.from("brief_sends").insert({ household_id: householdId, kind: brief.kind, period_key: brief.periodKey }), { givesCashCover: true });
      sent++;
    } catch {
      // One household's brief failing must never block the rest.
    }
  }
  return { sent };
}


// Runs daily alongside the other checks (see the ?run_recurring_check=1
// handler in index.ts) but only sends from Monday, catching up until Wednesday
// (sendablePeriod) -- the brief itself is weekly, the check for whether to
// send it doesn't need its own schedule.
export async function runWeeklyBriefCheck(digest: Digest): Promise<{ sent: number }> {
  const periodKey = sendablePeriod(householdToday(), "weekly");
  if (!periodKey) return { sent: 0 };
  return await runBrief(digest, {
    kind: "weekly", periodKey, order: DIGEST_ORDER.weeklyBrief,
    message: async (householdId) => `This week:\n${await buildBriefMessage(householdId)}`,
  });
}


// The same from the 1st of the month (catching up until the 3rd), for the
// month that just ended (see buildMonthlyReviewMessage) -- by the time this
// runs, "this month" already names the new one. The balance check-in follows
// the digest as a question of its own.
export async function runMonthlyBriefCheck(digest: Digest): Promise<{ sent: number }> {
  const periodKey = sendablePeriod(householdToday(), "monthly");
  if (!periodKey) return { sent: 0 };
  const [year, month] = periodKey.split("-").map(Number);
  return await runBrief(digest, {
    kind: "monthly", periodKey, order: DIGEST_ORDER.monthlyReview,
    message: (householdId) => buildMonthlyReviewMessage(householdId, year, month),
  });
}
