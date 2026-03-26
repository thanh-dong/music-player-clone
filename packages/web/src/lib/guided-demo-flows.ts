import type { GuidedDemoFlowId } from "@music-player/shared";
import { GUIDED_DEMO_FLOWS } from "@music-player/shared";
import {
  DEMO_BLOCK_YOUTUBE_ID,
  DEMO_BLOCK_YOUTUBE_URL,
  DEMO_FLAG_REASONS,
  DEMO_YOUTUBE_URL,
  setInputValue,
  setTextareaValue,
} from "./guided-demo-helpers.js";

export interface GuidedDemoStep {
  /** CSS selector for the target element (uses data-demo-target) */
  target: string;
  /** Title shown in the popover */
  title: string;
  /** Description shown in the popover */
  description: string;
  /** Popover placement relative to target */
  side?: "top" | "right" | "bottom" | "left";
  /** Route the user must be on for this step (navigates if needed) */
  route?: string;
  /** Callback to inject demo data when this step activates */
  onActivate?: () => void | Promise<void>;
  /** Whether the user can interact with the highlighted element */
  allowInteraction?: boolean;
  /** Automatically advance to the next step when the target element is removed from the DOM */
  autoAdvance?: boolean;
}

export interface GuidedDemoFlow {
  id: GuidedDemoFlowId;
  name: string;
  description: string;
  icon: string;
  steps: GuidedDemoStep[];
}

