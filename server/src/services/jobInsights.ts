// ═══════════════════════════════════════════════════════════════
// Job Insights — pure helpers for the recommendation feed
//
// Everything here is deterministic and free of I/O, so it can be
// unit-tested without Supabase env vars. jobListings.ts wires it in.
//
//   deriveWorkModel / normalizeJobType / inferSeniority
//   detectSponsorship      what the JD itself says about visa sponsorship
//   minutesSincePosted / isEarlyApplicant
//   computeMatchBreakdown  per-factor fit: skills, experience, seniority,
//                          domain, preferences
//   assessListingQuality   drops duplicate, stale and suspicious listings
//   parseFeedFilters / applyFeedFilters / sortJobs
//   normalizePreferences / normalizeFeedback   request-body validation
//
// Honesty rule: nothing here invents data. Sponsorship comes only from
// the JD text, freshness only from a real posted_at, and every fit
// factor that lacks data is omitted rather than guessed.
// ═══════════════════════════════════════════════════════════════

import { getRelatedDomains, JOB_DOMAIN_LABELS, type JobDomain } from "./jobDomainClassifier.js";

// ── Vocabularies ─────────────────────────────────────────────

export const WORK_MODELS = ["remote", "hybrid", "onsite"] as const;
export type WorkModel = (typeof WORK_MODELS)[number];

export const JOB_TYPES = ["full-time", "part-time", "contract", "internship", "temporary"] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const SENIORITY_LEVELS = ["intern", "entry", "mid", "senior", "lead"] as const;
export type SeniorityLevel = (typeof SENIORITY_LEVELS)[number];

export type Sponsorship = "offered" | "not_offered" | "unknown";

export const FEED_SORTS = ["recommended", "recent", "salary", "match"] as const;
export type FeedSort = (typeof FEED_SORTS)[number];

export const FEEDBACK_ACTIONS = ["like", "dislike", "applied"] as const;
export type FeedbackAction = (typeof FEEDBACK_ACTIONS)[number];

export const DISLIKE_REASONS = [
    "not_relevant", "wrong_location", "too_senior", "too_junior",
    "salary_low", "company", "already_applied", "other",
] as const;
export type DislikeReason = (typeof DISLIKE_REASONS)[number];

/** The subset of a job row these helpers read. */
export interface JobLike {
    id?: string;
    title?: string | null;
    company?: string | null;
    location?: string | null;
    city?: string | null;
    description?: string | null;
    skills?: string[] | null;
    job_url?: string | null;
    source?: string | null;
    salary_min?: number | null;
    salary_max?: number | null;
    experience_min?: number | null;
    experience_max?: number | null;
    seniority_level?: string | null;
    employment_type?: string | null;
    is_hybrid?: boolean | null;
    is_active?: boolean | null;
    expired_at?: string | null;
    posted_at?: string | null;
    posted_at_estimated?: boolean;
}

const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;

// ═══════════════════════════════════════════════════════════════
// JOB ATTRIBUTES
// ═══════════════════════════════════════════════════════════════

const HYBRID_RE = /\bhybrid\b/i;
const REMOTE_RE = /\b(remote|work from home|wfh|anywhere)\b/i;
// The description is noisy ("remote collaboration tools"), so only
// explicit phrasings count there.
const DESC_REMOTE_RE = /\b(fully remote|100% remote|remote[- ]first|this (is a |role is )?(fully )?remote (role|position|job))\b/i;
const DESC_HYBRID_RE = /\b(hybrid (role|position|work|model|schedule|setup)|\d\s*days? (a|per) week (in|at) (the |our )?office)\b/i;

export function deriveWorkModel(job: JobLike): WorkModel {
    const loc = job.location || "";
    const title = job.title || "";
    if (job.is_hybrid || HYBRID_RE.test(loc) || HYBRID_RE.test(title)) return "hybrid";
    if (REMOTE_RE.test(loc) || REMOTE_RE.test(title)) return "remote";
    // This runs for every job in the feed: cheap substring checks gate the regexes.
    const desc = (job.description || "").slice(0, 5000).toLowerCase();
    if ((desc.includes("hybrid") || desc.includes("office")) && DESC_HYBRID_RE.test(desc)) return "hybrid";
    if (desc.includes("remote") && DESC_REMOTE_RE.test(desc)) return "remote";
    return "onsite";
}

