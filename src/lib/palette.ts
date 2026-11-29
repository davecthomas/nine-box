// Reviewer colors: a palette checked for color-blind separation, stepped separately for light and
// dark mode (tokens --series-1..8 in styles.css). Assigned in config order and never cycled, which is
// why the config allows at most 8 reviewers. Every reviewer mark also carries the reviewer's initial.

export type ReviewerColor = {
  /** CSS values, for styles. */
  bg: string;
  ink: string;
  /** Token names, for the PNG export, which reads computed values. */
  bgVar: string;
  inkVar: string;
};

export function reviewerColors(names: string[]): Record<string, ReviewerColor> {
  return Object.fromEntries(
    names.map((n, i) => {
      const bgVar = `--series-${i + 1}`, inkVar = `--on-series-${i + 1}`;
      return [n, { bg: `var(${bgVar})`, ink: `var(${inkVar})`, bgVar, inkVar }];
    }),
  );
}