export const GUIDED_FLOWS: GuidedDemoFlow[] = [
  {
    id: GUIDED_DEMO_FLOWS.SUBMIT_SONG,
    name: "Submit a Song",
    description: "Learn how to add a YouTube song to today's playlist",
    icon: "music",
    steps: [
      {
        target: '[data-demo-target="add-song-section"]',
        title: "Add a Song",
        description:
          "This is where you add songs to today's playlist. Paste a YouTube URL or search by title — the app fetches a preview automatically.",
        side: "bottom",
        route: "/",
      },
      {
        target: '[data-demo-target="youtube-url-input"]',
        title: "Paste a YouTube URL",
        description:
          "Type or paste a YouTube video URL here. The app will automatically fetch a preview of the song.",
        side: "bottom",
        route: "/",
        allowInteraction: true,
        onActivate: () => {
          setInputValue("#youtube-url", DEMO_YOUTUBE_URL);
        },
      },
      {
        target: '[data-demo-target="add-song-button"]',
        title: "Add the Song",
        description:
          'Once the preview loads, click "Add Song" to submit it to today\'s playlist. You can add up to 3 songs per day.',
        side: "left",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="newly-added-song"]',
        title: "Song Added to Queue!",
        description:
          "Your song now appears in the playlist queue. Songs are sorted by votes — the most popular ones play first.",
        side: "top",
        route: "/",
        onActivate: () => {
          // Tag the last song row (newly added song has 0 votes, sorted to the bottom)
          const queueContainer = document.querySelector('[data-demo-target="playlist-queue"]');
          if (!queueContainer) return;
          // Remove any previous tag
          document
            .querySelector('[data-demo-target="newly-added-song"]')
            ?.removeAttribute("data-demo-target");
          // Find the last song row in the queue's scrollable list
          const rows = queueContainer.querySelectorAll("[data-demo-target^='vote-button-']");
          const lastRow = rows[rows.length - 1]?.closest("[role='button'], .flex.w-full");
          if (lastRow) {
            lastRow.setAttribute("data-demo-target", "newly-added-song");
          }
        },
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.VOTE_ON_SONGS,
    name: "Vote on Songs",
    description: "Discover how voting determines the play order",
    icon: "thumbs-up",
    steps: [
      {
        target: '[data-demo-target="playlist-queue"]',
        title: "The Playlist Queue",
        description:
          "Songs are ranked by vote count. The song with the most votes plays next. You can vote on any song except your own.",
        side: "top",
        route: "/",
      },
      {
        target: '[data-demo-target="vote-button-1"]',
        title: "Cast Your Vote",
        description:
          "Click the upvote button to vote for a song. You can toggle your vote on and off. The queue re-sorts automatically.",
        side: "left",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="vote-button-1"]',
        title: "Vote Updated!",
        description:
          "The vote count changes instantly (optimistic update). The green button means you've voted. Click again to remove your vote.",
        side: "left",
        route: "/",
      },
      {
        target: '[data-demo-target="now-playing-bar"]',
        title: "Now Playing",
        description:
          "The bottom bar shows what's currently playing. The top-voted song plays automatically. You can also vote from here.",
        side: "top",
        route: "/",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.EXPLORE_LEADERBOARD,
    name: "Explore Leaderboard",
    description: "See how points, achievements, and streaks work",
    icon: "trophy",
    steps: [
      {
        target: '[data-demo-target="nav-leaderboard"]',
        title: "Navigate to Leaderboard",
        description:
          "Click on Leaderboard in the sidebar to see how team members are ranked by their music activity.",
        side: "right",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="leaderboard-tabs"]',
        title: "Filter by Period",
        description:
          "Switch between This Week, This Month, and All Time to see rankings for different periods.",
        side: "top",
        route: "/leaderboard",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="leaderboard-rankings"]',
        title: "Top Voters",
        description:
          "Members earn points by adding songs (+1), receiving votes (+2), and voting on others' songs (+1). Streaks give bonus points!",
        side: "right",
        route: "/leaderboard",
      },
      {
        target: '[data-demo-target="leaderboard-achievements"]',
        title: "Achievements & Badges",
        description:
          "Unlock achievements like DJ of the Week, Crowd Pleaser, Early Bird, Streak Keeper, and Genre Master. These are displayed on the leaderboard.",
        side: "left",
        route: "/leaderboard",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.FLAG_A_SONG,
    name: "Flag a Song",
    description: "Learn how to report inappropriate songs",
    icon: "flag",
    steps: [
      {
        target: '[data-demo-target="playlist-queue"]',
        title: "The Playlist Queue",
        description:
          "Songs in the queue can be flagged if you find them inappropriate. Let's walk through how flagging works.",
        side: "top",
        route: "/",
      },
      {
        target: '[data-demo-target="flag-button"]',
        title: "Flag Button",
        description:
          "Click the flag icon on any song (except your own) to report it. You can also remove your flag by clicking again.",
        side: "left",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="flag-modal"]',
        title: "Provide a Reason",
        description:
          "You can describe why you're flagging this song. We've auto-filled a sample reason. After 5 flags from different users, the song is automatically suspended for admin review.",
        side: "right",
        route: "/",
        onActivate: () => {
          const reason = DEMO_FLAG_REASONS[Math.floor(Math.random() * DEMO_FLAG_REASONS.length)];
          setTextareaValue('[data-demo-target="flag-modal-reason"]', reason);
        },
      },
      {
        target: '[data-demo-target="flag-modal-confirm"]',
        title: "Submit the Flag",
        description:
          'Click "Flag Song" to submit your report. Admins will review it and decide whether to reinstate or remove the song.',
        side: "top",
        route: "/",
        allowInteraction: true,
        autoAdvance: true,
      },
      {
        target: '[data-demo-target="flag-button"][aria-label="Remove flag from song"]',
        title: "Flagging Complete",
        description:
          "Your flag is recorded — notice the red flag icon on this song. Admins can review flagged songs and decide to reinstate or permanently remove them.",
        side: "left",
        route: "/",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.ADMIN_FLAGGED_SONGS,
    name: "Admin: Review Flagged",
    description: "Manage flagged songs as an admin",
    icon: "shield-alert",
    steps: [
      {
        target: '[data-demo-target="nav-settings"]',
        title: "Navigate to Settings",
        description:
          "Click Settings in the sidebar, then use the Flagged tab to review reported songs.",
        side: "right",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="flagged-suspended"]',
        title: "Suspended Songs",
        description:
          "Songs with 5 or more flags are automatically suspended and removed from the playlist. Review them here to decide their fate.",
        side: "bottom",
        route: "/admin/flagged",
      },
      {
        target: '[data-demo-target="flagged-under-watch"]',
        title: "Under Watch",
        description:
          "Songs with fewer than 5 flags are monitored here. Keep an eye on them — they may need action before reaching the threshold.",
        side: "top",
        route: "/admin/flagged",
      },
      {
        target: '[data-demo-target="flagged-song-actions"]',
        title: "Take Action",
        description:
          "For each song, you can expand to see who flagged it and why, reinstate it (clear flags), or permanently remove it.",
        side: "left",
        route: "/admin/flagged",
      },
      {
        target: '[data-demo-target="flagged-toolbar"]',
        title: "Bulk Operations",
        description:
          "Use the toolbar to filter by flag count or date range. Select multiple songs with checkboxes for bulk reinstate or remove actions.",
        side: "bottom",
        route: "/admin/flagged",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.ADMIN_BLACKLIST_GENRES,
    name: "Admin: Blacklist & Genres",
    description: "Block a real queue song and control allowed genres",
    icon: "ban",
    steps: [
      {
        target: '[data-demo-target="blacklist-target-song"]',
        title: "Spot the Song to Block",
        description:
          "Here's \"PSY - GANGNAM STYLE\" in today's queue. As an admin, you can permanently block songs like this so they can never be added again. Let's walk through the process.",
        side: "left",
        route: "/",
        onActivate: () => {
          // Find PSY - GANGNAM STYLE by its thumbnail and tag the row
          document
            .querySelector('[data-demo-target="blacklist-target-song"]')
            ?.removeAttribute("data-demo-target");
          const img = document.querySelector(
            `[data-demo-target="playlist-queue"] img[src*="${DEMO_BLOCK_YOUTUBE_ID}"]`,
          );
          const row = img?.closest(".flex.w-full");
          if (row) {
            row.setAttribute("data-demo-target", "blacklist-target-song");
          }
        },
      },
      {
        target: '[data-demo-target="nav-settings"]',
        title: "Navigate to Settings",
        description:
          "Click Settings in the sidebar, then use the Blacklist tab to manage blocked songs and genres.",
        side: "right",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="blacklist-block-button"]',
        title: "Open Block Dialog",
        description:
          'Click "Block Song" to open the blocking dialog. We\'ll block the GANGNAM STYLE song we just saw in the queue.',
        side: "bottom",
        route: "/admin/blacklist",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="blacklist-block-modal"]',
        title: "Block Song Form",
        description:
          'We\'ve pre-filled the YouTube URL for GANGNAM STYLE and a block reason. Once the preview loads, click "Block Song" to permanently block it.',
        side: "right",
        route: "/admin/blacklist",
        allowInteraction: true,
        autoAdvance: true,
        onActivate: () => {
          setInputValue("#block-song-url", DEMO_BLOCK_YOUTUBE_URL);
          setTextareaValue(
            "#block-song-reason",
            "Not suitable for the office — blocked during admin demo",
          );
        },
      },
      {
        target: `[data-demo-target="blacklist-song-${DEMO_BLOCK_YOUTUBE_ID}"]`,
        title: "Song Blocked!",
        description:
          "GANGNAM STYLE now appears in the blocked songs list. It has been removed from the queue and can never be re-added. Click the X button to unblock if you change your mind.",
        side: "bottom",
        route: "/admin/blacklist",
      },
      {
        target: '[data-demo-target="blacklist-genres-panel"]',
        title: "Genre Control",
        description:
          "Toggle genres on or off. When a genre is blocked, no songs of that genre can be added to the playlist. Try toggling one!",
        side: "left",
        route: "/admin/blacklist",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="blacklist-allowed-genres"]',
        title: "Allowed Genres",
        description:
          "These chips show which genres are currently allowed. Users can only add songs that match these genres.",
        side: "top",
        route: "/admin/blacklist",
      },
    ],
  },
];
