import { describe, it, expect } from "vitest";
import {
  extractJobSections, formatPostedAgo, formatExperience, appendFilterParams,
  countActiveFilters, toSnapshot, EMPTY_FILTERS,
} from "./jobFeed";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

describe("extractJobSections", () => {
  it("splits a plain-text JD into sections", () => {
    const jd = [
      "Acme is hiring a backend engineer to scale payments.",
      "Responsibilities:",
      "• Design REST APIs",
      "- Own on-call for the payments service",
      "Requirements",
      "1. 3+ years of Node.js",
      "Preferred Qualifications:",
      "* Kafka experience",
      "Benefits",
      "Health insurance",
    ].join("\n");
    const s = extractJobSections(jd);
    expect(s.summary).toBe("Acme is hiring a backend engineer to scale payments.");
    expect(s.responsibilities).toEqual(["Design REST APIs", "Own on-call for the payments service"]);
    expect(s.qualifications).toEqual(["3+ years of Node.js"]);
    expect(s.preferred).toEqual(["Kafka experience"]);
    expect(s.benefits).toEqual(["Health insurance"]);
  });

  it("handles HTML descriptions and inline headings, returning plain text", () => {
    const html = "<p>Intro <b>text</b>.</p><h3>What you'll do</h3><ul><li>Ship features</li><li>Review code</li></ul><p>Requirements: TypeScript</p><script>x()</script>";
    const s = extractJobSections(html);
    expect(s.summary).toBe("Intro text.");
    expect(s.responsibilities).toEqual(["Ship features", "Review code"]);
    expect(s.qualifications[0]).toBe("TypeScript");
    expect(JSON.stringify(s)).not.toContain("<");
  });

  it("falls back to the whole text as the summary", () => {
    expect(extractJobSections("Just one paragraph.").summary).toBe("Just one paragraph.");
    expect(extractJobSections(null).summary).toBe("");
  });
});

describe("formatters", () => {
  it("formats posted time at minute granularity", () => {
    expect(formatPostedAgo(minsAgo(0), NOW)).toBe("just now");
    expect(formatPostedAgo(minsAgo(12), NOW)).toBe("12 minutes ago");
    expect(formatPostedAgo(minsAgo(60), NOW)).toBe("1 hour ago");
    expect(formatPostedAgo(minsAgo(60 * 24 * 3), NOW)).toBe("3 days ago");
    expect(formatPostedAgo(undefined, NOW)).toBe("Date unknown");
  });

  it("formats experience ranges", () => {
    expect(formatExperience(2, 5)).toBe("2–5 yrs exp");
    expect(formatExperience(4, null)).toBe("4+ yrs exp");
    expect(formatExperience(null, 3)).toBe("Up to 3 yrs exp");
    expect(formatExperience(null, null)).toBeNull();
  });
});

describe("filter params", () => {
  it("serialises only active filters", () => {
    const p = new URLSearchParams();
    appendFilterParams(p, EMPTY_FILTERS);
    expect(p.toString()).toBe("");

    const f = { ...EMPTY_FILTERS, workModels: ["remote", "hybrid"] as const, postedWithin: "3" as const, minSalary: "1200000.7", sponsorshipOnly: true, sort: "recent" as const };
    appendFilterParams(p, { ...f, workModels: [...f.workModels] });
    expect(Object.fromEntries(p)).toEqual({
      work_model: "remote,hybrid", posted_within: "3", min_salary: "1200000", sponsorship: "1", sort: "recent",
    });
    expect(countActiveFilters({ ...f, workModels: [...f.workModels] })).toBe(5);
  });

  it("ignores a non-numeric salary", () => {
    const p = new URLSearchParams();
    appendFilterParams(p, { ...EMPTY_FILTERS, minSalary: "lots" });
    expect(p.has("min_salary")).toBe(false);
  });
});

describe("toSnapshot", () => {
  it("keeps only public job facts", () => {
    expect(toSnapshot({
      title: "SRE", company: "Acme", job_url: "https://x.example/1", location: "Remote",
      work_model: "remote", match_breakdown: { overall: 81, band: "strong", factors: [] },
    })).toEqual({
      title: "SRE", company: "Acme", location: "Remote", job_url: "https://x.example/1",
      salary_min: null, salary_max: null, posted_at: null, work_model: "remote", match: 81,
    });
  });
});
