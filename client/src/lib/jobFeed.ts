// ═══════════════════════════════════════════════════════════════
// Job feed — shared types, formatters and API calls for the
// recommendation feed (Jobs page, detail sheet, preferences dialog).
// Server counterpart: server/src/services/jobInsights.ts
// ═══════════════════════════════════════════════════════════════

import { api } from "./api";

export type WorkModel = "remote" | "hybrid" | "onsite";
export type JobType = "full-time" | "part-time" | "contract" | "internship" | "temporary";
export type SeniorityLevel = "intern" | "entry" | "mid" | "senior" | "lead";
export type Sponsorship = "offered" | "not_offered" | "unknown";
export type FeedSort = "recommended" | "recent" | "salary" | "match";
export type FeedbackAction = "like" | "dislike" | "applied";
export type DislikeReason =
  | "not_relevant" | "wrong_location" | "too_senior" | "too_junior"
  | "salary_low" | "company" | "already_applied" | "other";

export interface FitFactor {
  key: "skills" | "experience" | "seniority" | "domain" | "preferences";
  label: string;
  score: number;
  detail: string;
}

export interface MatchBreakdown {
  overall: number;
  band: "strong" | "good" | "fair" | "low";
  factors: FitFactor[];
}

/** A job as returned by GET /api/job-listings (insight fields are optional). */
export interface FeedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  salary_min: number | null;
  salary_max: number | null;
  experience_min: number | null;
  experience_max: number | null;
  skills: string[];
  job_url: string;
  source: string;
  posted_at: string;
  description: string;
  seniority_level?: string;
  matched_skills?: string[];
  skill_gap?: string[];
  job_domain_label?: string;
  relevance_score?: number;
  work_model?: WorkModel;
  job_type?: JobType;
  sponsorship?: Sponsorship;
  early_applicant?: boolean;
  posted_at_estimated?: boolean;
  match_breakdown?: MatchBreakdown | null;
  user_feedback?: FeedbackAction | null;
}

export interface JobPreferences {
  desired_roles: string[];
  desired_locations: string[];
  work_models: WorkModel[];
  job_types: JobType[];
  min_salary: number | null;
  needs_sponsorship: boolean;
  alerts_enabled: boolean;
}

export const EMPTY_PREFERENCES: JobPreferences = {
  desired_roles: [], desired_locations: [], work_models: [], job_types: [],
  min_salary: null, needs_sponsorship: false, alerts_enabled: true,
};

export interface FeedFilterState {
  workModels: WorkModel[];
  jobTypes: JobType[];
  seniority: SeniorityLevel[];
  postedWithin: "" | "1" | "3" | "7" | "14" | "30";
  minSalary: string;
  sponsorshipOnly: boolean;
  sort: FeedSort;
}

export const EMPTY_FILTERS: FeedFilterState = {
  workModels: [], jobTypes: [], seniority: [], postedWithin: "", minSalary: "", sponsorshipOnly: false, sort: "recommended",
};

export function countActiveFilters(f: FeedFilterState): number {
  return f.workModels.length + f.jobTypes.length + f.seniority.length +
    (f.postedWithin ? 1 : 0) + (f.minSalary ? 1 : 0) + (f.sponsorshipOnly ? 1 : 0);
}

/** Append filter + sort params understood by GET /api/job-listings. */
export function appendFilterParams(params: URLSearchParams, f: FeedFilterState): void {
  if (f.workModels.length) params.set("work_model", f.workModels.join(","));
  if (f.jobTypes.length) params.set("job_type", f.jobTypes.join(","));
  if (f.seniority.length) params.set("seniority", f.seniority.join(","));
  if (f.postedWithin) params.set("posted_within", f.postedWithin);
  const salary = Number(f.minSalary);
  if (f.minSalary && Number.isFinite(salary) && salary > 0) params.set("min_salary", String(Math.floor(salary)));
  if (f.sponsorshipOnly) params.set("sponsorship", "1");
  if (f.sort !== "recommended") params.set("sort", f.sort);
}

// ── Labels ───────────────────────────────────────────────────

