// The nine boxes, row-major: potential high -> low, performance low -> high.
export const BOXES = [
  { id: "potential-gem", name: "Potential gem", pot: "High", perf: "Low", tier: "mid", desc: "High ability but struggling now. Find the root cause of low performance." },
  { id: "high-potential", name: "High potential", pot: "High", perf: "Mod", tier: "hi", desc: "Strong growth capacity. Needs coaching to raise current output." },
  { id: "star", name: "Star", pot: "High", perf: "High", tier: "hi", desc: "Top talent and future leaders. First in line for promotion." },
  { id: "inconsistent", name: "Inconsistent", pot: "Mod", perf: "Low", tier: "lo", desc: "Some growth signs but missing targets. Needs a turnaround plan." },
  { id: "core-player", name: "Core player", pot: "Mod", perf: "Mod", tier: "mid", desc: "Reliable and steady. The operational backbone of the team." },
  { id: "high-performer", name: "High performer", pot: "Mod", perf: "High", tier: "hi", desc: "Excellent individual contributor, possibly near their leadership ceiling." },
  { id: "risk", name: "Risk", pot: "Low", perf: "Low", tier: "lo", desc: "Urgent risk to the team. Needs corrective action or a role review." },
  { id: "average-performer", name: "Average performer", pot: "Low", perf: "Mod", tier: "lo", desc: "Meets the basics reliably but has reached their growth ceiling." },
  { id: "solid-performer", name: "Solid performer", pot: "Low", perf: "High", tier: "mid", desc: "Expert in a niche and highly valuable, without a promotion path." },
] as const;

export type Box = (typeof BOXES)[number];
export type BoxId = Box["id"];
export type Tier = Box["tier"];

export const BOX_BY_ID: Record<string, Box> = Object.fromEntries(BOXES.map((b) => [b.id, b]));
export const isBoxId = (v: unknown): v is BoxId => typeof v === "string" && v in BOX_BY_ID;
