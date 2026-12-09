import { describe, it, expect } from "vitest";
import {
    deriveWorkModel, normalizeJobType, inferSeniority, detectSponsorship,
    minutesSincePosted, isEarlyApplicant,
    computeMatchBreakdown, assessListingQuality, parseFeedFilters,
    applyFeedFilters, sortJobs, normalizePreferences, normalizeFeedback,
    preferencesFromRow, getJobAttributes, EMPTY_PREFERENCES, type FitSignals, type FitUser,
} from "../services/jobInsights.js";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
const daysAgo = (d: number) => minsAgo(d * 24 * 60);

const baseJob = {
    id: "j1",
    title: "Backend Engineer",
    company: "Acme",
    location: "Hyderabad, India",
    job_url: "https://jobs.example.com/1",
    description: "Build APIs.",
    posted_at: daysAgo(2),
};

describe("deriveWorkModel", () => {
    it("reads hybrid from the flag, location or title", () => {
        expect(deriveWorkModel({ ...baseJob, is_hybrid: true })).toBe("hybrid");
        expect(deriveWorkModel({ ...baseJob, location: "Bengaluru (Hybrid)" })).toBe("hybrid");
    });
    it("reads remote from the location", () => {
        expect(deriveWorkModel({ ...baseJob, location: "Remote - India" })).toBe("remote");
    });
    it("only trusts explicit remote phrasing in the description", () => {
        expect(deriveWorkModel({ ...baseJob, description: "We use remote collaboration tools." })).toBe("onsite");
        expect(deriveWorkModel({ ...baseJob, description: "This is a fully remote role." })).toBe("remote");
        expect(deriveWorkModel({ ...baseJob, description: "Expect 3 days a week in the office." })).toBe("hybrid");
    });
});

describe("normalizeJobType / inferSeniority", () => {
    it("normalizes employment types from the raw field and title", () => {
        expect(normalizeJobType({ employment_type: "FULL_TIME" })).toBe("full-time");
        expect(normalizeJobType({ employment_type: "Contractor" })).toBe("contract");
        expect(normalizeJobType({ title: "Software Engineering Intern" })).toBe("internship");
        expect(normalizeJobType({ employment_type: "part_time" })).toBe("part-time");
    });
    it("prefers stored seniority, then title, then experience", () => {
        expect(inferSeniority({ seniority_level: "mid", title: "Senior X" })).toBe("mid");
        expect(inferSeniority({ seniority_level: "unknown", title: "Staff Engineer" })).toBe("lead");
        expect(inferSeniority({ title: "Sr. Data Analyst" })).toBe("senior");
        expect(inferSeniority({ title: "Engineer", experience_min: 3 })).toBe("mid");
        expect(inferSeniority({ title: "Engineer" })).toBe("unknown");
    });
});

describe("detectSponsorship", () => {
    it("detects explicit offers", () => {
        expect(detectSponsorship("Visa sponsorship is available for this role.")).toBe("offered");
        expect(detectSponsorship("We will sponsor H1B for the right candidate.")).toBe("offered");
    });
    it("detects refusals, even when they contain positive-looking words", () => {
        expect(detectSponsorship("We are unable to sponsor visas.")).toBe("not_offered");
        expect(detectSponsorship("We cannot provide visa sponsorship at this time.")).toBe("not_offered");
        expect(detectSponsorship("Must be authorized to work without sponsorship.")).toBe("not_offered");
        expect(detectSponsorship("No visa sponsorship.")).toBe("not_offered");
    });
    it("returns unknown when the JD is silent", () => {
        expect(detectSponsorship("Great team, great snacks.")).toBe("unknown");
        expect(detectSponsorship("")).toBe("unknown");
    });
});

describe("getJobAttributes", () => {
    it("returns attributes and recomputes when the listing changes", () => {
        const job = { ...baseJob, id: "cache-1", location: "Remote", description: "Visa sponsorship is available." };
        expect(getJobAttributes(job)).toEqual({ workModel: "remote", jobType: "full-time", sponsorship: "offered" });
        const edited = { ...job, location: "Pune (Hybrid)", description: "We are unable to sponsor visas." };
        expect(getJobAttributes(edited)).toEqual({ workModel: "hybrid", jobType: "full-time", sponsorship: "not_offered" });
    });
});

describe("freshness", () => {
    it("computes minutes since posting and early-applicant status", () => {
        expect(minutesSincePosted(minsAgo(12), NOW)).toBe(12);
        expect(minutesSincePosted("not a date", NOW)).toBeNull();
        expect(isEarlyApplicant({ posted_at: minsAgo(90) }, NOW)).toBe(true);
        expect(isEarlyApplicant({ posted_at: daysAgo(3) }, NOW)).toBe(false);
    });
    it("never flags a scrape-time default timestamp as early", () => {
        expect(isEarlyApplicant({ posted_at: minsAgo(1), posted_at_estimated: true }, NOW)).toBe(false);
    });
});

