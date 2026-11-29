import { BOXES } from "../../shared/boxes";
import { boxLeft, boxTop, DOT_R, GRID_H, L, STAGE_H, STAGE_W } from "../../shared/geometry";
import { leaderEnd, needsLeader } from "../../shared/labels";
import { dotOf, drawOrder, labelOf } from "./marks";
import type { ReviewerColor } from "./palette";

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(" ")) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(t).width > maxW) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Draws the visible grid from the live stage, using the same geometry and the measured chip sizes. */
export function gridPngBlob(stage: HTMLElement, title: string, colors: Record<string, ReviewerColor>): Promise<Blob> {
  const cs = getComputedStyle(document.documentElement);
  const tok = (n: string) => cs.getPropertyValue(n).trim();
  const body = '"Inter Variable", "Inter", system-ui, sans-serif';
  const disp = '"Space Grotesk", Arial, sans-serif';
  const PAD = 20, HEAD = 40, S = 2;
  const W = STAGE_W + PAD * 2, H = STAGE_H + HEAD + PAD * 2;
  const cv = document.createElement("canvas");
  cv.width = W * S;
  cv.height = H * S;
  const ctx = cv.getContext("2d");
  if (!ctx) return Promise.reject(new Error("no canvas"));
  ctx.scale(S, S);
  ctx.fillStyle = tok("--bg");
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = tok("--fg");
  ctx.font = `700 20px ${disp}`;
  ctx.fillText(title, PAD, PAD + 20);
  ctx.fillStyle = tok("--muted");
  ctx.font = `400 12px ${body}`;
  ctx.textAlign = "right";
  ctx.fillText(new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" }), W - PAD, PAD + 20);
  ctx.textAlign = "left";
  ctx.translate(PAD, PAD + HEAD);

  const axis = (text: string, x: number, y: number, rotate: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    if (rotate) ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = tok("--muted");
    ctx.font = `600 12px ${body}`;
    ctx.textAlign = "center";
    if ("letterSpacing" in ctx) ctx.letterSpacing = "1.2px";
    ctx.fillText(text.toUpperCase(), 0, 4);
    ctx.restore();
  };
  axis("Potential →", 16, GRID_H / 2, true);

  const tierFill = { hi: tok("--hi"), mid: tok("--mid"), lo: tok("--lo") };
  const tierInk = { hi: tok("--hi-ink"), mid: tok("--fg"), lo: tok("--lo-ink") };
  stage.querySelectorAll<HTMLElement>(".box").forEach((boxEl, i) => {
    const b = BOXES[i], r = Math.floor(i / 3), c = i % 3;
    const x = boxLeft(c), y = boxTop(r);
    rr(ctx, x + 0.5, y + 0.5, L.boxW - 1, L.boxH - 1, 12);
    ctx.fillStyle = tierFill[b.tier];
    ctx.fill();
    ctx.strokeStyle = tok("--line");
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = tierInk[b.tier];
    ctx.font = `600 15px ${disp}`;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(b.name, x + 11, y + 28);
    ctx.fillStyle = tok("--muted");
    ctx.font = `400 11px ${body}`;
    ctx.textAlign = "right";
    ctx.fillText(boxEl.querySelector(".box-coord")?.textContent ?? "", x + L.boxW - 11, y + 28);
    ctx.textAlign = "left";

    const fx = x + 1 + L.fieldX, fy = y + 1 + L.fieldY;
    ctx.font = `400 11.5px ${body}`;
    ctx.fillStyle = tok("--muted");
    const lines = wrapText(ctx, b.desc, L.fieldW);
    lines.forEach((ln, k) => ctx.fillText(ln, fx, fy + L.fieldH - 4 - (lines.length - 1 - k) * 16));
  });

  // As on screen: solid leader lines under the names, then dashed copies and every dot above them.
  const all = drawOrder(stage);
  const isHot = (ch: HTMLElement) => ch.getAttribute("aria-pressed") === "true" || ch.classList.contains("focus");
  const leaders = (dashed: boolean) => {
    for (const ch of all) {
      if (ch.classList.contains("dim")) continue;
      const d = dotOf(ch), r = labelOf(ch), hot = isHot(ch);
      if (!needsLeader(d.x, d.y, r)) continue;
      const e = leaderEnd(d.x, d.y, r);
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(e.x, e.y);
      ctx.strokeStyle = hot ? tok("--accent") : tok("--muted");
      ctx.lineWidth = hot ? 2 : 1.25;
      ctx.setLineDash(dashed ? [3, 3] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };
  const dots = () => {
    for (const ch of all) {
      const d = dotOf(ch), hot = isHot(ch);
      ctx.globalAlpha = ch.classList.contains("dim") ? 0.3 : 1;
      ctx.beginPath();
      ctx.arc(d.x, d.y, DOT_R, 0, Math.PI * 2);
      ctx.fillStyle = ch.dataset.dot ? tok(ch.dataset.dot) : tok("--fg");
      ctx.fill();
      ctx.strokeStyle = hot ? tok("--accent") : tok("--surface");
      ctx.lineWidth = hot ? 2 : 1.5;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  leaders(false);
  // A dimmed name shows only its dot, as on screen.
  ctx.globalAlpha = 1;
  for (const ch of all.filter((c) => !c.classList.contains("dim"))) {
    const { l: left, t: top, r: right, b: bottom } = labelOf(ch);
    const w = right - left, h = bottom - top, cy = top + h / 2;
    const split = ch.classList.contains("split"), covered = ch.classList.contains("covered");
    if (covered) {
      rr(ctx, left - 2, top - 2, w + 4, h + 4, 8);
      ctx.strokeStyle = tok("--covered");
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.save();
    ctx.shadowColor = "rgba(20, 28, 45, 0.18)";
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1;
    if (ch.classList.contains("overlap")) {
      // See-through, as on screen, so a name underneath stays readable.
      ctx.shadowColor = "transparent";
      ctx.globalAlpha *= 0.4;
    }
    rr(ctx, left, top, w, h, 6);
    ctx.fillStyle = split ? tok("--warn-bg") : tok("--chip");
    ctx.fill();
    ctx.restore();
    rr(ctx, left + 0.5, top + 0.5, w - 1, h - 1, 6);
    ctx.strokeStyle = split ? tok("--warn-ink") : tok("--chip-edge");
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = "middle";
    let tx = left + 10;
    const voter = ch.dataset.voter;
    if (voter) {
      ctx.beginPath();
      ctx.arc(left + 15, cy, 8, 0, Math.PI * 2);
      ctx.fillStyle = colors[voter] ? tok(colors[voter].bgVar) : tok("--muted");
      ctx.fill();
      ctx.fillStyle = colors[voter] ? tok(colors[voter].inkVar) : "#ffffff";
      ctx.font = `700 10px ${body}`;
      ctx.textAlign = "center";
      ctx.fillText(voter[0], left + 15, cy + 0.5);
      ctx.textAlign = "left";
      tx = left + 28;
    }
    ctx.fillStyle = tok("--fg");
    ctx.font = `500 13px ${body}`;
    ctx.fillText(ch.dataset.emp ?? "", tx, cy + 0.5);
    ctx.textBaseline = "alphabetic";
    if (split) {
      ctx.beginPath();
      ctx.arc(left + w - 1, top + 1, 4, 0, Math.PI * 2);
      ctx.fillStyle = tok("--surface");
      ctx.fill();
      ctx.beginPath();
      ctx.arc(left + w - 1, top + 1, 2, 0, Math.PI * 2);
      ctx.fillStyle = tok("--warn-ink");
      ctx.fill();
    }
  }

  ctx.globalAlpha = 1;
  leaders(true);
  dots();

  ctx.fillStyle = tok("--muted");
  ctx.font = `400 12px ${body}`;
  ctx.textAlign = "center";
  ["Low performance", "Moderate performance", "High performance"].forEach((t, c) => ctx.fillText(t, boxLeft(c) + L.boxW / 2, GRID_H + 18));
  ctx.textAlign = "left";
  axis("Performance →", L.padL + (STAGE_W - L.padL) / 2, GRID_H + 32, false);

  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
}