export function normalizeJobType(job: JobLike): JobType {
    const raw = (job.employment_type || "").toLowerCase();
    const title = (job.title || "").toLowerCase();
    if (/intern/.test(raw) || /\b(intern|internship|trainee|apprentice)\b/.test(title)) return "internship";
    if (/contract|freelance|consult/.test(raw) || /\b(contract|contractor|freelance|freelancer|c2c|c2h)\b/.test(title)) return "contract";
    if (/part[\s_-]?time/.test(raw) || /\bpart[\s-]?time\b/.test(title)) return "part-time";
    if (/temp|seasonal/.test(raw) || /\b(temporary|seasonal)\b/.test(title)) return "temporary";
    return "full-time";
}

/** Known seniority_level, else inferred from title, else from experience_min. */
export function inferSeniority(job: JobLike): SeniorityLevel | "unknown" {
    const stored = (job.seniority_level || "").toLowerCase();
    if ((SENIORITY_LEVELS as readonly string[]).includes(stored)) return stored as SeniorityLevel;

    const title = (job.title || "").toLowerCase();
    if (/\b(intern|internship|trainee|apprentice)\b/.test(title)) return "intern";
    if (/\b(lead|staff|principal|architect|manager|head|director|vp)\b/.test(title)) return "lead";
    if (/\b(senior|sr\.?)\b/.test(title)) return "senior";
    if (/\b(junior|jr\.?|entry|fresher|graduate|associate)\b/.test(title)) return "entry";

    const min = job.experience_min;
    if (typeof min === "number" && min >= 0) {
        if (min <= 1) return "entry";
        if (min <= 4) return "mid";
        if (min <= 7) return "senior";
        return "lead";
    }
    return "unknown";
}

// Negative phrasings are checked first: "we cannot provide visa sponsorship"
// also contains the positive-looking "visa sponsorship".
const NO_SPONSOR_RES: RegExp[] = [
    /\b(unable to|cannot|can ?not|can't|will not|won't|does not|doesn't|do not|don't|not able to)\s+(currently\s+)?(provide|offer|support)?\s*(visa\s+|immigration\s+|h-?1b\s+)?sponsor(ship)?\b/i,
    /\bno\s+(visa\s+|h-?1b\s+|immigration\s+)?sponsorship\b/i,
    /\bwithout\s+(the\s+need\s+for\s+)?(current\s+or\s+future\s+|future\s+)?(visa\s+|employer\s+|immigration\s+)?sponsorship\b/i,
    /\bsponsorship\s+(is\s+)?(not|unavailable)\s*(available|offered|provided)?\b/i,
    /\bnot\s+(be\s+)?(eligible\s+for|offering|providing)\s+(visa\s+)?sponsorship\b/i,
];
const SPONSOR_RES: RegExp[] = [
    /\b(visa|h-?1b|immigration|work permit)\s+sponsorship\s+(is\s+)?(available|offered|provided|supported)\b/i,
    /\b(will|can|do|does|happy to|able to)\s+sponsor\b/i,
    /\bsponsorship\s+(is\s+)?(available|offered|provided)\b/i,
    /\bh-?1b\s+(transfer|sponsorship)\s+(available|welcome|supported|offered)\b/i,
    /\boffers?\s+(visa\s+|h-?1b\s+)?sponsorship\b/i,
];

/** What the job description itself states about visa sponsorship. */
export function detectSponsorship(description: string | null | undefined): Sponsorship {
    const raw = description || "";
    // Most JDs never mention sponsorship; skip the regex work for them.
    if (!/sponsor/i.test(raw)) return "unknown";
    const text = raw.replace(/\s+/g, " ");
    if (NO_SPONSOR_RES.some(re => re.test(text))) return "not_offered";
    if (SPONSOR_RES.some(re => re.test(text))) return "offered";
    return "unknown";
}

// ── Freshness ────────────────────────────────────────────────

export function minutesSincePosted(postedAt: string | null | undefined, now: number = Date.now()): number | null {
    if (!postedAt) return null;
    const t = Date.parse(postedAt);
    if (Number.isNaN(t)) return null;
    return Math.max(0, Math.floor((now - t) / MINUTE_MS));
}

