// An error message with any API key in it blanked. Deno's network errors
// quote the request URL, and the price and dividend providers' URLs carry the
// key; the feeds record errors in the database, so the key must never reach
// one.
export function redactSecrets(message: string): string {
  return message.replace(/apikey=[^&\s)]*/gi, "apikey=***");
}
