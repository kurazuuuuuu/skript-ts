import type { ReviewContext, ReviewResult } from "./types.ts";

export type RawUrl = (path: string) => string;

export interface ReviewOutcome {
  result: ReviewResult;
  artifactsDir?: string;
  renderSection: (rawUrl: RawUrl) => string;
}

export interface ReviewOptions {
  previous?: ReviewResult;
}

export type Reviewer = (ctx: ReviewContext, opts: ReviewOptions) => Promise<ReviewOutcome>;