export const EARLY_APPLICANT_MINUTES = DAY_MINUTES;

/** Posted within 24h, and the timestamp is real (not a scrape-time default). */
export function isEarlyApplicant(job: JobLike, now: number = Date.now()): boolean {
    if (job.posted_at_estimated) return false;
    const m = minutesSincePosted(job.posted_at, now);
    return m !== null && m <= EARLY_APPLICANT_MINUTES;
}

// ═══════════════════════════════════════════════════════════════
// MATCH BREAKDOWN
// ═══════════════════════════════════════════════════════════════

export interface JobPreferences {
    desired_roles: string[];
    desired_locations: string[];
    work_models: WorkModel[];
    job_types: JobType[];
    min_salary: number | null;
    needs_sponsorship: boolean;
    alerts_enabled: boolean;
}

/** user_profiles columns holding JobPreferences (migration 20261209000000). */
export const PREFERENCE_COLUMNS =
    "desired_roles, desired_locations, work_models, job_types, min_salary, needs_sponsorship, alerts_enabled, preferences_updated_at";

export const EMPTY_PREFERENCES: JobPreferences = {
    desired_roles: [], desired_locations: [], work_models: [], job_types: [],
    min_salary: null, needs_sponsorship: false, alerts_enabled: true,
};

export function hasPreferences(p: JobPreferences | null | undefined): boolean {
    if (!p) return false;
    return p.desired_roles.length > 0 || p.desired_locations.length > 0 || p.work_models.length > 0 ||
        p.job_types.length > 0 || p.min_salary !== null || p.needs_sponsorship;
}

export type FitFactorKey = "skills" | "experience" | "seniority" | "domain" | "preferences";

export interface FitFactor {
    key: FitFactorKey;
    label: string;
    score: number;      // 0–100
    detail: string;
}

export type FitBand = "strong" | "good" | "fair" | "low";

export interface MatchBreakdown {
    overall: number;    // 0–100, weighted over the factors present
    band: FitBand;
    factors: FitFactor[];
}

export interface FitUser {
    experienceYears: number | null;
    seniority: string | null;
    domain: JobDomain | null;
    preferences: JobPreferences | null;
}

export interface FitSignals {
    skillOverlapRatio: number;
    matchedSkills: string[];
    skillGap: string[];
    jobDomain: JobDomain;
    workModel: WorkModel;
    jobType: JobType;
    sponsorship: Sponsorship;
}

export const FIT_WEIGHTS: Record<FitFactorKey, number> = {
    skills: 0.40,
    experience: 0.20,
    seniority: 0.15,
    domain: 0.15,
    preferences: 0.10,
};

const LEVEL_INDEX: Record<SeniorityLevel, number> = { intern: 0, entry: 1, mid: 2, senior: 3, lead: 4 };
const LEVEL_LABEL: Record<SeniorityLevel, string> = { intern: "Intern", entry: "Entry", mid: "Mid", senior: "Senior", lead: "Lead/Staff" };
const WORK_MODEL_LABEL: Record<WorkModel, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const fmtYears = (y: number) => `${Number.isInteger(y) ? y : y.toFixed(1)} yr${y === 1 ? "" : "s"}`;

function skillsFactor(s: FitSignals): FitFactor {
    const total = s.matchedSkills.length + s.skillGap.length;
    const detail = s.skillGap.length === 0 && s.matchedSkills.length > 0 && total > 0
        ? `${s.matchedSkills.length} of your skills appear in this JD`
        : total > 0
            ? `${s.matchedSkills.length} of ${total} listed skills`
            : "No specific skills found in this JD";
    return { key: "skills", label: "Skills", score: Math.round(clamp(s.skillOverlapRatio * 100)), detail };
}

