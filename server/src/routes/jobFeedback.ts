// ═══════════════════════════════════════════════════════════════
// Job feedback — the user's persistent verdict on a recommendation.
//
//   like      → shows in the Liked tab
//   dislike   → hidden from the feed for good (with an optional reason)
//   applied   → shows in the Applied tab
//
// One row per (user, job); a new verdict replaces the old one.
// Telemetry (job_interactions) is separate and still records the raw
// click/save/dismiss events.
// ═══════════════════════════════════════════════════════════════

import { Router, Response } from "express";
import rateLimit from "express-rate-limit";
import { supabaseAdmin } from "../config/supabase.js";
import { authenticateToken, AuthRequest } from "../middleware/auth.js";
import { normalizeFeedback, isValidJobId } from "../services/jobInsights.js";

const router = Router();
router.use(authenticateToken);

const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many feedback requests." },
});

const MAX_ITEMS = 500;

// GET /api/job-feedback — every verdict for the current user, newest first
router.get("/", async (req: AuthRequest, res: Response) => {
    try {
        const { data, error } = await supabaseAdmin
            .from("job_feedback")
            .select("job_id, action, reason, job_snapshot, updated_at")
            .eq("user_id", req.user!.userId)
            .order("updated_at", { ascending: false })
            .limit(MAX_ITEMS);

        if (error) {
            console.error("[JobFeedback] read failed:", error.message);
            res.status(500).json({ error: "Could not load job feedback" });
            return;
        }
        res.json({ items: data ?? [] });
    } catch (err: any) {
        console.error("[JobFeedback] GET error:", err?.message);
        res.status(500).json({ error: "Internal server error" });
    }
});

// PUT /api/job-feedback — { job_id, action, reason?, job? }
router.put("/", writeLimiter, async (req: AuthRequest, res: Response) => {
    try {
        const input = normalizeFeedback(req.body);
        if (!input.ok) {
            res.status(400).json({ error: input.error });
            return;
        }

        const { error } = await supabaseAdmin
            .from("job_feedback")
            .upsert(
                {
                    user_id: req.user!.userId,
                    job_id: input.job_id,
                    action: input.action,
                    reason: input.reason,
                    job_snapshot: input.job_snapshot,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: "user_id,job_id" },
            );

        if (error) {
            console.error("[JobFeedback] write failed:", error.message);
            res.status(500).json({ error: "Could not save job feedback" });
            return;
        }
        res.json({ job_id: input.job_id, action: input.action, reason: input.reason });
    } catch (err: any) {
        console.error("[JobFeedback] PUT error:", err?.message);
        res.status(500).json({ error: "Internal server error" });
    }
});

// DELETE /api/job-feedback/:jobId — undo a verdict
router.delete("/:jobId", writeLimiter, async (req: AuthRequest, res: Response) => {
    const jobId = req.params.jobId;
    if (!isValidJobId(jobId)) {
        res.status(400).json({ error: "Invalid job_id" });
        return;
    }
    try {
        const { error } = await supabaseAdmin
            .from("job_feedback")
            .delete()
            .eq("user_id", req.user!.userId)
            .eq("job_id", jobId);

        if (error) {
            console.error("[JobFeedback] delete failed:", error.message);
            res.status(500).json({ error: "Could not remove job feedback" });
            return;
        }
        res.status(204).end();
    } catch (err: any) {
        console.error("[JobFeedback] DELETE error:", err?.message);
        res.status(500).json({ error: "Internal server error" });
    }
});

export default router;
