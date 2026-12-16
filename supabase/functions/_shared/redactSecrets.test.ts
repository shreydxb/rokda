import { assertEquals } from "jsr:@std/assert@1";
import { redactSecrets } from "./redactSecrets.ts";

// Deno's network errors quote the request URL, and the providers' URLs carry
// the key: the feeds record errors, so the key must never reach one.
Deno.test("a recorded error never carries the API key", () => {
  assertEquals(
    redactSecrets("error sending request for url (https://www.alphavantage.co/query?function=DIVIDENDS&symbol=ABC&apikey=SECRET123)"),
    "error sending request for url (https://www.alphavantage.co/query?function=DIVIDENDS&symbol=ABC&apikey=***)",
  );
  assertEquals(redactSecrets("https://www.alphavantage.co/query?apikey=SECRET123&function=SPLITS"), "https://www.alphavantage.co/query?apikey=***&function=SPLITS");
  assertEquals(redactSecrets("timed out"), "timed out");
});
