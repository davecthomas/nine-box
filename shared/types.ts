import type { BoxId } from "./boxes.js";

/** Reviewer colors come from a fixed palette, assigned in config order (see src/lib/palette.ts). */
/** `fullView`: their reviewer link opens the whole app instead of locking to their grid. */
export type Reviewer = { name: string; manager: boolean; fullView: boolean };
/** `manager` is the effective dev manager ("" when unassigned). */
export type Employee = { name: string; manager: string };
export type AppConfig = { reviewers: Reviewer[]; employees: Employee[] };

export type Placement = {
  reviewer: string;
  employee: string;
  box: BoxId;
  /** Chip center as a fraction of the box's field. Outside 0..1 when the name sits over a title or across a box line. */
  x: number;
  y: number;
  /** Other boxes the name spans, when it sits across a box line. */
  also?: BoxId[];
  updatedAt: string;
};

export type Calibration = { id: string; updatedAt: string; placements: number };

/** Calibration notes about one person, for one calibration date. */
export type Note = { employee: string; text: string; updatedAt: string };
export const NOTE_MAX = 5000;