function experienceFactor(user: FitUser, job: JobLike): FitFactor | null {
    const yrs = user.experienceYears;
    const min = typeof job.experience_min === "number" ? job.experience_min : null;
    const max = typeof job.experience_max === "number" ? job.experience_max : null;
    if (yrs === null || (min === null && max === null)) return null;

    const range = min !== null && max !== null ? `${min}–${max} yrs` : min !== null ? `${min}+ yrs` : `up to ${max} yrs`;
    if (min !== null && yrs < min) {
        const gap = min - yrs;
        return { key: "experience", label: "Experience", score: Math.round(clamp(100 - gap * 25)), detail: `Asks for ${range}; you have ${fmtYears(yrs)}` };
    }
    if (max !== null && yrs > max + 2) {
        const over = yrs - max - 2;
        return { key: "experience", label: "Experience", score: Math.round(clamp(90 - over * 10, 50)), detail: `You exceed the ${range} range` };
    }
    return { key: "experience", label: "Experience", score: 100, detail: `Fits the ${range} range` };
}

function seniorityFactor(user: FitUser, job: JobLike): FitFactor | null {
    const u = (user.seniority || "").toLowerCase() as SeniorityLevel;
    const j = inferSeniority(job);
    if (!(u in LEVEL_INDEX) || j === "unknown") return null;
    const diff = LEVEL_INDEX[j] - LEVEL_INDEX[u];
    const label = LEVEL_LABEL[j];
    if (diff === 0) return { key: "seniority", label: "Seniority", score: 100, detail: `${label} role matches your level` };
    if (diff > 0) {
        const score = diff === 1 ? 65 : diff === 2 ? 30 : 10;
        return { key: "seniority", label: "Seniority", score, detail: `${label} role, ${diff} level${diff > 1 ? "s" : ""} above you` };
    }
    const score = diff === -1 ? 80 : diff === -2 ? 50 : 30;
    return { key: "seniority", label: "Seniority", score, detail: `${label} role, below your level` };
}

function domainFactor(user: FitUser, s: FitSignals): FitFactor | null {
    if (!user.domain) return null;
    const jobLabel = JOB_DOMAIN_LABELS[s.jobDomain] || s.jobDomain;
    if (s.jobDomain === user.domain) return { key: "domain", label: "Field", score: 100, detail: `Same field: ${jobLabel}` };
    if (getRelatedDomains(user.domain).includes(s.jobDomain)) return { key: "domain", label: "Field", score: 70, detail: `Related field: ${jobLabel}` };
    return { key: "domain", label: "Field", score: 30, detail: `Different field: ${jobLabel}` };
}

