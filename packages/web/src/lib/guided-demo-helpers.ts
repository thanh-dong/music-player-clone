export const DEMO_YOUTUBE_URL = "https://www.youtube.com/watch?v=60ItHLz5WEA";

/** PSY - GANGNAM STYLE — a demo queue song used by the blacklist flow */
export const DEMO_BLOCK_YOUTUBE_ID = "9bZkp7q19f0";
export const DEMO_BLOCK_YOUTUBE_URL = `https://www.youtube.com/watch?v=${DEMO_BLOCK_YOUTUBE_ID}`;

export const DEMO_FLAG_REASONS = [
  "Inappropriate lyrics — not suitable for the office",
  "This song is way too long (over 10 minutes)",
  "Audio quality is very poor, lots of static",
  "Wrong video — this is a podcast, not a song",
  "Duplicate — already in the queue under a different upload",
];

/** Poll for an element matching `selector` to appear in the DOM (up to `timeoutMs`). */
export function waitForSelector(selector: string, timeoutMs = 3000): Promise<Element | null> {
  return new Promise((resolve) => {
    const existing = document.querySelector(selector);
    if (existing) {
      resolve(existing);
      return;
    }
    let elapsed = 0;
    const interval = setInterval(() => {
      elapsed += 100;
      const el = document.querySelector(selector);
      if (el || elapsed >= timeoutMs) {
        clearInterval(interval);
        resolve(el);
      }
    }, 100);
  });
}

export function setInputValue(selector: string, value: string): void {
  const input = document.querySelector(selector) as HTMLInputElement | null;
  if (!input) return;
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

export function setTextareaValue(selector: string, value: string): void {
  const textarea = document.querySelector(selector) as HTMLTextAreaElement | null;
  if (!textarea) return;
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  nativeSetter?.call(textarea, value);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  textarea.dispatchEvent(new Event("change", { bubbles: true }));
}
