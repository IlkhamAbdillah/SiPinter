/**
 * The API keeps scores as 0–100; the UI shows them in points out of the total points (bobot),
 * e.g. 82.5 of an exam worth 40 points → "33/40".
 */

export function roundPoints(value: number): number {
  return Number(value.toFixed(2));
}

/** Points earned for a 0–100 score; null stays null. */
export function toPoints(
  percent: number | null,
  totalPoints: number,
): number | null {
  return percent === null ? null : roundPoints((percent / 100) * totalPoints);
}

/** "33/40", or "—" without a score. */
export function formatPoints(
  percent: number | null,
  totalPoints: number,
): string {
  const points = toPoints(percent, totalPoints);
  return points === null ? "—" : `${points}/${roundPoints(totalPoints)}`;
}
