// A request to an outside price or dividend source, given up after `ms`
// (SHR-430). Without a limit, one source that stops answering holds up the
// whole run until Supabase cuts the function off, and nothing after it runs.
//
// The body is read within the same limit, since a source can send its headers
// and then stall; the answer comes back already read, so reading it again
// cannot wait.

export const PROVIDER_TIMEOUT_MS = 10_000;

// Statuses whose response may not carry a body.
const NO_BODY = new Set([101, 103, 204, 205, 304]);

export async function providerFetch(url: string, init: RequestInit = {}, ms = PROVIDER_TIMEOUT_MS): Promise<Response> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
    const text = await res.text();
    return new Response(NO_BODY.has(res.status) ? null : text, { status: res.status, statusText: res.statusText, headers: res.headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") throw new Error(`No answer within ${ms / 1000} s`);
    throw err;
  }
}
