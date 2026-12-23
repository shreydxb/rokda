// Waits until a history.back() has been answered. jsdom answers it in two
// timers, one setting the next, and a save asks for it a moment after the
// click. A fixed 30 ms could run out between the two on a busy machine
// (SHR-470). Timers of one length run in the order they were set, so turns
// counted here can't overtake them, however slow the machine.
export async function historySettled() {
  for (let turn = 0; turn < 4; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}
