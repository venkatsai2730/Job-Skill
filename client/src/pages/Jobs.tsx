import { useState, useEffect, useRef } from "react";
import {
  Star, MapPin, Clock, Bot, ExternalLink, BookmarkPlus, Search, Briefcase, Navigation, Shield,
  AlertTriangle, X, Heart, Sparkles, Settings2, Building2, CheckCircle2, ShieldCheck, Check, Minus,
  GraduationCap, Wallet, EyeOff, ChevronLeft, ChevronRight, ListChecks, Activity, CalendarCheck,
  Trophy, TrendingUp, Loader2, SearchX, Wrench,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { logImpressions, logJobEvent } from "@/lib/jobTelemetry";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { JobDetailSheet } from "@/components/jobs/JobDetailSheet";
import { JobPreferencesDialog } from "@/components/jobs/JobPreferencesDialog";
import { FeedFilterBar } from "@/components/jobs/FeedFilterBar";
import { Chip, CompanyMark, FitTile } from "@/components/jobs/JobBits";
import {
  type FeedJob, type FeedbackAction, type FeedbackItem, type DislikeReason, type JobPreferences, type FeedFilterState,
  type SeniorityLevel,
  jobFeedApi, appendFilterParams, formatPostedAgo, formatExperience, fitTone,
  EMPTY_FILTERS, EMPTY_PREFERENCES, WORK_MODEL_LABELS, JOB_TYPE_LABELS, DISLIKE_REASON_LABELS, SENIORITY_LABELS,
} from "@/lib/jobFeed";

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface JobListing extends FeedJob {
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
  match_score?: number;
  confidence_score?: number;
  is_active?: boolean;
  category?: string;
  matched_skills?: string[];
  skill_gap?: string[];
  selection_chance?: number;
  selection_reason?: string;
  // ── Domain-aware fields (v3.0) ──
  job_domain?: string;
  job_domain_label?: string;
  relevance_score?: number;
  domain_match?: boolean;
  shortlisting_chance?: number;
  shortlisting_band?: string;
  shortlisting_reason?: string;
}

interface TrackedJob {
  id: string;
  company: string;
  role: string;
  location: string;
  salary: string;
  status: string;
  match_score: number;
  job_url: string;
  job_description: string;
  created_at: string;
  starred: boolean;
}

interface GeoLocation {
  city: string;
  state: string;
  country: string;
  country_code: string;
  lat: number;
  lon: number;
}

interface ApiMeta {
  user_domain: string;
  user_domain_label: string;
  total_primary: number;
  total_cross: number;
  relevance_threshold: number;
  user_skills_count: number;
  related_domains?: { domain: string; label: string }[];
  quality_removed?: QualityRemoved;
  hidden_by_feedback?: number;
  preferences_set?: boolean;
  new_top_matches?: number;
}

interface QualityRemoved { duplicates: number; stale: number; suspicious: number }

// ── Legacy API response (anonymous users) ──
interface LegacyApiResponse {
  jobs: JobListing[];
  total: number;
  user_skills?: string[];
  quality_removed?: QualityRemoved;
}

// ── Domain-aware API response (authenticated users) ──
interface DomainAwareApiResponse {
  primary_jobs: JobListing[];
  cross_domain_jobs: JobListing[];
  meta: ApiMeta;
  user_skills?: string[];
}

type ApiResponse = LegacyApiResponse | DomainAwareApiResponse;

function isDomainAwareResponse(res: ApiResponse): res is DomainAwareApiResponse {
  return "primary_jobs" in res && "meta" in res;
}

// ═══════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════

type IconType = React.ComponentType<{ className?: string }>;

const STAT_ICONS: Record<string, IconType> = {
  Total: ListChecks,
  Active: Activity,
  Interviews: CalendarCheck,
  Offers: Trophy,
  "Response rate": TrendingUp,
};

const STATS = [
  { label: "Total", value: "0" },
  { label: "Active", value: "0" },
  { label: "Interviews", value: "0" },
  { label: "Offers", value: "0" },
  { label: "Response rate", value: "0%" },
];

const COLUMNS = [
  { name: "Saved", status: "Saved", dot: "bg-gray-400" },
  { name: "Applied", status: "Applied", dot: "bg-blue-500" },
  { name: "Interview", status: "Interview", dot: "bg-amber-500" },
  { name: "Offer", status: "Offer", dot: "bg-emerald-600" },
];

const DOMAIN_SECTION_TITLES: Record<string, string> = {
  "data-science-ml": "Data science and ML roles near you",
  "data-analytics": "Data analytics roles near you",
  "frontend": "Frontend roles near you",
  "backend": "Backend roles near you",
  "mobile": "Mobile development roles near you",
  "devops": "DevOps and cloud roles near you",
  "generic-fresher": "Fresher and entry-level roles near you",
};

const QUICK_LOCATIONS = ["Remote", "India", "Hyderabad", "Bengaluru"];

const INPUT_CLS =
  "w-full h-10 bg-white border border-input rounded-lg pl-9 pr-3 text-sm text-slate-800 placeholder:text-gray-500 " +
  "focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors";
const FIELD_LABEL_CLS = "block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5";
const ICON_BTN_CLS =
  "w-11 h-11 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-lg text-gray-600 hover:bg-blue-50 hover:text-blue-600 transition-colors";

// ═══════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════

export const formatSalary = (min: number | null, max: number | null) => {
  if (!min && !max) return "Not specified";
  if (min && !max) return `${Math.round(min / 1000)}k+`;
  if (!min && max) return `Up to ${Math.round(max / 1000)}k`;
  return `${Math.round(min! / 1000)}k - ${Math.round(max! / 1000)}k`;
};

export const formatTimeAgo = (dateStr: string) => {
  const hours = Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60));
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

const seniorityLabel = (level?: string) => SENIORITY_LABELS[(level || "").toLowerCase() as SeniorityLevel] ?? null;

// ═══════════════════════════════════════════════════════════════
// SHARED PIECES
// ═══════════════════════════════════════════════════════════════

function Pager({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return null;
  const start = totalPages <= 5 ? 1 : Math.min(Math.max(1, page - 2), totalPages - 4);
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, i) => start + i);
  return (
    <nav aria-label="Pagination" className="flex flex-wrap justify-center items-center gap-1.5 mt-8">
      <Button variant="outline" size="sm" onClick={() => onChange(page - 1)} disabled={page <= 1}>
        <ChevronLeft /> Previous
      </Button>
      {pages.map(n => (
        <Button key={n} size="sm" variant={n === page ? "default" : "ghost"} aria-current={n === page ? "page" : undefined}
          className="w-9 px-0 num" onClick={() => onChange(n)}>
          {n}
        </Button>
      ))}
      <Button variant="outline" size="sm" onClick={() => onChange(page + 1)} disabled={page >= totalPages}>
        Next <ChevronRight />
      </Button>
    </nav>
  );
}

