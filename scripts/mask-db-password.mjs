// Masks the database password in the release job's log (SHR-445).
//
// GitHub hides a secret only where its whole saved value appears, so the
// password inside SUPABASE_DB_URL, printed on its own, would show. This
// prints GitHub's ::add-mask:: for it before any step can print it: a second
// guard behind the scripts' own refusal and redaction. It reads the string
// as it is, not as a URL parser would, so a password the scripts would
// refuse is still masked whole: everything between the user and the last @.
//
//   SUPABASE_DB_URL=... node scripts/mask-db-password.mjs   (CI only)
import { pathToFileURL } from 'node:url';

export function maskCommands(dbUrl) {
  const raw = String(dbUrl ?? '');
  const span = /^[a-z]+:\/\/[^:@/]*:(.*)@/is.exec(raw)?.[1];
  const values = new Set();
  if (span) {
    values.add(span);
    try {
      values.add(decodeURIComponent(span));
    } catch {
      // Not valid percent-encoding: masked as written only.
    }
  }
  // A mask command ends at a line break, so each line is masked on its own.
  // The runner unescapes %25, %0D and %0A in the value, so % is escaped.
  const lines = [...values].flatMap((value) => value.split(/\r?\n/)).filter(Boolean);
  return [...new Set(lines)].map((line) => `::add-mask::${line.replaceAll('%', '%25')}`);
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  for (const command of maskCommands(process.env.SUPABASE_DB_URL)) console.log(command);
}
