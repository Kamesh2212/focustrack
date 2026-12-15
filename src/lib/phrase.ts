/** The same words as `profiles::STOP_PHRASE` in Rust. */
export const STOP_PHRASE = "I want to stop";

export const typedPhrase = (text: string) => text.trim().toLowerCase() === STOP_PHRASE.toLowerCase();

export type Attempt = { state: "done" } | { state: "ask" | "failed"; message: string };

/** Runs a change. A refusal for want of the stop phrase comes back as `ask`. */
export async function attempt(action: (phrase?: string) => Promise<unknown>, phrase?: string): Promise<Attempt> {
  try {
    await action(phrase);
    return { state: "done" };
  } catch (e) {
    const message = String(e).replace(/^Error: /, "");
    return { state: phrase === undefined && message.includes(STOP_PHRASE) ? "ask" : "failed", message };
  }
}