describe("computeMatchBreakdown", () => {
    const signals: FitSignals = {
        skillOverlapRatio: 0.75, matchedSkills: ["Node.js", "SQL", "AWS"], skillGap: ["Kafka"],
        jobDomain: "backend", workModel: "remote", jobType: "full-time", sponsorship: "unknown",
    };
    const user: FitUser = { experienceYears: 3, seniority: "mid", domain: "backend", preferences: null };

    it("scores each factor and weights the overall", () => {
        const b = computeMatchBreakdown(user, { ...baseJob, experience_min: 2, experience_max: 5, seniority_level: "mid" }, signals);
        const byKey = Object.fromEntries(b.factors.map(f => [f.key, f]));
        expect(byKey.skills.score).toBe(75);
        expect(byKey.skills.detail).toBe("3 of 4 listed skills");
        expect(byKey.experience.score).toBe(100);
        expect(byKey.seniority.score).toBe(100);
        expect(byKey.domain.score).toBe(100);
        expect(byKey.preferences).toBeUndefined();
        // (75*.4 + 100*.2 + 100*.15 + 100*.15) / .9 = 88.9
        expect(b.overall).toBe(89);
        expect(b.band).toBe("strong");
    });

    it("omits factors it has no data for instead of guessing", () => {
        const b = computeMatchBreakdown({ ...user, experienceYears: null, domain: null }, { ...baseJob, title: "Engineer" }, signals);
        expect(b.factors.map(f => f.key)).toEqual(["skills"]);
        expect(b.overall).toBe(75);
    });

    it("penalises an experience shortfall and an over-level role", () => {
        const b = computeMatchBreakdown(user, { ...baseJob, experience_min: 6, seniority_level: "lead" }, signals);
        const byKey = Object.fromEntries(b.factors.map(f => [f.key, f]));
        expect(byKey.experience.score).toBe(25);
        expect(byKey.experience.detail).toBe("Asks for 6+ yrs; you have 3 yrs");
        expect(byKey.seniority.score).toBe(30);
    });

    it("scores preferences and explains the misses", () => {
        const prefs = { ...EMPTY_PREFERENCES, work_models: ["hybrid" as const], min_salary: 2_000_000 };
        const b = computeMatchBreakdown({ ...user, preferences: prefs }, { ...baseJob, salary_max: 2_500_000 }, signals);
        const pref = b.factors.find(f => f.key === "preferences")!;
        expect(pref.score).toBe(50);
        expect(pref.detail).toContain("Remote (you prefer Hybrid)");
    });
});

describe("assessListingQuality", () => {
    it("drops stale, inactive and expired listings", () => {
        const r = assessListingQuality([
            { ...baseJob, id: "old", posted_at: daysAgo(90) },
            { ...baseJob, id: "inactive", is_active: false, title: "A" },
            { ...baseJob, id: "expired", expired_at: daysAgo(1), title: "B" },
            { ...baseJob, id: "ok" },
        ], NOW);
        expect(r.kept.map(j => j.id)).toEqual(["ok"]);
        expect(r.removed.stale).toBe(3);
    });

    it("drops suspicious listings", () => {
        const r = assessListingQuality([
            { ...baseJob, id: "fee", description: "Pay a registration fee of Rs 500 to start." },
            { ...baseJob, id: "earn", title: "Earn ₹5000 per day from home" },
            { ...baseJob, id: "nourl", job_url: "javascript:alert(1)", title: "C" },
            { ...baseJob, id: "nocompany", company: " ", title: "D" },
            { ...baseJob, id: "ok" },
        ], NOW);
        expect(r.kept.map(j => j.id)).toEqual(["ok"]);
        expect(r.removed.suspicious).toBe(4);
    });

    it("collapses reposts across sources, keeping the newest copy in place", () => {
        const r = assessListingQuality([
            { ...baseJob, id: "a", company: "Acme Pvt Ltd", posted_at: daysAgo(5) },
            { ...baseJob, id: "other", title: "Frontend Engineer" },
            { ...baseJob, id: "b", company: "ACME", title: "Backend Engineer (R-1234)", posted_at: daysAgo(1) },
        ], NOW);
        expect(r.kept.map(j => j.id)).toEqual(["b", "other"]);
        expect(r.removed.duplicates).toBe(1);
    });

    it("keeps the same role in different cities", () => {
        const r = assessListingQuality([
            { ...baseJob, id: "hyd" },
            { ...baseJob, id: "blr", location: "Bengaluru, India" },
        ], NOW);
        expect(r.kept).toHaveLength(2);
    });
});