function roleMatches(title: string, role: string): boolean {
    const t = title.toLowerCase();
    const r = role.toLowerCase().trim();
    if (!r) return false;
    if (t.includes(r)) return true;
    const words = r.split(/[^a-z0-9+#]+/).filter(w => w.length > 2);
    if (words.length === 0) return false;
    const hits = words.filter(w => t.includes(w)).length;
    return hits / words.length >= 0.6;
}

function preferencesFactor(user: FitUser, job: JobLike, s: FitSignals): FitFactor | null {
    const p = user.preferences;
    if (!p || !hasPreferences(p)) return null;

    let applicable = 0;
    let passed = 0;
    const misses: string[] = [];
    const check = (ok: boolean, miss: string) => {
        applicable++;
        if (ok) passed++; else misses.push(miss);
    };

    if (p.work_models.length > 0) {
        check(p.work_models.includes(s.workModel), `${WORK_MODEL_LABEL[s.workModel]} (you prefer ${p.work_models.map(m => WORK_MODEL_LABEL[m]).join("/")})`);
    }
    if (p.job_types.length > 0) {
        check(p.job_types.includes(s.jobType), `${s.jobType} role`);
    }
    if (p.min_salary !== null) {
        const top = job.salary_max ?? job.salary_min ?? null;
        if (top !== null) check(top >= p.min_salary, "Salary below your minimum");
    }
    if (p.desired_roles.length > 0) {
        check(p.desired_roles.some(r => roleMatches(job.title || "", r)), "Title differs from your target roles");
    }
    if (p.desired_locations.length > 0) {
        const loc = (job.location || "").toLowerCase();
        const remoteOk = s.workModel === "remote" && (p.work_models.length === 0 || p.work_models.includes("remote"));
        check(remoteOk || p.desired_locations.some(l => loc.includes(l.toLowerCase())), "Outside your preferred locations");
    }
    if (p.needs_sponsorship) {
        check(s.sponsorship !== "not_offered", "JD says no visa sponsorship");
    }

    if (applicable === 0) return null;
    const score = Math.round((passed / applicable) * 100);
    const detail = misses.length === 0 ? "Meets all your job preferences" : misses.slice(0, 2).join("; ");
    return { key: "preferences", label: "Preferences", score, detail };
}

export function fitBand(overall: number): FitBand {
    if (overall >= 80) return "strong";
    if (overall >= 65) return "good";
    if (overall >= 45) return "fair";
    return "low";
}

export function computeMatchBreakdown(user: FitUser, job: JobLike, signals: FitSignals): MatchBreakdown {
    const factors = [
        skillsFactor(signals),
        experienceFactor(user, job),
        seniorityFactor(user, job),
        domainFactor(user, signals),
        preferencesFactor(user, job, signals),
    ].filter((f): f is FitFactor => f !== null);

    const weightSum = factors.reduce((a, f) => a + FIT_WEIGHTS[f.key], 0);
    const overall = weightSum > 0
        ? Math.round(factors.reduce((a, f) => a + f.score * FIT_WEIGHTS[f.key], 0) / weightSum)
        : 0;
    return { overall, band: fitBand(overall), factors };
}

// ═══════════════════════════════════════════════════════════════
// LISTING QUALITY
// ═══════════════════════════════════════════════════════════════

export const STALE_AFTER_DAYS = 60;

// Fee demands, pay-per-day bait and chat-app recruiting are the
// common shapes of fake postings on Indian and US boards.
// Patterns run on lower-cased text, each behind a substring gate: this
// check runs on every job in the pool (up to ~8k), and running all the
// regexes over every JD cost ~0.6s per feed request.
const SCAM_RULES: { gate: string[]; re: RegExp }[] = [
    { gate: ["fee", "deposit", "charge"], re: /\b(registration|joining|processing|training|security|application)\s+(fee|deposit|charges?)\b/ },
    { gate: ["pay"], re: /\bpay\s+(a\s+|the\s+)?(refundable\s+)?(fee|deposit)\b/ },
    { gate: ["earn"], re: /\bearn\s+(up\s+to\s+)?(rs\.?|₹|\$|inr)?\s?\d[\d,]*\s*(\/-)?\s*(per|a|every)\s+(day|week)\b/ },
    { gate: ["whatsapp", "whats app"], re: /\bwhats\s?app\s+(me|us|your\s+(cv|resume))\b/ },
    { gate: ["guaranteed"], re: /\bguaranteed\s+(job|placement|income|selection)\b/ },
    { gate: ["no interview"], re: /\bno\s+interview\s+(required|needed)\b/ },
    { gate: ["copy"], re: /\bcopy[\s-]paste\s+(job|work)\b/ },
];

export interface QualityReport<T> {
    kept: T[];
    removed: { duplicates: number; stale: number; suspicious: number };
}

export function isStale(job: JobLike, now: number = Date.now()): boolean {
    if (job.is_active === false) return true;
    if (job.expired_at) {
        const t = Date.parse(job.expired_at);
        if (!Number.isNaN(t) && t < now) return true;
    }
    const m = minutesSincePosted(job.posted_at, now);
    return m !== null && m > STALE_AFTER_DAYS * DAY_MINUTES;
}

export function isSuspicious(job: JobLike): boolean {
    if (!(job.title || "").trim() || !(job.company || "").trim()) return true;
    if (!/^https?:\/\//i.test(job.job_url || "")) return true;
    // Employer-owned ATS feeds are first-party postings; scams come from boards.
    if (FIRST_PARTY_SOURCES.has((job.source || "").toLowerCase())) return false;
    // Bait ("earn ₹5000/day", "registration fee") sits up front in fake posts.
    const text = `${job.title || ""}\n${(job.description || "").slice(0, SCAM_SCAN_CHARS)}`.toLowerCase();
    return SCAM_RULES.some(({ gate, re }) => gate.some(g => text.includes(g)) && re.test(text));
}

const FIRST_PARTY_SOURCES = new Set(["greenhouse", "lever", "ashby"]);
const SCAM_SCAN_CHARS = 2500;

// The feed re-scores the same DB jobs on every request, so per-listing
// results that depend only on the job are memoised. The key includes title,
// location and description length, so an edited listing is recomputed.
// Bounded; oldest entries are evicted first.
const JOB_CACHE_MAX = 50_000;

function jobCacheKey(job: JobLike): string | null {
    const id = job.id || job.job_url;
    if (!id) return null;
    return `${id}|${job.title || ""}|${job.location || ""}|${job.employment_type || ""}|${(job.description || "").length}`;
}

function memoByJob<V>(compute: (job: JobLike) => V): (job: JobLike) => V {
    const cache = new Map<string, V>();
    return (job: JobLike) => {
        const key = jobCacheKey(job);
        if (key === null) return compute(job);
        const hit = cache.get(key);
        if (hit !== undefined) return hit;
        const value = compute(job);
        cache.set(key, value);
        if (cache.size > JOB_CACHE_MAX) {
            const oldest = cache.keys().next().value;
            if (oldest !== undefined) cache.delete(oldest);
        }
        return value;
    };
}

const isSuspiciousCached = memoByJob(isSuspicious);

export interface JobAttributes {
    workModel: WorkModel;
    jobType: JobType;
    sponsorship: Sponsorship;
}

/** Work model, job type and sponsorship for a listing (memoised per listing). */
export const getJobAttributes: (job: JobLike) => JobAttributes = memoByJob(job => ({
    workModel: deriveWorkModel(job),
    jobType: normalizeJobType(job),
    sponsorship: detectSponsorship(job.description),
}));

// Legal-form suffixes only; words like "Technologies" distinguish real companies.
const COMPANY_SUFFIX_RE = /\b(private|pvt|limited|ltd|inc|llc|llp|corp|corporation|co)\b/g;

function dedupeKey(job: JobLike): string {
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    const company = norm(job.company || "").replace(COMPANY_SUFFIX_RE, "").replace(/\s+/g, " ").trim();
    const title = norm((job.title || "").replace(/\([^)]*\)/g, "").replace(/\b(req|job id|ref)\b.*$/i, ""));
    const place = norm(job.city || job.location || "");
    return `${company}|${title}|${place}`;
}

function isBetterCopy(a: JobLike, b: JobLike): boolean {
    const ta = Date.parse(a.posted_at || "") || 0;
    const tb = Date.parse(b.posted_at || "") || 0;
    if (ta !== tb) return ta > tb;
    return (a.description || "").length > (b.description || "").length;
}

/** Remove stale, suspicious and duplicate (repost / multi-source) listings. Order is preserved. */
export function assessListingQuality<T extends JobLike>(jobs: T[], now: number = Date.now()): QualityReport<T> {
    const removed = { duplicates: 0, stale: 0, suspicious: 0 };
    const kept: T[] = [];
    const indexByKey = new Map<string, number>();

    for (const job of jobs) {
        if (isStale(job, now)) { removed.stale++; continue; }
        if (isSuspiciousCached(job)) { removed.suspicious++; continue; }
        const key = dedupeKey(job);
        const existing = indexByKey.get(key);
        if (existing === undefined) {
            indexByKey.set(key, kept.length);
            kept.push(job);
            continue;
        }
        removed.duplicates++;
        if (isBetterCopy(job, kept[existing])) kept[existing] = job;
    }
    return { kept, removed };
}

// ═══════════════════════════════════════════════════════════════
// FEED FILTERS & SORTING
// ═══════════════════════════════════════════════════════════════

export interface FeedFilters {
    workModels: WorkModel[];
    jobTypes: JobType[];
    seniority: SeniorityLevel[];
    postedWithinDays: number | null;
    minSalary: number | null;
    sponsorshipOnly: boolean;
    sort: FeedSort;
}

export const POSTED_WITHIN_OPTIONS = [1, 3, 7, 14, 30] as const;

function csvOf<T extends string>(value: unknown, allowed: readonly T[]): T[] {
    if (typeof value !== "string" || !value.trim()) return [];
    const set = new Set<T>();
    for (const part of value.split(",")) {
        const v = part.trim().toLowerCase();
        if ((allowed as readonly string[]).includes(v)) set.add(v as T);
    }
    return [...set];
}

function positiveInt(value: unknown, max: number): number | null {
    if (value === undefined || value === null || value === "") return null;
    const n = typeof value === "number" ? value : Number(String(value).trim());
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.min(Math.floor(n), max);
}

export function parseFeedFilters(query: Record<string, unknown>): FeedFilters {
    const posted = positiveInt(query.posted_within, 30);
    const sortRaw = typeof query.sort === "string" ? query.sort.toLowerCase() : "";
    const sponsorship = typeof query.sponsorship === "string" && /^(1|true|yes)$/i.test(query.sponsorship);
    return {
        workModels: csvOf(query.work_model, WORK_MODELS),
        jobTypes: csvOf(query.job_type, JOB_TYPES),
        seniority: csvOf(query.seniority, SENIORITY_LEVELS),
        postedWithinDays: posted !== null && (POSTED_WITHIN_OPTIONS as readonly number[]).includes(posted) ? posted : null,
        minSalary: positiveInt(query.min_salary, 100_000_000),
        sponsorshipOnly: sponsorship,
        sort: (FEED_SORTS as readonly string[]).includes(sortRaw) ? (sortRaw as FeedSort) : "recommended",
    };
}

export function hasActiveFilters(f: FeedFilters): boolean {
    return f.workModels.length > 0 || f.jobTypes.length > 0 || f.seniority.length > 0 ||
        f.postedWithinDays !== null || f.minSalary !== null || f.sponsorshipOnly;
}

/** A job row after enrichment — the fields filters and sorts read. */
export interface EnrichedJobLike extends JobLike {
    work_model?: WorkModel;
    job_type?: JobType;
    sponsorship?: Sponsorship;
    match_breakdown?: MatchBreakdown | null;
}

/**
 * Hard filters chosen in the UI. Two deliberate leniencies:
 *  - a salary filter keeps jobs with no listed salary (most Indian listings
 *    omit it; dropping them would empty the feed). Known-lower ones go.
 *  - unknown seniority is dropped only when a seniority filter is set.
 */
export function applyFeedFilters<T extends EnrichedJobLike>(jobs: T[], f: FeedFilters, now: number = Date.now()): T[] {
    if (!hasActiveFilters(f)) return jobs;
    return jobs.filter(job => {
        const wm = job.work_model ?? deriveWorkModel(job);
        if (f.workModels.length > 0 && !f.workModels.includes(wm)) return false;

        const jt = job.job_type ?? normalizeJobType(job);
        if (f.jobTypes.length > 0 && !f.jobTypes.includes(jt)) return false;

        if (f.seniority.length > 0) {
            const lvl = inferSeniority(job);
            if (lvl === "unknown" || !f.seniority.includes(lvl)) return false;
        }

        if (f.postedWithinDays !== null) {
            if (job.posted_at_estimated) return false;
            const m = minutesSincePosted(job.posted_at, now);
            if (m === null || m > f.postedWithinDays * DAY_MINUTES) return false;
        }

        if (f.minSalary !== null) {
            const top = job.salary_max ?? job.salary_min ?? null;
            if (top !== null && top < f.minSalary) return false;
        }

        if (f.sponsorshipOnly) {
            const sp = job.sponsorship ?? detectSponsorship(job.description);
            if (sp !== "offered") return false;
        }
        return true;
    });
}

/** "recommended" keeps the ranker's order; the others re-sort a copy. */
export function sortJobs<T extends EnrichedJobLike>(jobs: T[], sort: FeedSort): T[] {
    if (sort === "recommended") return jobs;
    const copy = [...jobs];
    if (sort === "recent") {
        const ts = (j: T) => Date.parse(j.posted_at || "") || 0;
        copy.sort((a, b) => ts(b) - ts(a));
    } else if (sort === "salary") {
        const pay = (j: T) => j.salary_max ?? j.salary_min ?? -1;
        copy.sort((a, b) => pay(b) - pay(a));
    } else if (sort === "match") {
        const fit = (j: T) => j.match_breakdown?.overall ?? -1;
        copy.sort((a, b) => fit(b) - fit(a));
    }
    return copy;
}

// ═══════════════════════════════════════════════════════════════
// REQUEST VALIDATION
// ═══════════════════════════════════════════════════════════════

function cleanStringList(value: unknown, maxItems: number, maxLen: number): string[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of value) {
        if (typeof v !== "string") continue;
        const s = v.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, maxLen);
        const k = s.toLowerCase();
        if (s.length < 2 || seen.has(k)) continue;
        seen.add(k);
        out.push(s);
        if (out.length >= maxItems) break;
    }
    return out;
}

