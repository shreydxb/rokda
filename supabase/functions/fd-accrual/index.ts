// SHR-257: FDs accrue interest every calendar day, not just market days, so
// this runs daily (unlike price-refresh, which follows the markets). The
// accrual formula itself lives entirely in the `compute_account_derived_fields`
// trigger on `accounts` -- this function's only job is to touch every active
// FD row so that trigger re-evaluates against *today's* date. Nothing here
// computes interest itself, so there's exactly one place (the SQL trigger)
// that can ever disagree with itself about what an FD is worth.
import "jsr:@supabase/functions-js@2.117.2/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.117.2";
import { presentedSchedulerSecret, schedulerSecretMatches } from "../_shared/requestAuth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

Deno.serve(async (req) => {
  // Only the daily job (daily-fd-accrual) runs this, and it is recognised by
  // the scheduler secret it sends from the vault. verify_jwt is off, so
  // without this check anyone who can reach the URL could make it rewrite
  // every FD as the service role. Nothing in the app calls it.
  if (!(await schedulerSecretMatches(presentedSchedulerSecret(req), () => supabase.rpc("get_scheduler_secret")))) {
    return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: { "Content-Type": "application/json" } });
  }

  // Active FDs, and PPF accounts, whose value the same trigger works out from
  // the passbook, the deposits and the scheme's rules (migration ppf_accounts):
  // a month's interest counts once the month ends, so it moves without a write.
  const { data: fds, error } = await supabase.from("accounts").select("id, scheme").or("and(type.eq.fd,fd_status.eq.active),scheme.eq.ppf");
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { "Content-Type": "application/json" } });
  }

  let touched = 0;
  let failed = 0;
  for (const fd of fds ?? []) {
    // A no-op value write -- the row's own before-update trigger recomputes
    // balance/balance_aed/fd_status from principal/rate/dates against today.
    const { error: updateError } = await supabase.from("accounts").update(fd.scheme === "ppf" ? { scheme: "ppf" } : { fd_status: "active" }).eq("id", fd.id);
    if (updateError) failed += 1;
    else touched += 1;
  }

  // An FD left behind fails the run, with the counts (SHR-430); a night with
  // none to accrue succeeds.
  return new Response(JSON.stringify({ touched, failed }), { status: failed > 0 ? 500 : 200, headers: { "Content-Type": "application/json" } });
});
