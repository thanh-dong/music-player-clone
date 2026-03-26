import type { ListenerInfo } from "@music-player/shared";
import { useSyncExternalStore } from "react";
import { getListeners, subscribeListeners } from "../lib/listener-store.js";

const EMPTY_LIST: ListenerInfo[] = [];

function getServerSnapshot(): ListenerInfo[] {
  return EMPTY_LIST;
}

/** Returns the current listener list, never misses the initial broadcast. */
export function useListenerList(): ListenerInfo[] {
  return useSyncExternalStore(subscribeListeners, getListeners, getServerSnapshot);
}
