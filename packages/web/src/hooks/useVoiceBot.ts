import type { VoiceAnnouncement, VoiceBotStatus } from "@music-player/shared";
import {
  SocketEvent,
  VOICE_BOT_CROSSFADE_DURATION_S,
  VOICE_BOT_CROSSFADE_START_VOLUME,
  VOICE_BOT_DEFAULT_VOLUME,
} from "@music-player/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "../lib/socket.js";

interface UseVoiceBotOptions {
  /** Callback to control the music player's volume (0.0–1.0) for crossfade */
  setMusicVolume?: (volume: number) => void;
  /** The music player's current target volume to restore after crossfade */
  musicVolume?: number;
  /** Ref that the voice bot sets to true while an announcement is playing,
   *  so the parent can skip volume-sync effects during crossfade. */
  announcementActiveRef?: React.MutableRefObject<boolean>;
}

interface UseVoiceBotReturn {
  /** Whether an announcement is currently playing */
  isPlaying: boolean;
  /** Whether the voice bot is enabled on the server */
  isEnabled: boolean;
  /** Current announcement volume (0.0–1.5) */
  volume: number;
  /** Play an announcement manually (mostly for testing) */
  playAnnouncement: (announcement: VoiceAnnouncement) => void;
  /** Stop the current announcement immediately */
  stopAnnouncement: () => void;
}

export function useVoiceBot(options?: UseVoiceBotOptions): UseVoiceBotReturn {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isEnabled, setIsEnabled] = useState(false);
  const [volume, setVolume] = useState(VOICE_BOT_DEFAULT_VOLUME);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const crossfadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const clearTimers = useCallback((): void => {
    if (crossfadeTimerRef.current) {
      clearTimeout(crossfadeTimerRef.current);
      crossfadeTimerRef.current = null;
    }
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const restoreMusicVolume = useCallback((): void => {
    const opts = optionsRef.current;
    if (opts?.announcementActiveRef) {
      opts.announcementActiveRef.current = false;
    }
    if (opts?.setMusicVolume) {
      opts.setMusicVolume(opts.musicVolume ?? 1);
    }
  }, []);

  const stopAnnouncement = useCallback((): void => {
    clearTimers();

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }

    setIsPlaying(false);
    restoreMusicVolume();
  }, [clearTimers, restoreMusicVolume]);

  const playAnnouncement = useCallback(
    (announcement: VoiceAnnouncement): void => {
      // Stop any current announcement first
      stopAnnouncement();

      // Mark announcement active BEFORE setting volume — prevents the
      // parent's volume-sync useEffect from immediately overriding.
      const opts = optionsRef.current;
      if (opts?.announcementActiveRef) {
        opts.announcementActiveRef.current = true;
      }

      // Drop music volume for crossfade
      if (opts?.setMusicVolume) {
        opts.setMusicVolume(VOICE_BOT_CROSSFADE_START_VOLUME * (opts.musicVolume ?? 1));
      }

      // Use HTMLAudioElement with base64 data URL — works without user gesture
      // unlike AudioContext which requires activation.
      const audio = new Audio(`data:audio/mp3;base64,${announcement.audioData}`);
      audio.volume = Math.min(volume, 1); // HTMLAudioElement max is 1.0
      audioRef.current = audio;

      audio.onended = () => {
        audioRef.current = null;
        setIsPlaying(false);
        clearTimers();
        restoreMusicVolume();
      };

      audio.onerror = () => {
        console.error("[voice-bot] Failed to play announcement audio");
        audioRef.current = null;
        setIsPlaying(false);
        clearTimers();
        restoreMusicVolume();
      };

      setIsPlaying(true);
      audio.play().catch((err) => {
        console.error("[voice-bot] Audio play() rejected:", err);
        setIsPlaying(false);
        restoreMusicVolume();
      });

      // Schedule music volume restore with crossfade
      const durationMs = announcement.duration * 1000;
      const crossfadeMs = VOICE_BOT_CROSSFADE_DURATION_S * 1000;

      if (durationMs > crossfadeMs) {
        crossfadeTimerRef.current = setTimeout(() => {
          // Start gradually increasing music volume during the last 2 seconds
          const fadeOpts = optionsRef.current;
          if (fadeOpts?.setMusicVolume) {
            const targetVolume = fadeOpts.musicVolume ?? 1;
            fadeOpts.setMusicVolume(targetVolume * 0.5);

            fadeTimerRef.current = setTimeout(() => {
              restoreMusicVolume();
            }, crossfadeMs);
          }
        }, durationMs - crossfadeMs);
      }
    },
    [stopAnnouncement, volume, clearTimers, restoreMusicVolume],
  );

  // Socket.IO listeners
  useEffect(() => {
    function onAnnouncement(announcement: VoiceAnnouncement): void {
      console.log("[voice-bot] Received announcement:", announcement.songTitle);
      playAnnouncement(announcement);
    }

    function onBotStatus(status: VoiceBotStatus): void {
      setIsEnabled(status.enabled);
      setVolume(status.volume);
    }

    function onBotVolume(payload: { volume: number }): void {
      setVolume(payload.volume);
      // Update playing audio element if exists
      if (audioRef.current) {
        audioRef.current.volume = Math.min(payload.volume, 1);
      }
    }

    function onBotDisabled(): void {
      setIsEnabled(false);
      stopAnnouncement();
      console.info("[voice-bot] Voice bot has been disabled");
    }

    function onNowPlayingChanged(): void {
      // Song changed — stop current announcement immediately so it doesn't
      // overlap with the next song. A new voice:announcement event will
      // arrive shortly if the voice bot is enabled.
      if (audioRef.current) {
        console.log("[voice-bot] Song changed, stopping current announcement");
        stopAnnouncement();
      }
    }

    socket.on(SocketEvent.VOICE_ANNOUNCEMENT, onAnnouncement);
    socket.on(SocketEvent.VOICE_BOT_STATUS, onBotStatus);
    socket.on(SocketEvent.VOICE_BOT_VOLUME, onBotVolume);
    socket.on(SocketEvent.VOICE_BOT_DISABLED, onBotDisabled);
    socket.on(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);

    return () => {
      socket.off(SocketEvent.VOICE_ANNOUNCEMENT, onAnnouncement);
      socket.off(SocketEvent.VOICE_BOT_STATUS, onBotStatus);
      socket.off(SocketEvent.VOICE_BOT_VOLUME, onBotVolume);
      socket.off(SocketEvent.VOICE_BOT_DISABLED, onBotDisabled);
      socket.off(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
    };
  }, [playAnnouncement, stopAnnouncement]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimers();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }
    };
  }, [clearTimers]);

  return {
    isPlaying,
    isEnabled,
    volume,
    playAnnouncement,
    stopAnnouncement,
  };
}
