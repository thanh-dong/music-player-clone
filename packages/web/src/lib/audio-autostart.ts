export const AUTO_START_AUDIO_EVENT = "audio:auto-start";

export function requestAutoStartAudio(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTO_START_AUDIO_EVENT));
  }
}
