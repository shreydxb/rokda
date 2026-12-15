// Which member's Telegram link drawer was just asked for from within the
// app, held in memory only. The drawer makes a code at once only then: a
// drawer opened by a reload, its `?link=` kept in the address, made a fresh
// code and stopped the one already sent to the phone (SHR-387). A reload
// starts with nothing here.
let asked = null;

export function askToLink(memberId) {
  asked = memberId;
}

// The member asked for, once: reading it clears it.
export function takeLinkAsked() {
  const id = asked;
  asked = null;
  return id;
}