describe("feed filters", () => {
    it("parses and whitelists query params", () => {
        const f = parseFeedFilters({
            work_model: "remote,hybrid,moon", job_type: "contract", seniority: "entry",
            posted_within: "3", min_salary: "1200000", sponsorship: "true", sort: "recent",
        });
        expect(f).toEqual({
            workModels: ["remote", "hybrid"], jobTypes: ["contract"], seniority: ["entry"],
            postedWithinDays: 3, minSalary: 1_200_000, sponsorshipOnly: true, sort: "recent",
        });
        const d = parseFeedFilters({ posted_within: "5", min_salary: "-1", sort: "DROP TABLE" });
        expect(d.postedWithinDays).toBeNull();
        expect(d.minSalary).toBeNull();
        expect(d.sort).toBe("recommended");
    });

    const jobs = [
        { ...baseJob, id: "remote-new", location: "Remote", posted_at: minsAgo(60), salary_max: 3_000_000 },
        { ...baseJob, id: "onsite-old", posted_at: daysAgo(10), salary_max: 900_000 },
        { ...baseJob, id: "hybrid-nosalary", location: "Pune (Hybrid)", posted_at: daysAgo(2) },
        { ...baseJob, id: "sponsor", location: "Remote", description: "Visa sponsorship is available.", posted_at: daysAgo(1) },
    ];

    it("applies work model, recency, salary and sponsorship filters", () => {
        const f = parseFeedFilters({ work_model: "remote" });
        expect(applyFeedFilters(jobs, f, NOW).map(j => j.id)).toEqual(["remote-new", "sponsor"]);
        expect(applyFeedFilters(jobs, parseFeedFilters({ posted_within: "3" }), NOW).map(j => j.id))
            .toEqual(["remote-new", "hybrid-nosalary", "sponsor"]);
        // Unknown salaries are kept; known-lower ones go.
        expect(applyFeedFilters(jobs, parseFeedFilters({ min_salary: "1000000" }), NOW).map(j => j.id))
            .toEqual(["remote-new", "hybrid-nosalary", "sponsor"]);
        expect(applyFeedFilters(jobs, parseFeedFilters({ sponsorship: "1" }), NOW).map(j => j.id)).toEqual(["sponsor"]);
    });

    it("excludes estimated timestamps from a recency filter", () => {
        const est = [{ ...baseJob, posted_at: minsAgo(5), posted_at_estimated: true }];
        expect(applyFeedFilters(est, parseFeedFilters({ posted_within: "1" }), NOW)).toHaveLength(0);
    });

    it("sorts by recency and salary without mutating the input", () => {
        const recent = sortJobs(jobs, "recent").map(j => j.id);
        expect(recent).toEqual(["remote-new", "sponsor", "hybrid-nosalary", "onsite-old"]);
        expect(sortJobs(jobs, "salary")[0].id).toBe("remote-new");
        expect(jobs[0].id).toBe("remote-new");
        expect(sortJobs(jobs, "recommended")).toBe(jobs);
    });
});

describe("request validation", () => {
    it("normalizes preferences and drops junk", () => {
        const p = normalizePreferences({
            desired_roles: ["Data Scientist", "data scientist", "<script>", 42, "ML Engineer"],
            work_models: ["remote", "space"], job_types: ["full-time"],
            min_salary: "1500000", needs_sponsorship: "yes", alerts_enabled: false, user_id: "attacker",
        });
        expect(p).toEqual({
            desired_roles: ["Data Scientist", "script", "ML Engineer"],
            desired_locations: [], work_models: ["remote"], job_types: ["full-time"],
            min_salary: 1_500_000, needs_sponsorship: false, alerts_enabled: false,
        });
        expect(Object.keys(p)).not.toContain("user_id");
    });

    it("coerces a stored row with nulls", () => {
        expect(preferencesFromRow({ work_models: null, min_salary: null, alerts_enabled: null })).toEqual(EMPTY_PREFERENCES);
    });

    it("validates feedback bodies", () => {
        expect(normalizeFeedback({ job_id: "", action: "like" }).ok).toBe(false);
        expect(normalizeFeedback({ job_id: "abc", action: "delete-all" }).ok).toBe(false);

        const ok = normalizeFeedback({
            job_id: "mcp_aHR0cHM6Ly9+/=", action: "dislike", reason: "too_senior",
            job: { title: "SRE", company: "Acme", job_url: "https://x.example/1", match: 140, posted_at: "nope" },
        });
        expect(ok).toEqual({
            ok: true, job_id: "mcp_aHR0cHM6Ly9+/=", action: "dislike", reason: "too_senior",
            job_snapshot: {
                title: "SRE", company: "Acme", location: "", job_url: "https://x.example/1",
                salary_min: null, salary_max: null, posted_at: null, work_model: null, match: 100,
            },
        });
    });

    it("drops a reason on non-dislike actions and rejects unsafe snapshot URLs", () => {
        const r = normalizeFeedback({ job_id: "a1", action: "like", reason: "too_senior", job: { title: "X", company: "Y", job_url: "javascript:1" } });
        expect(r).toMatchObject({ ok: true, reason: null, job_snapshot: null });
    });
});