export const WORK_MODEL_LABELS: Record<WorkModel, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
export const JOB_TYPE_LABELS: Record<JobType, string> = {
  "full-time": "Full-time", "part-time": "Part-time", contract: "Contract", internship: "Internship", temporary: "Temporary",
};
export const SENIORITY_LABELS: Record<SeniorityLevel, string> = {
  intern: "Intern", entry: "Entry level", mid: "Mid level", senior: "Senior", lead: "Lead / Staff",
};
export const SORT_LABELS: Record<FeedSort, string> = {
  recommended: "Recommended", recent: "Most recent", salary: "Highest salary", match: "Best fit",
};
export const POSTED_WITHIN_LABELS: Record<Exclude<FeedFilterState["postedWithin"], "">, string> = {
  "1": "Past 24 hours", "3": "Past 3 days", "7": "Past week", "14": "Past 2 weeks", "30": "Past month",
};
export const DISLIKE_REASON_LABELS: Record<DislikeReason, string> = {
  not_relevant: "Not relevant to me",
  wrong_location: "Wrong location",
  too_senior: "Too senior",
  too_junior: "Too junior",
  salary_low: "Salary too low",
  company: "Not interested in this company",
  already_applied: "Already applied elsewhere",
  other: "Other",
};

// ── Formatters ───────────────────────────────────────────────

