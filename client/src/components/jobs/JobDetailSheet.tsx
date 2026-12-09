import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bot, BookmarkPlus, Building2, Check, CheckCircle2, Clock, ExternalLink, FileText, Heart, MapPin, Minus,
  MessageSquare, Briefcase, Sparkles, Users, Wallet, EyeOff, GraduationCap, Shield, ChevronDown,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Chip, CompanyMark, FitTile } from "@/components/jobs/JobBits";
import {
  type FeedJob, type FeedbackAction, type DislikeReason,
  extractJobSections, formatPostedAgo, formatExperience, fitTone,
  WORK_MODEL_LABELS, JOB_TYPE_LABELS, FIT_BAND_LABELS, DISLIKE_REASON_LABELS,
} from "@/lib/jobFeed";

interface Props {
  job: FeedJob | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  feedback: FeedbackAction | null;
  formatSalary: (min: number | null, max: number | null) => string;
  onApplyClick: (job: FeedJob) => void;
  onSave: (job: FeedJob) => void;
  onToggleLike: (job: FeedJob) => void;
  onDislike: (job: FeedJob, reason: DislikeReason) => void;
  onMarkApplied: (job: FeedJob) => void;
}

const H3 = "text-base font-bold text-foreground";
const H4 = "text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2";

function SectionList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mb-5">
      <h4 className={H4}>{title}</h4>
      <ul className="list-disc pl-5 space-y-1.5 marker:text-blue-400">
        {items.map((item, i) => (
          <li key={i} className="text-sm text-slate-700 leading-relaxed">{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function JobDetailSheet({
  job, open, onOpenChange, feedback, formatSalary, onApplyClick, onSave, onToggleLike, onDislike, onMarkApplied,
}: Props) {
  const navigate = useNavigate();
  const sections = useMemo(() => extractJobSections(job?.description), [job?.description]);

  if (!job) return null;

  const breakdown = job.match_breakdown;
  const experience = formatExperience(job.experience_min, job.experience_max);
  const salary = formatSalary(job.salary_min, job.salary_max);
  const matched = job.matched_skills || [];
  const missing = job.skill_gap || [];
  const hasSections = sections.responsibilities.length + sections.qualifications.length + sections.preferred.length + sections.benefits.length > 0;
  const liked = feedback === "like";
  const applied = feedback === "applied";

  const go = (path: string, state?: unknown) => { onOpenChange(false); navigate(path, state ? { state } : undefined); };
  const q = (s: string) => encodeURIComponent(s);

  const fitPrompt = () => {
    const parts = [`Explain my fit for the ${job.title} role at ${job.company}.`];
    if (breakdown) parts.push(`My fit score is ${breakdown.overall}% (${breakdown.factors.map(f => `${f.label} ${f.score}%: ${f.detail}`).join("; ")}).`);
    if (matched.length) parts.push(`Matching skills: ${matched.slice(0, 8).join(", ")}.`);
    if (missing.length) parts.push(`Missing skills: ${missing.slice(0, 8).join(", ")}.`);
    parts.push("What makes me stand out, what are my gaps, and how should I position myself?");
    return parts.join(" ");
  };
  const tailorPrompt = () =>
    `Tailor my résumé for the ${job.title} role at ${job.company}. Emphasise: ${matched.slice(0, 6).join(", ") || "my most relevant experience"}.` +
    (missing.length ? ` Address these gaps honestly where I have related experience: ${missing.slice(0, 5).join(", ")}.` : "");

  const nextSteps = [
    { icon: Bot, label: "Ask AI about my fit", onClick: () => go(`/dashboard/chat?prompt=${q(fitPrompt())}`) },
    { icon: FileText, label: "Tailor my résumé", onClick: () => go(`/dashboard/chat?prompt=${q(tailorPrompt())}`) },
    { icon: MessageSquare, label: "Write a cover letter", onClick: () => go("/dashboard/cover-letter", { company: job.company, role: job.title, jobDescription: job.description }) },
    { icon: Users, label: "Find a referral", onClick: () => go(`/dashboard/networking?company=${q(job.company)}&role=${q(job.title)}`) },
    { icon: GraduationCap, label: "Prep for the interview", onClick: () => go(`/dashboard/interview-prep?company=${q(job.company)}&role=${q(job.title)}`) },
    { icon: Building2, label: "Company and visa insights", onClick: () => go(`/dashboard/companies?company=${q(job.company)}`) },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl md:max-w-2xl overflow-y-auto p-0 bg-white">
        {/* ── Header ── */}
        <div className="px-6 pt-6 pb-5 border-b border-border bg-white sticky top-0 z-10">
          <SheetHeader className="text-left space-y-0 pr-8">
            <div className="flex items-start gap-3.5">
              <CompanyMark name={job.company} />
              <div className="min-w-0 flex-1">
                <SheetDescription className="text-sm text-muted-foreground flex items-center gap-1.5 flex-wrap">
                  <span className="text-slate-800 font-semibold">{job.company}</span>
                  <span aria-hidden="true">·</span>
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{job.posted_at_estimated ? "Date unknown" : formatPostedAgo(job.posted_at)}</span>
                </SheetDescription>
                <SheetTitle className="text-xl font-bold text-foreground leading-snug mt-0.5">{job.title}</SheetTitle>
              </div>
            </div>
          </SheetHeader>

          <div className="flex flex-wrap gap-1.5 mt-4">
            <Chip icon={MapPin}>{job.location || "Location not listed"}</Chip>
            {job.work_model && <Chip icon={Building2}>{WORK_MODEL_LABELS[job.work_model]}</Chip>}
            {job.job_type && <Chip icon={Briefcase}>{JOB_TYPE_LABELS[job.job_type]}</Chip>}
            {experience && <Chip icon={GraduationCap}>{experience}</Chip>}
            {salary !== "Not specified" && <Chip icon={Wallet}>{salary}</Chip>}
            {job.early_applicant && <Chip tone="highlight" icon={Sparkles}>Be an early applicant</Chip>}
            {job.sponsorship === "offered" && <Chip tone="brand" icon={Shield} title="Based on the job description text">Visa sponsorship mentioned</Chip>}
            {job.sponsorship === "not_offered" && <Chip tone="warn" icon={Shield} title="Based on the job description text">No visa sponsorship (per JD)</Chip>}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            <Button asChild>
              <a href={job.job_url} target="_blank" rel="noreferrer" onClick={() => onApplyClick(job)}>
                Apply now <ExternalLink />
              </a>
            </Button>
            <Button variant="outline" onClick={() => onToggleLike(job)} aria-pressed={liked}
              className={liked ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-700" : ""}>
              <Heart className={liked ? "fill-rose-600 text-rose-600" : ""} /> {liked ? "Liked" : "Like"}
            </Button>
            <Button variant="outline" onClick={() => onMarkApplied(job)} disabled={applied}>
              <CheckCircle2 className={applied ? "text-emerald-700" : ""} /> {applied ? "Applied" : "Mark as applied"}
            </Button>
            <Button variant="outline" onClick={() => onSave(job)}>
              <BookmarkPlus /> Track
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="text-muted-foreground">
                  <EyeOff /> Not for me <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Why hide this job?</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {(Object.keys(DISLIKE_REASON_LABELS) as DislikeReason[]).map(r => (
                  <DropdownMenuItem key={r} onSelect={() => { onDislike(job, r); onOpenChange(false); }}>
                    {DISLIKE_REASON_LABELS[r]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="px-6 py-6 space-y-8">
          {/* ── Fit breakdown ── */}
          {breakdown && (
            <section aria-labelledby="fit-heading">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h3 id="fit-heading" className={H3}>Why this job matches you</h3>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {FIT_BAND_LABELS[breakdown.band]}, computed from your résumé and job preferences. Factors without data are left out.
                  </p>
                </div>
                <FitTile breakdown={breakdown} size="lg" />
              </div>
              <div className="space-y-4">
                {breakdown.factors.map(f => {
                  const t = fitTone(f.score);
                  return (
                    <div key={f.key}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-semibold text-slate-800">{f.label}</span>
                        <span className={`font-semibold num ${t.text}`}>{f.score}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuenow={f.score} aria-valuemin={0} aria-valuemax={100} aria-label={`${f.label} fit`}>
                        <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${f.score}%` }} />
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">{f.detail}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* ── Skills ── */}
          {(matched.length > 0 || missing.length > 0) && (
            <section aria-labelledby="skills-heading">
              <h3 id="skills-heading" className={`${H3} mb-3`}>Key requirements</h3>
              {matched.length > 0 && (
                <div className="mb-4">
                  <h4 className={H4}>You have ({matched.length})</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {matched.map(s => <Chip key={`m-${s}`} tone="success" icon={Check}>{s}</Chip>)}
                  </div>
                </div>
              )}
              {missing.length > 0 && (
                <div>
                  <h4 className={H4}>Worth reviewing ({missing.length})</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {missing.map(s => <Chip key={`g-${s}`} icon={Minus}>{s}</Chip>)}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ── Next steps ── */}
          <section aria-labelledby="next-heading">
            <h3 id="next-heading" className={`${H3} mb-3`}>Boost your chances</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {nextSteps.map(a => (
                <button key={a.label} type="button" onClick={a.onClick}
                  className="flex items-center gap-3 text-left text-sm font-semibold text-slate-800 min-h-[44px] px-3 py-2.5 rounded-lg border border-border hover:border-blue-300 hover:bg-blue-50/70 transition-colors">
                  <span className="w-8 h-8 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center shrink-0" aria-hidden="true">
                    <a.icon className="w-4 h-4" />
                  </span>
                  {a.label}
                </button>
              ))}
            </div>
          </section>

          {/* ── About the role ── */}
          <section aria-labelledby="about-heading">
            <h3 id="about-heading" className={`${H3} mb-3`}>About the role</h3>
            {sections.summary && <p className="text-sm text-slate-700 leading-relaxed mb-5">{sections.summary}</p>}
            <SectionList title="Responsibilities" items={sections.responsibilities} />
            <SectionList title="Qualifications" items={sections.qualifications} />
            <SectionList title="Preferred" items={sections.preferred} />
            <SectionList title="Benefits" items={sections.benefits} />
            {!hasSections && !sections.summary && (
              <p className="text-sm text-muted-foreground">No description was provided. Open the listing for details.</p>
            )}
            {job.skills?.length > 0 && (
              <div className="mt-2">
                <h4 className={H4}>Skills listed</h4>
                <div className="flex flex-wrap gap-1.5">
                  {job.skills.map(s => <Chip key={s}>{s}</Chip>)}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-6">
              Source: {job.source}. Listing details come from the employer's post; check them on the employer site before applying.
            </p>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