function enumList<T extends string>(value: unknown, allowed: readonly T[]): T[] {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((v): v is T => typeof v === "string" && (allowed as readonly string[]).includes(v)))];
}

/** Validate a PUT /api/job-preferences body. Unknown keys are ignored. */
export function normalizePreferences(body: unknown): JobPreferences {
    const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    const minSalary = positiveInt(b.min_salary, 100_000_000);
    return {
        desired_roles: cleanStringList(b.desired_roles, 5, 80),
        desired_locations: cleanStringList(b.desired_locations, 5, 80),
        work_models: enumList(b.work_models, WORK_MODELS),
        job_types: enumList(b.job_types, JOB_TYPES),
        min_salary: minSalary,
        needs_sponsorship: b.needs_sponsorship === true,
        alerts_enabled: b.alerts_enabled !== false,
    };
}

/** Coerce a stored user_profiles row (nullable columns) into preferences. */
export function preferencesFromRow(row: Record<string, unknown> | null | undefined): JobPreferences {
    if (!row) return { ...EMPTY_PREFERENCES };
    return normalizePreferences({
        desired_roles: row.desired_roles ?? [],
        desired_locations: row.desired_locations ?? [],
        work_models: row.work_models ?? [],
        job_types: row.job_types ?? [],
        min_salary: row.min_salary ?? null,
        needs_sponsorship: row.needs_sponsorship === true,
        alerts_enabled: row.alerts_enabled !== false,
    });
}