function EmptyState({ icon: Icon, title, children, actions }: { icon: IconType; title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="bg-white/85 border border-border rounded-2xl shadow-sm px-6 py-14 text-center">
      <span className="mx-auto mb-4 w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </span>
      <h3 className="text-lg font-bold text-foreground">{title}</h3>
      {children && <p className="text-muted-foreground mt-1.5 max-w-md mx-auto text-sm">{children}</p>}
      {actions && <div className="flex flex-wrap items-center justify-center gap-2 mt-5">{actions}</div>}
    </div>
  );
}

function SectionHeader({ id, title, subtitle, page, totalPages }: { id: string; title: string; subtitle: string; page: number; totalPages: number }) {
  return (
    <div className="flex items-end justify-between flex-wrap gap-2 mb-3">
      <div>
        <h2 id={id} className="text-lg font-bold text-foreground">{title}</h2>
        <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>
      </div>
      {totalPages > 1 && <span className="text-sm text-muted-foreground num">Page {page} of {totalPages}</span>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// JOB CARD (one row per job: scan title, fit and the next action)
// ═══════════════════════════════════════════════════════════════

export function JobCard({ job, onSave, onMatch, onDislike, onToggleLike, onOpen, onApplyClick, feedback }: {
  job: JobListing;
  onSave: (j: JobListing) => void;
  onMatch: (j: JobListing) => void;
  onDislike?: (j: JobListing, reason: DislikeReason) => void;
  onToggleLike?: (j: JobListing) => void;
  onOpen?: (j: JobListing) => void;
  onApplyClick?: (j: JobListing) => void;
  feedback?: FeedbackAction | null;
}) {
  const fit = job.match_breakdown;
  const experience = formatExperience(job.experience_min, job.experience_max);
  const salary = formatSalary(job.salary_min, job.salary_max);
  const level = seniorityLabel(job.seniority_level);
  const liked = feedback === "like";
  const applied = feedback === "applied";
  const open = () => onOpen?.(job);
  const matched = job.matched_skills || [];
  const gaps = job.skill_gap || [];
  const listed = job.skills || [];
  const arrangement = [job.work_model && WORK_MODEL_LABELS[job.work_model], job.job_type && JOB_TYPE_LABELS[job.job_type]].filter(Boolean).join(" · ");

  return (
    <article className="bg-white/90 border border-border rounded-2xl shadow-sm hover:border-blue-500/30 hover:shadow-md transition-[border-color,box-shadow] duration-150">
      <div className="p-4 sm:p-5 flex gap-4">
        <CompanyMark name={job.company} />

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold leading-snug text-foreground">
                {onOpen ? (
                  <button type="button" onClick={open} className="text-left hover:underline underline-offset-2 decoration-blue-300 line-clamp-2 break-words rounded" title={job.title}>
                    {job.title}
                  </button>
                ) : <span className="line-clamp-2">{job.title}</span>}
              </h3>
              <p className="text-sm text-slate-700 mt-0.5 truncate" title={`${job.company}${job.location ? `, ${job.location}` : ""}`}>
                <span className="font-medium">{job.company}</span>
                <span className="text-muted-foreground"> · {job.location || "Remote"}</span>
              </p>
            </div>
            {fit && <FitTile breakdown={fit} onClick={onOpen ? open : undefined} />}
          </div>

          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {arrangement && <li className="inline-flex items-center gap-1.5"><Building2 className="w-4 h-4" aria-hidden="true" />{arrangement}</li>}
            {experience && <li className="inline-flex items-center gap-1.5"><GraduationCap className="w-4 h-4" aria-hidden="true" />{experience}</li>}
            {salary !== "Not specified" && <li className="inline-flex items-center gap-1.5 num"><Wallet className="w-4 h-4" aria-hidden="true" />{salary}</li>}
            <li className="inline-flex items-center gap-1.5" title={job.posted_at_estimated ? "The source didn't provide a posting date" : job.posted_at}>
              <Clock className="w-4 h-4" aria-hidden="true" />{job.posted_at_estimated ? "Date unknown" : formatPostedAgo(job.posted_at)}
            </li>
          </ul>

          {(job.early_applicant || job.sponsorship === "offered" || level || (job.confidence_score || 100) < 60) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {job.early_applicant && <Chip tone="highlight" icon={Sparkles} title="Posted in the last 24 hours">Early applicant</Chip>}
              {job.sponsorship === "offered" && <Chip tone="brand" icon={ShieldCheck} title="The job description mentions visa sponsorship">Sponsorship</Chip>}
              {level && <Chip>{level}</Chip>}
              {(job.confidence_score || 100) < 60 && <Chip tone="warn" icon={AlertTriangle} title="Experience data may be inaccurate">Verify details</Chip>}
            </div>
          )}

          {(matched.length > 0 || gaps.length > 0 || listed.length > 0) && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {matched.length > 0 ? (
                <>
                  {matched.slice(0, 3).map(s => <Chip key={`m-${s}`} tone="success" icon={Check}>{s}</Chip>)}
                  {gaps.slice(0, 2).map(s => <Chip key={`g-${s}`} icon={Minus} title="Listed in the job, not found on your résumé">{s}</Chip>)}
                  {matched.length + gaps.length > 5 && <span className="text-xs text-muted-foreground">+{matched.length + gaps.length - Math.min(3, matched.length) - Math.min(2, gaps.length)} more</span>}
                </>
              ) : (
                <>
                  {listed.slice(0, 4).map(s => <Chip key={s}>{s}</Chip>)}
                  {listed.length > 4 && <span className="text-xs text-muted-foreground">+{listed.length - 4} more</span>}
                </>
              )}
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-border flex flex-wrap items-center gap-x-1 gap-y-2">
            {onToggleLike && (
              <button type="button" onClick={() => onToggleLike(job)} aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"}
                title={liked ? "Remove from Liked" : "Save to your Liked list"}
                className={`${ICON_BTN_CLS} ${liked ? "text-rose-600 hover:text-rose-700 hover:bg-rose-50" : ""}`}>
                <Heart className={`w-[18px] h-[18px] ${liked ? "fill-rose-600" : ""}`} aria-hidden="true" />
              </button>
            )}
            <button type="button" onClick={() => onSave(job)} className={ICON_BTN_CLS} title="Track in your pipeline" aria-label="Track in your pipeline">
              <BookmarkPlus className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => onMatch(job)} className={ICON_BTN_CLS} title="Ask AI about my fit" aria-label="Ask AI about my fit">
              <Bot className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            {onDislike && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={`${ICON_BTN_CLS} hover:text-red-700 hover:bg-red-50`} title="Not for me: hide this job" aria-label="Not for me">
                    <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Why hide this job?</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {(Object.keys(DISLIKE_REASON_LABELS) as DislikeReason[]).map(r => (
                    <DropdownMenuItem key={r} onSelect={() => onDislike(job, r)}>{DISLIKE_REASON_LABELS[r]}</DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <div className="ml-auto flex items-center gap-2">
              {onOpen && <Button variant="outline" onClick={open}>Details</Button>}
              {/* "apply" here means the user followed the link out, not a confirmed
                  application. Don't rename without migrating stored rows. */}
              <Button asChild variant={applied ? "outline" : "default"}>
                <a href={job.job_url} target="_blank" rel="noreferrer"
                  onClick={() => { logJobEvent("apply", job.id, { score: job.relevance_score }); onApplyClick?.(job); }}>
                  {applied
                    ? <><CheckCircle2 className="text-emerald-700" /> Applied</>
                    : <>Apply <ExternalLink /></>}
                </a>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

function JobListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading jobs">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="bg-white border border-border rounded-xl p-5 flex gap-4 animate-pulse">
          <div className="w-11 h-11 rounded-lg bg-gray-100" />
          <div className="flex-1 space-y-2.5">
            <div className="h-4 bg-gray-200 rounded w-2/5" />
            <div className="h-3.5 bg-gray-100 rounded w-1/3" />
            <div className="h-3.5 bg-gray-100 rounded w-3/5" />
            <div className="flex gap-1.5 pt-1"><div className="h-6 bg-gray-100 rounded-md w-16" /><div className="h-6 bg-gray-100 rounded-md w-20" /></div>
          </div>
          <div className="w-[84px] h-[68px] rounded-lg bg-gray-100" />
        </div>
      ))}
    </div>
  );
}

// ── Liked / Applied list row (rendered from the stored job snapshot) ──
function SavedJobRow({ item, onRemove, removeLabel }: { item: FeedbackItem; onRemove: (jobId: string) => void; removeLabel: string }) {
  const s = item.job_snapshot;
  if (!s) return null;
  const meta = [s.location, s.work_model ? WORK_MODEL_LABELS[s.work_model] : null, s.salary_min || s.salary_max ? formatSalary(s.salary_min, s.salary_max) : null]
    .filter(Boolean).join(" · ");
  return (
    <div className="bg-white/90 border border-border rounded-2xl shadow-sm p-4 flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-3">
      <CompanyMark name={s.company} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground truncate">{s.title}</p>
        <p className="text-sm text-muted-foreground truncate"><span className="text-slate-700 font-medium">{s.company}</span>{meta ? ` · ${meta}` : ""}</p>
      </div>
      {s.match !== null && <span className={`inline-flex items-center h-6 px-2 rounded-md border text-xs font-semibold num ${fitTone(s.match).chip}`}>{s.match}% fit</span>}
      <span className="hidden md:inline text-xs text-muted-foreground whitespace-nowrap">{item.action === "applied" ? "Applied" : "Liked"} {formatPostedAgo(item.updated_at)}</span>
      <div className="flex items-center gap-1 ml-auto">
        <Button asChild variant="outline" size="sm">
          <a href={s.job_url} target="_blank" rel="noreferrer">Open <ExternalLink /></a>
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onRemove(item.job_id)} className="text-muted-foreground hover:text-red-700">{removeLabel}</Button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN JOBS PAGE COMPONENT
// ═══════════════════════════════════════════════════════════════

export default function Jobs() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("feed");

  // ── Domain-aware state ──
  const [primaryJobs, setPrimaryJobs] = useState<JobListing[]>([]);
  const [crossDomainJobs, setCrossDomainJobs] = useState<JobListing[]>([]);
  const [userDomain, setUserDomain] = useState<string | null>(null);
  const [userDomainLabel, setUserDomainLabel] = useState<string | null>(null);
  const [showCrossDomain, setShowCrossDomain] = useState(true);
  const [hasDomainData, setHasDomainData] = useState(false);
  const [primaryPage, setPrimaryPage] = useState(1);
  const PRIMARY_PAGE_SIZE = 40;

  // ── Feedback: like / not-for-me / applied ──
  // Persisted per user via /api/job-feedback (dislikes never come back);
  // dismissedIds also hides cards immediately and for anonymous users.
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<Map<string, FeedbackItem>>(new Map());
  const [feedView, setFeedView] = useState<"recommended" | "liked" | "applied">("recommended");
  const [selectedJob, setSelectedJob] = useState<JobListing | null>(null);
  const pendingApplyRef = useRef<JobListing | null>(null);

  // ── Preferences + filters ──
  const [prefs, setPrefs] = useState<JobPreferences>(EMPTY_PREFERENCES);
  const [prefsSet, setPrefsSet] = useState(true); // assume set until loaded, so the banner doesn't flash
  const [prefSuggestions, setPrefSuggestions] = useState<{ roles: string[]; locations: string[] }>({ roles: [], locations: [] });
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [filters, setFilters] = useState<FeedFilterState>(EMPTY_FILTERS);
  const [qualityRemoved, setQualityRemoved] = useState<QualityRemoved | null>(null);

  const feedbackFor = (job: JobListing): FeedbackAction | null =>
    feedback.get(job.id)?.action ?? job.user_feedback ?? null;

  const putFeedback = (job: JobListing, action: FeedbackAction, reason?: DislikeReason) => {
    const item: FeedbackItem = {
      job_id: job.id, action, reason: reason ?? null, updated_at: new Date().toISOString(),
      job_snapshot: {
        title: job.title, company: job.company, location: job.location || "", job_url: job.job_url,
        salary_min: job.salary_min, salary_max: job.salary_max, posted_at: job.posted_at,
        work_model: job.work_model ?? null, match: job.match_breakdown?.overall ?? null,
      },
    };
    setFeedback(prev => new Map(prev).set(job.id, item));
    if (user?.id) {
      jobFeedApi.setFeedback(job.id, action, job, reason).catch(() => toast.error("Couldn't save that. It will reset when you reload."));
    }
  };

  const clearFeedback = (jobId: string) => {
    setFeedback(prev => { const next = new Map(prev); next.delete(jobId); return next; });
    setDismissedIds(prev => { const next = new Set(prev); next.delete(jobId); return next; });
    if (user?.id) jobFeedApi.clearFeedback(jobId).catch(() => toast.error("Couldn't undo that. Please try again."));
  };

  const dismissJob = (job: JobListing, reason: DislikeReason = "not_relevant") => {
    logJobEvent("dismiss", job.id, { score: job.relevance_score });
    setDismissedIds(prev => new Set(prev).add(job.id));
    putFeedback(job, "dislike", reason);
    toast("Job hidden. We'll show fewer like it.", { action: { label: "Undo", onClick: () => clearFeedback(job.id) } });
  };

  const toggleLike = (job: JobListing) => {
    if (!user?.id) { toast.info("Sign in to keep a Liked list."); return; }
    if (feedbackFor(job) === "like") { clearFeedback(job.id); return; }
    putFeedback(job, "like");
    toast.success("Added to Liked");
  };

  const markApplied = async (job: JobListing) => {
    if (!user?.id) { toast.info("Sign in to track applications."); return; }
    putFeedback(job, "applied");
    try {
      await api.post("/api/applications", {
        company: job.company, role: job.title, status: "Applied", date_applied: new Date().toISOString(),
        interview_progress: JSON.stringify({ location: job.location || "Remote", salary: formatSalary(job.salary_min, job.salary_max), job_url: job.job_url }),
      });
    } catch { /* already in the pipeline (409) or offline: the Applied tab still has it */ }
    toast.success(`Marked as applied: ${job.title} at ${job.company}`);
  };

  const openJob = (job: JobListing) => {
    logJobEvent("click", job.id, { score: job.relevance_score });
    setSelectedJob(job);
  };

  // When the user comes back from an employer site, ask whether they applied.
  const rememberApply = (job: JobListing) => { pendingApplyRef.current = job; };
  useEffect(() => {
    const onVisible = () => {
      const job = pendingApplyRef.current;
      if (document.visibilityState !== "visible" || !job || !user?.id) return;
      pendingApplyRef.current = null;
      if (feedback.get(job.id)?.action === "applied") return;
      toast(`Did you apply to ${job.title} at ${job.company}?`, {
        duration: 12000,
        action: { label: "Yes, I applied", onClick: () => { void markApplied(job); } },
      });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, feedback]);

  // Load stored feedback + preferences once signed in.
  useEffect(() => {
    if (!user?.id) return;
    jobFeedApi.getFeedback()
      .then(res => {
        const map = new Map<string, FeedbackItem>();
        for (const item of res.items || []) map.set(item.job_id, item);
        setFeedback(map);
        setDismissedIds(new Set((res.items || []).filter(i => i.action === "dislike").map(i => i.job_id)));
      })
      .catch(() => { /* feature unavailable until the migration is applied */ });
    jobFeedApi.getPreferences()
      .then(res => { setPrefs(res.preferences); setPrefsSet(res.is_set); setPrefSuggestions(res.suggestions); })
      .catch(() => setPrefsSet(true));
  }, [user?.id]);

  const likedItems = [...feedback.values()].filter(i => i.action === "like" && i.job_snapshot);
  const appliedItems = [...feedback.values()].filter(i => i.action === "applied" && i.job_snapshot);

  // Log one impression per job whenever a result set changes. Keyed on the
  // joined id list so a re-render with identical results doesn't double-count.
  const primaryKey = primaryJobs.map(j => j.id).join(",");
  useEffect(() => {
    if (primaryJobs.length > 0) logImpressions(primaryJobs, "primary");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryKey]);

  const crossKey = crossDomainJobs.map(j => j.id).join(",");
  useEffect(() => {
    if (crossDomainJobs.length > 0) logImpressions(crossDomainJobs, "cross_domain");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crossKey]);

  // NOTE: the legacy/anonymous feedJobs impression effect lives just below the
  // feedJobs declaration — it cannot be here, as that const is declared later.

  // ── Legacy state (anonymous / backward compat) ──
  const [feedJobs, setFeedJobs] = useState<JobListing[]>([]);

  const feedKey = feedJobs.map(j => j.id).join(",");
  useEffect(() => {
    // Anonymous/legacy response path — only fires when the domain-aware pools
    // are empty, so impressions are never counted twice.
    if (feedJobs.length > 0 && primaryJobs.length === 0 && crossDomainJobs.length === 0) {
      logImpressions(feedJobs, "primary");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedKey]);

  const [trackedJobs, setTrackedJobs] = useState<TrackedJob[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingTracked, setLoadingTracked] = useState(true);

  const [page, setPage] = useState(1);
  const [totalJobs, setTotalJobs] = useState(0);
  // primaryPage is declared above (with PRIMARY_PAGE_SIZE); duplicate removed.
  const [crossPage, setCrossPage] = useState(1);
  const JOBS_PER_PAGE = 20;
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const [experience, setExperience] = useState("");
  const [skills, setSkills] = useState("");
  const [preferredLocation, setPreferredLocation] = useState("");

  const [geoLocation, setGeoLocation] = useState<GeoLocation | null>(null);
  const [geoStatus, setGeoStatus] = useState<"detecting" | "detected" | "denied" | "idle">("idle");
  const geoDetectedRef = useRef(false);

  useEffect(() => {
    setGeoStatus("detecting");
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const { latitude, longitude } = position.coords;
            const geoData = await api.get<{ city: string; state: string; country: string; country_code: string }>(`/api/geocode/reverse?lat=${latitude}&lon=${longitude}`);
            const geo: GeoLocation = { city: geoData.city, state: geoData.state, country: geoData.country, country_code: geoData.country_code, lat: latitude, lon: longitude };
            setGeoLocation(geo);
            setGeoStatus("detected");
            geoDetectedRef.current = true;
            setPreferredLocation(geo.country);
            fetchFeedJobs(true, 1, geo.country, geo.city, geo.country);
            toast.success(`Location detected: ${geo.city}, ${geo.country}`);
          } catch {
            fallbackToTimezone();
          }
        },
        () => { setGeoStatus("denied"); fallbackToTimezone(); },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
      );
    } else { fallbackToTimezone(); }

    fetchTrackedJobs();
  }, []);

  const fallbackToTimezone = () => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const isIndia = (tz === "Asia/Calcutta" || tz === "Asia/Kolkata");
    const initPrefLoc = isIndia ? "India" : "";
    setPreferredLocation(initPrefLoc);
    setGeoStatus("denied");
    fetchFeedJobs(true, 1, initPrefLoc);
  };

  const fetchFeedJobs = async (reset = false, currentPage = 1, forcePrefLoc?: string, city?: string, country?: string, overrides?: { query?: string; location?: string; experience?: string; skills?: string; category?: string; limit?: string; filters?: FeedFilterState }) => {
    setLoadingFeed(true);
    if (reset) { setPage(1); setPrimaryPage(1); setCrossPage(1); }
    try {
      const defaultLimit = overrides?.category ? "60" : (user?.id ? "300" : "40");
      const params = new URLSearchParams({ page: currentPage.toString(), limit: overrides?.limit || defaultLimit });
      const q = overrides?.query ?? search;
      const loc = overrides?.location ?? location;
      const exp = overrides?.experience ?? experience;
      const sk = overrides?.skills ?? skills;
      if (q) params.append("query", q);
      if (loc) params.append("location", loc);
      if (exp) params.append("experience_max", exp);
      if (sk) params.append("skills", sk);
      if (overrides?.category) params.append("category", overrides.category);
      appendFilterParams(params, overrides?.filters ?? filters);

      const resolvedPrefLoc = forcePrefLoc !== undefined ? forcePrefLoc : preferredLocation;
      if (resolvedPrefLoc) params.append("preferred_location", resolvedPrefLoc);

      const resolvedCity = city || geoLocation?.city || "";
      const resolvedCountry = country || geoLocation?.country || "";
      if (resolvedCity) params.append("city", resolvedCity);
      if (resolvedCountry) params.append("country", resolvedCountry);

      // No longer appending user_id — server reads identity from the Authorization header (JWT)

      const res = await api.get<ApiResponse>(`/api/job-listings?${params.toString()}`);

      // Handle domain-aware response vs legacy response
      if (isDomainAwareResponse(res)) {
        setPrimaryJobs(res.primary_jobs || []);
        setCrossDomainJobs(res.cross_domain_jobs || []);
        setPrimaryPage(1);
        setUserDomain(res.meta.user_domain);
        setUserDomainLabel(res.meta.user_domain_label);
        setHasDomainData(true);
        setTotalJobs(res.meta.total_primary + res.meta.total_cross);
        setQualityRemoved(res.meta.quality_removed ?? null);
        // Also set feedJobs for backward compat (used by some sub-components)
        setFeedJobs([...res.primary_jobs, ...res.cross_domain_jobs]);
      } else {
        // Legacy response (anonymous)
        setFeedJobs(res.jobs || []);
        setTotalJobs(res.total || 0);
        setQualityRemoved(res.quality_removed ?? null);
        setHasDomainData(false);
        setPrimaryJobs([]);
        setCrossDomainJobs([]);
        setUserDomain(null);
        setUserDomainLabel(null);
      }

      setPage(currentPage);
    } catch {
      toast.error("Failed to load real-time job feed");
    } finally {
      setLoadingFeed(false);
    }
  };

  const handleApplyFilters = () => { fetchFeedJobs(true, 1); };

  const changeFeedFilters = (next: FeedFilterState) => {
    setFilters(next);
    fetchFeedJobs(true, 1, undefined, undefined, undefined, { filters: next });
  };

  const onPreferencesSaved = (next: JobPreferences) => {
    setPrefs(next);
    setPrefsSet(true);
    fetchFeedJobs(true, 1);
  };

  // Quick-set the location filter and immediately refetch (used by the Remote/India chips).
  const quickLocation = (loc: string) => {
    setLocation(loc);
    fetchFeedJobs(true, 1, undefined, undefined, undefined, { location: loc });
  };
  const clearAllFilters = () => {
    setSearch(""); setLocation(""); setExperience(""); setSkills("");
    fetchFeedJobs(true, 1, undefined, undefined, undefined, { query: "", location: "", experience: "", skills: "", category: "" });
  };
  const clearOneFilter = (which: "search" | "location" | "experience" | "skills") => {
    const next = { query: search, location, experience, skills };
    if (which === "search") { setSearch(""); next.query = ""; }
    if (which === "location") { setLocation(""); next.location = ""; }
    if (which === "experience") { setExperience(""); next.experience = ""; }
    if (which === "skills") { setSkills(""); next.skills = ""; }
    fetchFeedJobs(true, 1, undefined, undefined, undefined, next);
  };
  const handlePageChange = (newPage: number) => {
    const perPage = user?.id ? 50 : 40;
    const totalPages = Math.ceil(totalJobs / perPage);
    if (newPage < 1 || newPage > totalPages) return;
    fetchFeedJobs(false, newPage);
  };

  const fetchTrackedJobs = async () => {
    setLoadingTracked(true);
    try {
      const res = await api.get<{ jobs: TrackedJob[] }>("/api/jobs");
      setTrackedJobs(res.jobs || []);
    } catch {
      toast.error("Failed to load tracked applications");
    } finally { setLoadingTracked(false); }
  };

  const calculateStats = () => {
    if (trackedJobs.length === 0) return STATS;
    const active = trackedJobs.filter(j => j.status === "Applied" || j.status === "Interview").length;
    const interviews = trackedJobs.filter(j => j.status === "Interview").length;
    const offers = trackedJobs.filter(j => j.status === "Offer").length;
    const applied = trackedJobs.filter(j => ["Applied", "Interview", "Offer"].includes(j.status)).length;
    const responseRate = applied === 0 ? 0 : Math.round((interviews / applied) * 100);
    return [
      { label: "Total", value: trackedJobs.length.toString() },
      { label: "Active", value: active.toString() },
      { label: "Interviews", value: interviews.toString() },
      { label: "Offers", value: offers.toString() },
      { label: "Response rate", value: `${responseRate}%` },
    ];
  };

  const saveToTracked = async (job: JobListing) => {
    logJobEvent("save", job.id, { score: job.relevance_score });
    try {
      await api.post("/api/jobs", {
        company: job.company, role: job.title, location: job.location || "Remote",
        salary: formatSalary(job.salary_min, job.salary_max), status: "Saved",
        match_score: job.match_score || 0, job_description: job.description, job_url: job.job_url,
      });

      // Also sync into Kanban Application Pipeline
      try {
        await api.post("/api/applications", {
          company: job.company,
          role: job.title,
          status: "Wishlist",
          interview_progress: JSON.stringify({
            location: job.location || "Remote",
            salary: formatSalary(job.salary_min, job.salary_max),
            job_url: job.job_url,
            notes: (job.description || "").slice(0, 300),
          }),
        });
      } catch (_) {
        // Non-fatal if already present
      }

      toast.success("Job saved to Pipeline & Tracked Apps!");
      fetchTrackedJobs();
    } catch { toast.error("Failed to save job"); }
  };

  const toggleStar = async (id: string, currentStarred: boolean) => {
    try {
      await api.patch(`/api/jobs/${id}`, { starred: !currentStarred });
      setTrackedJobs(jobs => jobs.map(j => j.id === id ? { ...j, starred: !currentStarred } : j));
    } catch { toast.error("Failed to update job"); }
  };

  const handleDetectLocation = () => {
    if (!("geolocation" in navigator)) { toast.error("Geolocation not supported"); return; }
    setGeoStatus("detecting");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const geoData = await api.get<{ city: string; state: string; country: string; country_code: string }>(`/api/geocode/reverse?lat=${latitude}&lon=${longitude}`);
          const geo: GeoLocation = { city: geoData.city, state: geoData.state, country: geoData.country, country_code: geoData.country_code, lat: latitude, lon: longitude };
          setGeoLocation(geo); setGeoStatus("detected"); setLocation(geo.city); setPreferredLocation(geo.country);
          toast.success(`Location updated: ${geo.city}, ${geo.country}`);
          fetchFeedJobs(true, 1, geo.country, geo.city, geo.country);
        } catch { toast.error("Failed to detect location"); setGeoStatus("denied"); }
      },
      () => { toast.error("Location access denied."); setGeoStatus("denied"); },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const onMatchJob = (j: JobListing) => {
    const fit = j.match_breakdown
      ? ` My computed fit is ${j.match_breakdown.overall}% (${j.match_breakdown.factors.map(f => `${f.label}: ${f.detail}`).join("; ")}).`
      : "";
    const prompt = `Analyze my fit for the ${j.title} role at ${j.company}. Skills: ${(j.skills || []).slice(0, 15).join(", ")}.${fit}`;
    navigate(`/dashboard/chat?prompt=${encodeURIComponent(prompt)}`);
  };

  const displayStats = calculateStats();

  // Get primary section title
  const primarySectionTitle = (userDomain && DOMAIN_SECTION_TITLES[userDomain]) || "Top matches for you";

  const visible = (list: JobListing[]) => list.filter(j => !dismissedIds.has(j.id));
  const cardProps = {
    onSave: saveToTracked, onMatch: onMatchJob, onDislike: dismissJob, onToggleLike: toggleLike,
    onOpen: openJob, onApplyClick: rememberApply,
  };
  const qualityTotal = qualityRemoved ? qualityRemoved.duplicates + qualityRemoved.stale + qualityRemoved.suspicious : 0;
  const activeSearch = ([["search", search], ["location", location], ["experience", experience && `Up to ${experience} yrs`], ["skills", skills]] as const)
    .filter(([, v]) => Boolean(v));
  const tabTriggerCls =
    "relative rounded-none bg-transparent px-0 pb-3 pt-1 text-sm font-semibold text-muted-foreground shadow-none " +
    "hover:text-blue-600 data-[state=active]:bg-transparent data-[state=active]:text-blue-600 data-[state=active]:shadow-none " +
    "after:absolute after:inset-x-0 after:-bottom-px after:h-[3px] after:rounded-t after:bg-transparent data-[state=active]:after:bg-blue-600";

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Jobs</h1>
          <p className="text-muted-foreground mt-1">Live roles ranked by how well they fit your résumé and preferences.</p>
        </div>
        {user?.id && (
          <Button variant="outline" onClick={() => setPrefsOpen(true)}>
            <Settings2 /> Job preferences
          </Button>
        )}
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="h-auto w-full justify-start gap-6 rounded-none border-b border-border bg-transparent p-0 mb-6">
          <TabsTrigger value="feed" className={tabTriggerCls}>Job feed</TabsTrigger>
          <TabsTrigger value="tracked" className={tabTriggerCls}>
            Tracked{trackedJobs.length > 0 && <span className="ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-blue-50 text-blue-700 text-xs num">{trackedJobs.length}</span>}
          </TabsTrigger>
        </TabsList>

        {/* ═══════════════ FEED ═══════════════ */}
        <TabsContent value="feed" className="mt-0 outline-none">
          {feedView === "recommended" && (
            <section aria-label="Search and filter jobs" className="bg-white/90 border border-border rounded-2xl shadow-sm mb-5">
              <form
                onSubmit={e => { e.preventDefault(); handleApplyFilters(); }}
                className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,1.5fr)_auto] gap-3 lg:items-end"
              >
                <div className="sm:col-span-2 lg:col-span-1">
                  <label htmlFor="job-q" className={FIELD_LABEL_CLS}>Role or company</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" aria-hidden="true" />
                    <input id="job-q" type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="e.g. React developer, Swiggy" className={INPUT_CLS} />
                  </div>
                </div>
                <div>
                  <label htmlFor="job-loc" className={FIELD_LABEL_CLS}>Location</label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" aria-hidden="true" />
                    <input id="job-loc" type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Hyderabad, Remote" className={`${INPUT_CLS} pr-11`} />
                    <button type="button" onClick={handleDetectLocation} title="Use my location" aria-label="Use my location"
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-md text-gray-500 hover:text-blue-600 hover:bg-blue-50">
                      <Navigation className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="job-exp" className={FIELD_LABEL_CLS}>Max years</label>
                  <div className="relative">
                    <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" aria-hidden="true" />
                    <input id="job-exp" type="number" min="0" max="20" value={experience} onChange={e => setExperience(e.target.value)} placeholder="Any" className={`${INPUT_CLS} num`} />
                  </div>
                </div>
                <div>
                  <label htmlFor="job-skills" className={FIELD_LABEL_CLS}>Skills</label>
                  <div className="relative">
                    <Wrench className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" aria-hidden="true" />
                    <input id="job-skills" type="text" value={skills} onChange={e => setSkills(e.target.value)} placeholder="React, Node.js" className={INPUT_CLS} />
                  </div>
                </div>
                <Button type="submit" className="w-full lg:w-auto sm:col-span-2 lg:col-span-1">
                  <Search /> Search
                </Button>
              </form>

              <div className="border-t border-border px-4 py-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-1">Quick</span>
                {QUICK_LOCATIONS.map(loc => {
                  const on = location.toLowerCase() === loc.toLowerCase();
                  return (
                    <button key={loc} type="button" aria-pressed={on} onClick={() => quickLocation(loc)}
                      className={`h-8 px-3 rounded-lg border text-sm font-medium transition-colors ${on ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-700 border-border hover:border-blue-300"}`}>
                      {loc}
                    </button>
                  );
                })}
                {activeSearch.length > 0 && <span className="w-px h-5 bg-border mx-1" aria-hidden="true" />}
                {activeSearch.map(([key, val]) => (
                  <span key={key} className="inline-flex items-center gap-1 h-8 pl-3 pr-1 rounded-lg bg-blue-50 border border-blue-200 text-sm font-medium text-blue-700">
                    {val}
                    <button type="button" onClick={() => clearOneFilter(key as "search" | "location" | "experience" | "skills")} aria-label={`Clear ${key}`}
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md hover:bg-blue-100">
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
                {activeSearch.length > 0 && (
                  <button type="button" onClick={clearAllFilters} className="text-sm font-medium text-blue-600 underline underline-offset-4 decoration-blue-300 hover:decoration-blue-600 ml-1">
                    Clear all
                  </button>
                )}
              </div>

              <div className="border-t border-border px-4 py-3">
                <FeedFilterBar value={filters} onChange={changeFeedFilters} canSortByFit={hasDomainData} />
              </div>
            </section>
          )}

          {/* View switcher + domain toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="inline-flex p-1 bg-white border border-border rounded-lg" role="tablist" aria-label="Feed view">
              {([
                ["recommended", "Recommended", null],
                ["liked", "Liked", likedItems.length],
                ["applied", "Applied", appliedItems.length],
              ] as const).map(([key, label, count]) => (
                <button key={key} type="button" role="tab" aria-selected={feedView === key} onClick={() => setFeedView(key)}
                  className={`h-8 px-3 rounded-md text-sm font-semibold transition-colors ${feedView === key ? "bg-blue-600 text-white" : "text-muted-foreground hover:text-blue-600"}`}>
                  {label}{count ? <span className="num"> ({count})</span> : null}
                </button>
              ))}
            </div>
            {hasDomainData && feedView === "recommended" && (
              <div className="flex items-center gap-2.5">
                <Switch id="cross-domain" checked={showCrossDomain} onCheckedChange={setShowCrossDomain} />
                <label htmlFor="cross-domain" className="text-sm text-slate-700 cursor-pointer select-none">Include roles outside your domain</label>
              </div>
            )}
          </div>

          {/* Preferences onboarding */}
          {user?.id && !prefsSet && feedView === "recommended" && (
            <div className="flex flex-wrap items-center gap-3 mb-4 px-4 py-3 bg-blue-50 border border-blue-200 rounded-xl">
              <Settings2 className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
              <p className="text-sm text-slate-800 flex-1 min-w-[220px]">
                <strong className="font-semibold">Get sharper matches.</strong> Tell us your target roles, locations, work model and salary floor.
              </p>
              <Button size="sm" onClick={() => setPrefsOpen(true)}>Set preferences</Button>
            </div>
          )}

          {/* Status lines: location + quality check */}
          {feedView === "recommended" && (geoStatus === "detecting" || (geoStatus === "detected" && geoLocation) || (qualityTotal > 0 && !loadingFeed)) && (
            <div className="flex flex-col gap-1.5 mb-4 text-sm text-muted-foreground">
              {geoStatus === "detecting" && (
                <p className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Finding your location to show nearby jobs first…</p>
              )}
              {geoStatus === "detected" && geoLocation && (
                <p className="flex flex-wrap items-center gap-2">
                  <Navigation className="w-4 h-4 text-blue-600" aria-hidden="true" />
                  <span>Showing jobs near <strong className="font-semibold text-slate-800">{geoLocation.city}, {geoLocation.country}</strong> first.</span>
                  <button type="button" onClick={() => { setLocation(""); setGeoLocation(null); setGeoStatus("idle"); handleApplyFilters(); }}
                    className="font-medium text-blue-600 underline underline-offset-4 decoration-blue-300 hover:decoration-blue-600">
                    Clear
                  </button>
                </p>
              )}
              {qualityRemoved && qualityTotal > 0 && !loadingFeed && (
                <p className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  Quality check removed {[
                    qualityRemoved.duplicates && `${qualityRemoved.duplicates} duplicate${qualityRemoved.duplicates === 1 ? "" : "s"}`,
                    qualityRemoved.stale && `${qualityRemoved.stale} expired`,
                    qualityRemoved.suspicious && `${qualityRemoved.suspicious} suspicious`,
                  ].filter(Boolean).join(", ")} listing{qualityTotal === 1 ? "" : "s"}.
                </p>
              )}
            </div>
          )}

          {feedView !== "recommended" ? (
            (() => {
              const items = feedView === "liked" ? likedItems : appliedItems;
              if (!user?.id) {
                return <EmptyState icon={Heart} title="Sign in to keep lists">Liked and Applied jobs are saved to your account.</EmptyState>;
              }
              if (items.length === 0) {
                return feedView === "liked"
                  ? <EmptyState icon={Heart} title="No liked jobs yet" actions={<Button variant="outline" onClick={() => setFeedView("recommended")}>Browse recommended jobs</Button>}>Select the heart on any job to keep it here.</EmptyState>
                  : <EmptyState icon={CheckCircle2} title="No applications marked yet" actions={<Button variant="outline" onClick={() => setFeedView("recommended")}>Browse recommended jobs</Button>}>Use "Mark as applied" in a job's details, or confirm when you come back from an employer site.</EmptyState>;
              }
              return (
                <div className="space-y-3">
                  {items.map(item => (
                    <SavedJobRow key={item.job_id} item={item} onRemove={clearFeedback} removeLabel={feedView === "liked" ? "Unlike" : "Remove"} />
                  ))}
                </div>
              );
            })()
          ) : loadingFeed ? (
            <JobListSkeleton />
          ) : (primaryJobs.length === 0 && crossDomainJobs.length === 0 && feedJobs.length === 0) ? (
            <EmptyState
              icon={SearchX}
              title={location ? `No jobs found in "${location}"` : "No jobs match your filters"}
              actions={<>
                {location && <Button variant="outline" onClick={() => quickLocation("Remote")}>Show remote jobs</Button>}
                <Button onClick={clearAllFilters}>Clear filters</Button>
              </>}
            >
              {location
                ? "There are no live roles for that location yet. Try a nearby city, switch to Remote, or clear the location."
                : "Remove a skill or the experience cap to see more roles."}
            </EmptyState>
          ) : hasDomainData ? (
            <>
              {/* ── Primary domain ── */}
              {(() => {
                const totalPrimaryPages = Math.ceil(primaryJobs.length / JOBS_PER_PAGE);
                const primarySlice = primaryJobs.slice((primaryPage - 1) * JOBS_PER_PAGE, primaryPage * JOBS_PER_PAGE);
                const primaryStart = (primaryPage - 1) * JOBS_PER_PAGE + 1;
                const primaryEnd = Math.min(primaryPage * JOBS_PER_PAGE, primaryJobs.length);
                return (
                  <section aria-labelledby="primary-jobs" className="mb-10">
                    <SectionHeader
                      id="primary-jobs"
                      title={primarySectionTitle}
                      subtitle={primaryJobs.length > 0
                        ? `Showing ${primaryStart}–${primaryEnd} of ${primaryJobs.length} jobs matching your ${userDomainLabel || "domain"} profile`
                        : `No strong matches in ${userDomainLabel || "your domain"} yet`}
                      page={primaryPage}
                      totalPages={totalPrimaryPages}
                    />
                    {primaryJobs.length > 0 ? (
                      <>
                        <div className="space-y-3">
                          {visible(primarySlice).map(job => <JobCard key={job.id} job={job} {...cardProps} feedback={feedbackFor(job)} />)}
                        </div>
                        <Pager page={primaryPage} totalPages={totalPrimaryPages}
                          onChange={n => { setPrimaryPage(n); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                      </>
                    ) : (
                      <EmptyState icon={Search} title={`No strong matches in ${userDomainLabel || "your domain"} yet`}>
                        Try a wider location, or check back later: new jobs are fetched every 15 minutes. Other tech roles near you are listed below.
                      </EmptyState>
                    )}
                  </section>
                );
              })()}

              {/* ── Cross-domain ── */}
              {showCrossDomain && crossDomainJobs.length > 0 && (() => {
                const totalCrossPages = Math.ceil(crossDomainJobs.length / JOBS_PER_PAGE);
                const crossSlice = crossDomainJobs.slice((crossPage - 1) * JOBS_PER_PAGE, crossPage * JOBS_PER_PAGE);
                const crossStart = (crossPage - 1) * JOBS_PER_PAGE + 1;
                const crossEnd = Math.min(crossPage * JOBS_PER_PAGE, crossDomainJobs.length);
                return (
                  <section aria-labelledby="cross-jobs" className="mb-10">
                    <SectionHeader
                      id="cross-jobs"
                      title="Other tech roles near you"
                      subtitle={`Outside your main domain. Showing ${crossStart}–${crossEnd} of ${crossDomainJobs.length} jobs`}
                      page={crossPage}
                      totalPages={totalCrossPages}
                    />
                    <div className="space-y-3">
                      {visible(crossSlice).map(job => <JobCard key={job.id} job={job} {...cardProps} feedback={feedbackFor(job)} />)}
                    </div>
                    <Pager page={crossPage} totalPages={totalCrossPages} onChange={setCrossPage} />
                  </section>
                );
              })()}
            </>
          ) : (
            <>
              {/* ── Anonymous / no domain data ── */}
              <div className="space-y-3">
                {visible(feedJobs).map(job => <JobCard key={job.id} job={job} {...cardProps} feedback={feedbackFor(job)} />)}
              </div>
              <Pager page={page} totalPages={Math.ceil(totalJobs / (user?.id ? 50 : 40))} onChange={handlePageChange} />
            </>
          )}
        </TabsContent>

        {/* ═══════════════ TRACKED ═══════════════ */}
        <TabsContent value="tracked" className="mt-0 outline-none">
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
            {displayStats.map(stat => {
              const Icon = STAT_ICONS[stat.label] ?? ListChecks;
              return (
                <div key={stat.label} className="bg-white/90 border border-border rounded-2xl shadow-sm px-4 py-3">
                  <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" /> {stat.label}
                  </dt>
                  <dd className="mt-1 text-2xl font-display font-bold text-foreground num">{stat.value}</dd>
                </div>
              );
            })}
          </dl>

          {loadingTracked ? (
            <div className="flex items-center justify-center py-20 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin" aria-label="Loading tracked jobs" />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start pb-10">
              {COLUMNS.map(col => {
                const colJobs = trackedJobs.filter(j => j.status === col.status);
                return (
                  <section key={col.name} aria-label={`${col.name} jobs`} className="bg-gray-100/70 border border-border rounded-2xl p-3">
                    <header className="flex items-center gap-2 px-1 mb-3">
                      <span className={`w-2 h-2 rounded-full ${col.dot}`} aria-hidden="true" />
                      <h3 className="text-sm font-bold text-foreground">{col.name}</h3>
                      <span className="ml-auto text-xs font-semibold text-muted-foreground num">{colJobs.length}</span>
                    </header>
                    <div className="space-y-3">
                      {colJobs.map(job => (
                        <article key={job.id} className="bg-white border border-border rounded-xl shadow-sm p-4">
                          <div className="flex items-start gap-3">
                            <CompanyMark name={job.company} size="sm" />
                            <div className="min-w-0 flex-1">
                              <h4 className="text-sm font-semibold text-foreground leading-snug line-clamp-2">{job.role}</h4>
                              <p className="text-sm text-muted-foreground truncate">{job.company}</p>
                            </div>
                            <button type="button" onClick={() => toggleStar(job.id, job.starred)} aria-pressed={job.starred}
                              aria-label={job.starred ? "Unstar" : "Star"}
                              className="w-8 h-8 -mr-1 -mt-1 inline-flex items-center justify-center rounded-md hover:bg-gray-100 shrink-0">
                              <Star className={`w-[18px] h-[18px] ${job.starred ? "text-amber-500 fill-amber-400" : "text-gray-500"}`} aria-hidden="true" />
                            </button>
                          </div>
                          <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                            <li className="flex items-center gap-1.5 min-w-0"><MapPin className="w-4 h-4 shrink-0" aria-hidden="true" /><span className="truncate">{job.location}</span></li>
                            <li className="flex items-center gap-1.5 min-w-0"><Wallet className="w-4 h-4 shrink-0" aria-hidden="true" /><span className="truncate">{job.salary}</span></li>
                          </ul>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            {job.match_score ? <Chip tone="success">{job.match_score}% match</Chip> : <span />}
                            <span className="text-xs text-muted-foreground inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden="true" /> {formatTimeAgo(job.created_at)}</span>
                          </div>
                          <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
                            <Button variant="ghost" size="sm" className="-ml-2"
                              onClick={() => { const prompt = `Act as my AI interview coach for the **${job.role}** role at **${job.company}**. Ask me a typical interview question.`; navigate(`/dashboard/chat?prompt=${encodeURIComponent(prompt)}`); }}>
                              <Bot /> AI coach
                            </Button>
                            <Button asChild variant="ghost" size="sm" className="-mr-2">
                              <a href={job.job_url || "#"} target={job.job_url ? "_blank" : "_self"} rel="noreferrer"
                                onClick={e => { if (!job.job_url) { e.preventDefault(); toast.error("No link available"); } }}>
                                <ExternalLink /> View JD
                              </a>
                            </Button>
                          </div>
                        </article>
                      ))}
                      {colJobs.length === 0 && (
                        <p className="border border-dashed border-gray-300 rounded-xl px-4 py-8 text-center text-sm text-muted-foreground">No jobs here yet</p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <JobDetailSheet
        job={selectedJob}
        open={selectedJob !== null}
        onOpenChange={open => { if (!open) setSelectedJob(null); }}
        feedback={selectedJob ? feedbackFor(selectedJob) : null}
        formatSalary={formatSalary}
        onApplyClick={j => { logJobEvent("apply", j.id, { score: j.relevance_score }); rememberApply(j as JobListing); }}
        onSave={j => saveToTracked(j as JobListing)}
        onToggleLike={j => toggleLike(j as JobListing)}
        onDislike={(j, reason) => dismissJob(j as JobListing, reason)}
        onMarkApplied={j => { void markApplied(j as JobListing); }}
      />
      {user?.id && (
        <JobPreferencesDialog
          open={prefsOpen}
          onOpenChange={setPrefsOpen}
          initial={prefs}
          suggestions={prefSuggestions}
          onSaved={onPreferencesSaved}
        />
      )}
    </div>
  );
}
