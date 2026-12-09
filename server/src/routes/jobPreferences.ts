// ═══════════════════════════════════════════════════════════════
// Job preferences — what the user explicitly wants from the feed
// (target roles, locations, work model, job type, salary floor,
// sponsorship, alerts). Stored on user_profiles; see migration
// 20261209000000_job_preferences_feedback.sql.
// ═══════════════════════════════════════════════════════════════

import { Router, Response } from "express";
import { supabaseAdmin } from "../config/supabase.js";
import { authenticateToken, AuthRequest } from "../middleware/auth.js";
import { normalizePreferences, preferencesFromRow, hasPreferences, PREFERENCE_COLUMNS } from "../services/jobInsights.js";

const router = Router();
router.use(authenticateToken);

// GET /api/job-preferences
router.get("/", async (req: AuthRequest, res: Response) => {
    try {
        const { data, error } = await supabaseAdmin
            .from("user_profiles")
            .select(`${PREFERENCE_COLUMNS}, target_roles, preferred_locations`)
            .eq("user_id", req.user!.userId)
            .maybeSingle();

        if (error) {
            console.error("[JobPreferences] read failed:", error.message);
            res.status(500).json({ error: "Could not load job preferences" });
            return;
        }

        const preferences = preferencesFromRow(data);
        res.json({
            preferences,
            is_set: hasPreferences(preferences),
            updated_at: data?.preferences_updated_at ?? null,
            // Résumé-derived values, offered as suggestions in the UI.
            suggestions: {
                roles: (data?.target_roles as string[] | null) ?? [],
                locations: (data?.preferred_locations as string[] | null) ?? [],
            },
        });
    } catch (err: any) {
        console.error("[JobPreferences] GET error:", err?.message);
        res.status(500).json({ error: "Internal server error" });
    }
});

// PUT /api/job-preferences — full replace of the preference fields
router.put("/", async (req: AuthRequest, res: Response) => {
    try {
        const preferences = normalizePreferences(req.body);
        const { error } = await supabaseAdmin
            .from("user_profiles")
            .upsert(
                {
                    user_id: req.user!.userId,
                    ...preferences,
                    preferences_updated_at: new Date().toISOString(),
                },
                { onConflict: "user_id" },
            );

        if (error) {
            console.error("[JobPreferences] write failed:", error.message);
            res.status(500).json({ error: "Could not save job preferences" });
            return;
        }
        res.json({ preferences, is_set: hasPreferences(preferences) });
    } catch (err: any) {
        console.error("[JobPreferences] PUT error:", err?.message);
        res.status(500).json({ error: "Internal server error" });
    }
});

export default router;