/** Job facts stored with feedback so Liked/Applied lists render without the feed. Never user data. */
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

export type FeedbackInput =
    | { ok: true; job_id: string; action: FeedbackAction; reason: DislikeReason | null; job_snapshot: JobSnapshot | null }
    | { ok: false; error: string };

// Feed ids are UUIDs or `mcp_<base64 prefix>`, so allow the base64 alphabet.
const JOB_ID_RE = /^[A-Za-z0-9_\-:.=+/]{1,200}$/;

export function isValidJobId(id: unknown): id is string {
    return typeof id === "string" && JOB_ID_RE.test(id);
}

function finiteOrNull(v: unknown): number | null {
    return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function normalizeSnapshot(value: unknown): JobSnapshot | null {
    if (!value || typeof value !== "object") return null;
    const v = value as Record<string, unknown>;
    const str = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
    const url = str(v.job_url, 2000);
    const title = str(v.title, 200);
    const company = str(v.company, 200);
    if (!title || !company || !/^https?:\/\//i.test(url)) return null;
    const posted = str(v.posted_at, 40);
    const match = finiteOrNull(v.match);
    return {
        title,
        company,
        location: str(v.location, 200),
        job_url: url,
        salary_min: finiteOrNull(v.salary_min),
        salary_max: finiteOrNull(v.salary_max),
        posted_at: posted && !Number.isNaN(Date.parse(posted)) ? posted : null,
        work_model: (WORK_MODELS as readonly string[]).includes(v.work_model as string) ? (v.work_model as WorkModel) : null,
        match: match === null ? null : clamp(Math.round(match)),
    };
}

/** Validate a PUT /api/job-feedback body. */
export function normalizeFeedback(body: unknown): FeedbackInput {
    const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    if (!isValidJobId(b.job_id)) return { ok: false, error: "Invalid job_id" };
    if (!(FEEDBACK_ACTIONS as readonly string[]).includes(b.action as string)) {
        return { ok: false, error: `action must be one of ${FEEDBACK_ACTIONS.join(", ")}` };
    }
    const action = b.action as FeedbackAction;
    const reason = action === "dislike" && (DISLIKE_REASONS as readonly string[]).includes(b.reason as string)
        ? (b.reason as DislikeReason)
        : null;
    return { ok: true, job_id: b.job_id, action, reason, job_snapshot: normalizeSnapshot(b.job) };
}
