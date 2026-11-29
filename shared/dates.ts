// A calibration is identified by its date, "YYYY-MM-DD".
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const pad2 = (n: number) => String(n).padStart(2, "0");
export const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();
export const calibrationId = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(Math.min(d, daysInMonth(y, m)))}`;
export const idParts = (id: string) => id.split("-").map(Number) as [number, number, number];
export const idLabel = (id: string) => {
  const [y, m, d] = idParts(id);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
export const todayId = (now = new Date()) => calibrationId(now.getFullYear(), now.getMonth() + 1, now.getDate());

export function isCalibrationId(id: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return false;
  const [y, m, d] = idParts(id);
  return y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}
