-- ═══════════════════════════════════════════════════════════════
-- Job preferences + persistent job feedback
--
-- 1. user_profiles gains EXPLICIT job preferences. These are separate
--    from target_roles / preferred_locations on purpose: those two are
--    re-derived from the résumé on every upload (upsertUserProfileFromResume)
--    and would silently overwrite what the user chose.
--
-- 2. job_feedback stores the user's verdict on a job (like / dislike /
--    applied), one row per (user, job). Dislikes are excluded from the
--    feed; likes and applies power the Liked / Applied tabs. job_snapshot
--    holds public job facts only (title, company, url, salary) so those
--    tabs render after the listing leaves the feed.
--
-- DPDP note: behavioural data about identifiable users. Keep it covered
-- by the retention policy and delete it with the account (the FK below
-- cascades for job_feedback).
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS desired_roles      TEXT[]  DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS desired_locations  TEXT[]  DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS work_models        TEXT[]  DEFAULT '{}',   -- remote | hybrid | onsite
    ADD COLUMN IF NOT EXISTS job_types          TEXT[]  DEFAULT '{}',   -- full-time | part-time | contract | internship | temporary
    ADD COLUMN IF NOT EXISTS min_salary         INT,
    ADD COLUMN IF NOT EXISTS needs_sponsorship  BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS alerts_enabled     BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS preferences_updated_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS job_feedback (
    id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    job_id        TEXT NOT NULL,
    action        TEXT NOT NULL CHECK (action IN ('like', 'dislike', 'applied')),
    reason        TEXT,
    job_snapshot  JSONB,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_job_feedback_user_action ON job_feedback(user_id, action);

-- Server-side access only (service-role key bypasses RLS). RLS with an
-- owner-only read policy so a leaked anon key exposes nothing, and a
-- signed-in client can at most read its own rows.
ALTER TABLE job_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own job feedback" ON job_feedback;
CREATE POLICY "Users read own job feedback"
    ON job_feedback FOR SELECT
    USING (auth.uid() = user_id);

-- Job-match alerts look up "did we already notify this user today?".
CREATE INDEX IF NOT EXISTS idx_notifications_user_type_created
    ON notifications(user_id, type, created_at DESC);
