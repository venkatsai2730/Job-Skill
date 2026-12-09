import { useEffect, useState } from "react";
import { ChevronDown, SlidersHorizontal, ArrowDownUp } from "lucide-react";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type FeedFilterState, type WorkModel, type JobType, type SeniorityLevel, type FeedSort,
  EMPTY_FILTERS, countActiveFilters,
  WORK_MODEL_LABELS, JOB_TYPE_LABELS, SENIORITY_LABELS, SORT_LABELS, POSTED_WITHIN_LABELS,
} from "@/lib/jobFeed";

interface Props {
  value: FeedFilterState;
  onChange: (next: FeedFilterState) => void;
  /** "Best fit" sorting needs a personal fit score, so it's hidden for anonymous users. */
  canSortByFit: boolean;
}

const WORK_MODELS: WorkModel[] = ["remote", "hybrid", "onsite"];
const JOB_TYPES: JobType[] = ["full-time", "part-time", "contract", "internship", "temporary"];
const LEVELS: SeniorityLevel[] = ["intern", "entry", "mid", "senior", "lead"];

// Shared control shape for every filter: 32px tall, 8px radius.
const BASE = "inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-sm font-medium transition-colors";
const TOGGLE_ON = "bg-brand-800 text-white border-brand-800";
const MENU_ON = "bg-brand-50 text-brand-800 border-brand-300";
const OFF = "bg-white text-ink border-border hover:border-brand-300";

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter(x => x !== item) : [...list, item];
}

function MenuLabel({ label, count, active }: { label: string; count?: number; active: boolean }) {
  return (
    <span className={`${BASE} ${active ? MENU_ON : OFF}`}>
      {label}{count ? <span className="num">({count})</span> : null} <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
    </span>
  );
}

function MultiFilter<T extends string>({ label, options, labels, selected, onChange }: {
  label: string; options: T[]; labels: Record<T, string>; selected: T[]; onChange: (v: T[]) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-lg outline-none"><MenuLabel label={label} count={selected.length} active={selected.length > 0} /></DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {options.map(o => (
          <DropdownMenuCheckboxItem key={o} checked={selected.includes(o)}
            onSelect={e => e.preventDefault()} onCheckedChange={() => onChange(toggle(selected, o))}>
            {labels[o]}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function FeedFilterBar({ value, onChange, canSortByFit }: Props) {
  const [salaryDraft, setSalaryDraft] = useState(value.minSalary);
  useEffect(() => setSalaryDraft(value.minSalary), [value.minSalary]);

  const set = <K extends keyof FeedFilterState>(k: K, v: FeedFilterState[K]) => onChange({ ...value, [k]: v });
  const active = countActiveFilters(value);
  const commitSalary = () => { if (salaryDraft !== value.minSalary) set("minSalary", salaryDraft.trim()); };
  const sorts = (Object.keys(SORT_LABELS) as FeedSort[]).filter(s => canSortByFit || s !== "match");

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-1">
        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" /> Filters
      </span>

      <div className="inline-flex gap-1" role="group" aria-label="Work model">
        {WORK_MODELS.map(m => {
          const on = value.workModels.includes(m);
          return (
            <button key={m} type="button" aria-pressed={on} onClick={() => set("workModels", toggle(value.workModels, m))}
              className={`${BASE} ${on ? TOGGLE_ON : OFF}`}>
              {WORK_MODEL_LABELS[m]}
            </button>
          );
        })}
      </div>

      <MultiFilter label="Job type" options={JOB_TYPES} labels={JOB_TYPE_LABELS} selected={value.jobTypes} onChange={v => set("jobTypes", v)} />
      <MultiFilter label="Experience level" options={LEVELS} labels={SENIORITY_LABELS} selected={value.seniority} onChange={v => set("seniority", v)} />

      <DropdownMenu>
        <DropdownMenuTrigger className="rounded-lg outline-none">
          <MenuLabel label={value.postedWithin ? POSTED_WITHIN_LABELS[value.postedWithin] : "Date posted"} active={!!value.postedWithin} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup value={value.postedWithin || "any"}
            onValueChange={v => set("postedWithin", (v === "any" ? "" : v) as FeedFilterState["postedWithin"])}>
            <DropdownMenuRadioItem value="any">Any time</DropdownMenuRadioItem>
            {(Object.keys(POSTED_WITHIN_LABELS) as Exclude<FeedFilterState["postedWithin"], "">[]).map(k => (
              <DropdownMenuRadioItem key={k} value={k}>{POSTED_WITHIN_LABELS[k]}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <label className={`${BASE} pr-1 cursor-text ${value.minSalary ? MENU_ON : OFF}`}>
        Min salary
        <input type="number" min="0" step="10000" value={salaryDraft} onChange={e => setSalaryDraft(e.target.value)}
          onBlur={commitSalary} onKeyDown={e => e.key === "Enter" && commitSalary()}
          placeholder="Any" aria-label="Minimum annual salary"
          className="w-24 h-6 bg-transparent px-1 text-sm num placeholder:text-gray-500 focus:outline-none focus:ring-0" />
      </label>

      <button type="button" aria-pressed={value.sponsorshipOnly} onClick={() => set("sponsorshipOnly", !value.sponsorshipOnly)}
        title="Only jobs whose description mentions visa sponsorship"
        className={`${BASE} ${value.sponsorshipOnly ? TOGGLE_ON : OFF}`}>
        Visa sponsorship
      </button>

      <div className="ml-auto flex items-center gap-3">
        {active > 0 && (
          <button type="button" onClick={() => onChange({ ...EMPTY_FILTERS, sort: value.sort })}
            className="text-sm font-medium text-brand-800 underline underline-offset-4 decoration-brand-300 hover:decoration-brand-800">
            Reset filters <span className="num">({active})</span>
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger className="rounded-lg outline-none" aria-label={`Sort by ${SORT_LABELS[value.sort]}`}>
            <span className={`${BASE} ${value.sort !== "recommended" ? MENU_ON : OFF}`}>
              <ArrowDownUp className="w-3.5 h-3.5" aria-hidden="true" /> {SORT_LABELS[value.sort]} <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Sort by</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup value={value.sort} onValueChange={v => set("sort", v as FeedSort)}>
              {sorts.map(s => <DropdownMenuRadioItem key={s} value={s}>{SORT_LABELS[s]}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
