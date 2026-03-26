/** Custom event name dispatched when a user wants to mute until the next song. */
export const MUTE_UNTIL_NEXT_EVENT = "mute-until-next-song";

export function requestMuteUntilNextSong(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(MUTE_UNTIL_NEXT_EVENT));
}