/** "just now", "12 minutes ago", "5 hours ago", "3 days ago". */
export function formatPostedAgo(dateStr: string | null | undefined, now: number = Date.now()): string {
  if (!dateStr) return "Date unknown";
  const t = Date.parse(dateStr);
  if (Number.isNaN(t)) return "Date unknown";
  const mins = Math.max(0, Math.floor((now - t) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? "" : "s"} ago`;
}

export function formatExperience(min: number | null | undefined, max: number | null | undefined): string | null {
  const hasMin = typeof min === "number";
  const hasMax = typeof max === "number";
  if (hasMin && hasMax && min !== max) return `${min}–${max} yrs exp`;
  if (hasMin) return `${min}+ yrs exp`;
  if (hasMax) return `Up to ${max} yrs exp`;
  return null;
}

/** Tone for a 0-100 fit score. Success green for strong, brand navy for good,
 *  gold for fair, neutral for low. All text classes meet 4.5:1 on white. */
export function fitTone(score: number): { text: string; bar: string; chip: string } {
  if (score >= 80) return { text: "text-emerald-700", bar: "bg-emerald-600", chip: "bg-emerald-50 text-emerald-800 border-emerald-200" };
  if (score >= 65) return { text: "text-brand-800", bar: "bg-brand-800", chip: "bg-brand-50 text-brand-800 border-brand-200" };
  if (score >= 45) return { text: "text-amber-800", bar: "bg-gold-deep", chip: "bg-gold-soft text-amber-900 border-amber-200" };
  return { text: "text-gray-600", bar: "bg-gray-400", chip: "bg-gray-50 text-gray-700 border-gray-200" };
}

/** Short band label for tight spots such as the fit tile. */
export const FIT_BAND_SHORT: Record<MatchBreakdown["band"], string> = {
  strong: "Strong fit", good: "Good fit", fair: "Fair fit", low: "Low fit",
};

export const FIT_BAND_LABELS: Record<MatchBreakdown["band"], string> = {
  strong: "Strong match", good: "Good match", fair: "Fair match", low: "Low match",
};

// ── JD sections (client mirror of the server parser) ─────────

export interface JobSections {
  summary: string;
  responsibilities: string[];
  qualifications: string[];
  preferred: string[];
  benefits: string[];
}

type SectionKey = Exclude<keyof JobSections, "summary">;

const SECTION_HEADINGS: { key: SectionKey; re: RegExp }[] = [
  { key: "preferred", re: /^(preferred|nice[\s-]to[\s-]have|good[\s-]to[\s-]have|bonus|desired|pluses|bonus points)\b/i },
  { key: "benefits", re: /^(benefits|perks|what we offer|why join|why you('|’)?ll love|compensation (and|&) benefits|what('|’)?s in it for you)\b/i },
  { key: "responsibilities", re: /^((key|your|main|primary|core) )?(responsibilities|duties|what you('|’)?ll do|what you will do|the role|role overview|in this role|day[\s-]to[\s-]day|job responsibilities)\b/i },
  { key: "qualifications", re: /^((required|minimum|basic|key) )?(qualifications|requirements|what you('|’)?ll need|what you need|what we('|’)?re looking for|what we are looking for|who you are|skills (and|&) experience|must[\s-]haves?|about you|you have|eligibility)\b/i },
];

function toLines(input: string): string[] {
  return input
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/<\s*(br|\/p|\/li|\/h\d|\/div|li|p|h\d|div)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'")
    .split(/\r?\n/)
    .map(l => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Split a JD into sections. Output is plain text, rendered as text (never as HTML). */
export function extractJobSections(description: string | null | undefined): JobSections {
  const out: JobSections = { summary: "", responsibilities: [], qualifications: [], preferred: [], benefits: [] };
  const lines = toLines(description || "");
  const summaryParts: string[] = [];
  let current: SectionKey | null = null;
  for (const line of lines) {
    const cleaned = line.replace(/^[#*_\s]+|[*_\s]+$/g, "");
    const colon = cleaned.indexOf(":");
    const head = (colon > 0 ? cleaned.slice(0, colon) : cleaned).trim();
    const hit = head.length > 0 && head.length <= 60 ? SECTION_HEADINGS.find(h => h.re.test(head)) : undefined;
    if (hit) {
      current = hit.key;
      const rest = colon > 0 ? cleaned.slice(colon + 1).trim() : "";
      if (rest.length >= 3) out[current].push(rest.slice(0, 400));
      continue;
    }
    if (current === null) { summaryParts.push(line); continue; }
    const item = line.replace(/^([•·▪◦‣\-*–—]|\d{1,2}[.)])\s*/, "").trim();
    if (item.length >= 3 && out[current].length < 12) out[current].push(item.slice(0, 400));
  }
  const summary = summaryParts.join(" ").trim() || lines.join(" ");
  out.summary = summary.length > 600 ? `${summary.slice(0, 597).trimEnd()}...` : summary;
  return out;
}

// ── API ──────────────────────────────────────────────────────

export interface JobSnapshot {
  title: string;
  company: string;
  location: string;
  job_url: string;
  salary_min: number | null;
  salary_max: number | null;
  posted_at: string | null;
  work_model: WorkModel | null;
  match: number | null;
}

export interface FeedbackItem {
  job_id: string;
  action: FeedbackAction;
  reason: DislikeReason | null;
  job_snapshot: JobSnapshot | null;
  updated_at: string;
}

export interface SnapshotSource {
  title: string;
  company: string;
  location?: string;
  job_url: string;
  salary_min?: number | null;
  salary_max?: number | null;
  posted_at?: string | null;
  work_model?: WorkModel;
  match_breakdown?: MatchBreakdown | null;
}

export function toSnapshot(job: SnapshotSource): JobSnapshot {
  return {
    title: job.title,
    company: job.company,
    location: job.location || "",
    job_url: job.job_url,
    salary_min: job.salary_min ?? null,
    salary_max: job.salary_max ?? null,
    posted_at: job.posted_at ?? null,
    work_model: job.work_model ?? null,
    match: job.match_breakdown?.overall ?? null,
  };
}

export const jobFeedApi = {
  getPreferences: () =>
    api.get<{ preferences: JobPreferences; is_set: boolean; suggestions: { roles: string[]; locations: string[] } }>("/api/job-preferences"),
  savePreferences: (p: JobPreferences) =>
    api.put<{ preferences: JobPreferences; is_set: boolean }>("/api/job-preferences", p),
  getFeedback: () => api.get<{ items: FeedbackItem[] }>("/api/job-feedback"),
  setFeedback: (jobId: string, action: FeedbackAction, job: SnapshotSource, reason?: DislikeReason) =>
    api.put<{ job_id: string; action: FeedbackAction }>("/api/job-feedback", {
      job_id: jobId, action, reason, job: toSnapshot(job),
    }),
  clearFeedback: (jobId: string) => api.delete<void>(`/api/job-feedback/${encodeURIComponent(jobId)}`),
};
