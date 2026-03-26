import type { PointEventReason } from "@music-player/shared";
import db from "./db.js";

export function awardPoints(
  userId: string,
  delta: number,
  reason: PointEventReason,
  refId?: string,
): void {
  const row = db.prepare("SELECT points FROM users WHERE slack_id = ?1").get(userId) as {
    points: number;
  } | null;

  // User doesn't exist — skip to avoid FK constraint failure on point_events insert
  if (!row) {
    return;
  }

  db.transaction(() => {
    db.prepare("UPDATE users SET points = MAX(0, points + ?1) WHERE slack_id = ?2").run(
      delta,
      userId,
    );
    const newRow = db.prepare("SELECT points FROM users WHERE slack_id = ?1").get(userId) as {
      points: number;
    };
    // Actual delta = new balance minus old balance (handles floor-at-0 clamping)
    const actualDelta = newRow.points - row.points;
    db.prepare(
      "INSERT INTO point_events (user_id, delta, reason, ref_id) VALUES (?1, ?2, ?3, ?4)",
    ).run(userId, actualDelta, reason, refId ?? null);
  })();
}
