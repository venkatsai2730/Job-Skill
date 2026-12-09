import { useEffect, useId, useState } from "react";
import { X, Plus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  type JobPreferences, type WorkModel, type JobType,
  jobFeedApi, WORK_MODEL_LABELS, JOB_TYPE_LABELS,
} from "@/lib/jobFeed";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: JobPreferences;
  suggestions: { roles: string[]; locations: string[] };
  onSaved: (prefs: JobPreferences) => void;
}

const MAX_TAGS = 5;
const LABEL_CLS = "block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2";
const INPUT_CLS =
  "w-full h-10 bg-white border border-input rounded-lg px-3 text-sm text-slate-800 placeholder:text-gray-500 " +
  "focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

function TagInput({ label, placeholder, values, onChange, suggestions }: {
  label: string; placeholder: string; values: string[]; onChange: (v: string[]) => void; suggestions: string[];
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const v = raw.trim();
    if (v.length < 2 || values.length >= MAX_TAGS) return;
    if (values.some(x => x.toLowerCase() === v.toLowerCase())) return;
    onChange([...values, v.slice(0, 80)]);
    setDraft("");
  };
  const unused = suggestions.filter(s => !values.some(v => v.toLowerCase() === s.toLowerCase())).slice(0, 4);

  return (
    <div>
      <label htmlFor={id} className={LABEL_CLS}>{label} <span className="normal-case tracking-normal font-normal">(up to {MAX_TAGS})</span></label>
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {values.map(v => (
            <span key={v} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-md bg-blue-50 border border-blue-200 text-sm font-medium text-blue-700">
              {v}
              <button type="button" onClick={() => onChange(values.filter(x => x !== v))} aria-label={`Remove ${v}`}
                className="w-5 h-5 inline-flex items-center justify-center rounded hover:bg-blue-100">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      {values.length < MAX_TAGS && (
        <div className="flex gap-2">
          <input id={id} value={draft} onChange={e => setDraft(e.target.value)} placeholder={placeholder}
            onKeyDown={e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(draft); } }}
            className={INPUT_CLS} />
          <Button type="button" variant="outline" size="icon" onClick={() => add(draft)} aria-label={`Add to ${label.toLowerCase()}`}>
            <Plus />
          </Button>
        </div>
      )}
      {unused.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs text-muted-foreground">
          From your résumé:
          {unused.map(s => (
            <button type="button" key={s} onClick={() => add(s)}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-dashed border-gray-300 text-sm text-slate-700 hover:border-blue-500 hover:text-blue-600">
              <Plus className="w-3 h-3" aria-hidden="true" /> {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ToggleGroup<T extends string>({ label, options, labels, values, onChange }: {
  label: string; options: readonly T[]; labels: Record<T, string>; values: T[]; onChange: (v: T[]) => void;
}) {
  return (
    <fieldset>
      <legend className={LABEL_CLS}>{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(o => {
          const on = values.includes(o);
          return (
            <button type="button" key={o} aria-pressed={on}
              onClick={() => onChange(on ? values.filter(v => v !== o) : [...values, o])}
              className={`h-8 px-3 rounded-lg border text-sm font-medium transition-colors ${on ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-700 border-border hover:border-blue-300"}`}>
              {labels[o]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const WORK_MODEL_OPTIONS: readonly WorkModel[] = ["remote", "hybrid", "onsite"];
const JOB_TYPE_OPTIONS: readonly JobType[] = ["full-time", "part-time", "contract", "internship", "temporary"];

export function JobPreferencesDialog({ open, onOpenChange, initial, suggestions, onSaved }: Props) {
  const [prefs, setPrefs] = useState<JobPreferences>(initial);
  const [salary, setSalary] = useState(initial.min_salary ? String(initial.min_salary) : "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setPrefs(initial);
      setSalary(initial.min_salary ? String(initial.min_salary) : "");
    }
  }, [open, initial]);

  const set = <K extends keyof JobPreferences>(k: K, v: JobPreferences[K]) => setPrefs(p => ({ ...p, [k]: v }));

  const save = async () => {
    const n = Number(salary);
    const next: JobPreferences = { ...prefs, min_salary: salary && Number.isFinite(n) && n > 0 ? Math.floor(n) : null };
    setSaving(true);
    try {
      const res = await jobFeedApi.savePreferences(next);
      toast.success("Job preferences saved. Refreshing your matches.");
      onSaved(res.preferences);
      onOpenChange(false);
    } catch {
      toast.error("Could not save preferences. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl text-foreground">Job preferences</DialogTitle>
          <DialogDescription>
            Jobs that meet these rank first, and each job's fit score explains how it compares.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-2">
          <TagInput label="Target roles" placeholder="e.g. Data Scientist" values={prefs.desired_roles}
            onChange={v => set("desired_roles", v)} suggestions={suggestions.roles} />
          <TagInput label="Preferred locations" placeholder="e.g. Hyderabad" values={prefs.desired_locations}
            onChange={v => set("desired_locations", v)} suggestions={suggestions.locations} />
          <ToggleGroup label="Work model" options={WORK_MODEL_OPTIONS} labels={WORK_MODEL_LABELS}
            values={prefs.work_models} onChange={v => set("work_models", v)} />
          <ToggleGroup label="Job type" options={JOB_TYPE_OPTIONS} labels={JOB_TYPE_LABELS}
            values={prefs.job_types} onChange={v => set("job_types", v)} />

          <div>
            <label htmlFor="pref-min-salary" className={LABEL_CLS}>Minimum annual salary</label>
            <input id="pref-min-salary" type="number" min="0" step="10000" value={salary} onChange={e => setSalary(e.target.value)}
              placeholder="e.g. 1200000" className={`${INPUT_CLS} num`} />
            <p className="text-xs text-muted-foreground mt-1.5">In the listing's currency. Jobs that don't list a salary are still shown.</p>
          </div>

          <div className="divide-y divide-border border-y border-border">
            <div className="flex items-center justify-between gap-4 py-3">
              <div>
                <p id="pref-sponsor" className="text-sm font-semibold text-slate-800">I need visa sponsorship</p>
                <p className="text-xs text-muted-foreground mt-0.5">Jobs whose description says they don't sponsor are ranked lower.</p>
              </div>
              <Switch checked={prefs.needs_sponsorship} onCheckedChange={v => set("needs_sponsorship", v)} aria-labelledby="pref-sponsor" />
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <div>
                <p id="pref-alerts" className="text-sm font-semibold text-slate-800">New-match alerts</p>
                <p className="text-xs text-muted-foreground mt-0.5">At most one notification a day when strong new matches are posted.</p>
              </div>
              <Switch checked={prefs.alerts_enabled} onCheckedChange={v => set("alerts_enabled", v)} aria-labelledby="pref-alerts" />
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="animate-spin" />} Save preferences
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
