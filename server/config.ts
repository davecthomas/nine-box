import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const ConfigSchema = z
  .object({
    reviewers: z
      .array(
        // Any "color" left in an older config is ignored: colors come from a fixed palette.
        z.object({
          name: z.string().trim().min(1),
          manager: z.boolean().default(false),
          // A full-view reviewer's link picks their name and still shows every vote, Compare and Saved.
          fullView: z.boolean().default(false),
        }),
      )
      .min(1)
      .max(8, "At most 8 reviewers: the color palette has 8 colors that stay distinct for color-blind readers"),
    employees: z
      .array(z.object({ name: z.string().trim().min(1), manager: z.string().default("") }))
      .min(1),
  })
  .superRefine((cfg, ctx) => {
    const dupes = (names: string[]) => names.filter((n, i) => names.indexOf(n) !== i);
    for (const n of dupes(cfg.reviewers.map((r) => r.name))) ctx.addIssue({ code: "custom", message: `Reviewer "${n}" is listed twice` });
    for (const n of dupes(cfg.employees.map((e) => e.name))) ctx.addIssue({ code: "custom", message: `Person "${n}" is listed twice` });
    const managers = new Set(cfg.reviewers.filter((r) => r.manager).map((r) => r.name));
    for (const e of cfg.employees) {
      if (e.manager && !managers.has(e.manager)) {
        ctx.addIssue({ code: "custom", message: `${e.name}'s manager "${e.manager}" is not a reviewer with "manager": true` });
      }
    }
  });

export type PeopleConfig = z.infer<typeof ConfigSchema>;

export class ConfigError extends Error {}

let cached: PeopleConfig | null = null;

/**
 * Reads the people config from the NINEBOX_CONFIG env var (production) or from
 * config/people.json (local). The file is gitignored; config/people.example.json shows the shape.
 */
export function loadConfig(): PeopleConfig {
  if (cached) return cached;
  let raw = process.env.NINEBOX_CONFIG?.trim();
  if (!raw) {
    const file = resolve(process.cwd(), process.env.NINEBOX_CONFIG_FILE ?? "config/people.json");
    try {
      raw = readFileSync(file, "utf8");
    } catch {
      throw new ConfigError(`No people config. Set NINEBOX_CONFIG or copy config/people.example.json to ${file}.`);
    }
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ConfigError("The people config is not valid JSON.");
  }
  const parsed = ConfigSchema.safeParse(json);
  if (!parsed.success) throw new ConfigError(`Invalid people config: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
  cached = parsed.data;
  return cached;
}

/** For tests: replace the cached config. */
export function setConfigForTests(cfg: unknown) {
  cached = ConfigSchema.parse(cfg);
}
