// ═══════════════════════════════════════════════════════════════
// Smart Notification Service — AI-filtered job alerts
// ═══════════════════════════════════════════════════════════════

import { supabaseAdmin } from "../config/supabase.js";

export interface Notification {
    id?: string;
    user_id: string;
    type: "job_match" | "application_update" | "system";
    title: string;
    message: string;
    data?: any;
    read: boolean;
    created_at?: string;
}

export async function createNotification(notification: Omit<Notification, "id" | "read" | "created_at">) {
    const { data, error } = await supabaseAdmin
        .from("notifications")
        .insert({ ...notification, read: false })
        .select()
        .single();

    if (error) {
        console.error("[Notifications] Failed to create:", error.message);
        return null;
    }
    return data;
}

export async function getUserNotifications(userId: string, limit = 20) {
    const { data, error } = await supabaseAdmin
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) throw new Error(error.message);
    return data || [];
}

export async function markAsRead(notificationId: string, userId: string) {
    const { error } = await supabaseAdmin
        .from("notifications")
        .update({ read: true })
        .eq("id", notificationId)
        .eq("user_id", userId);

    if (error) throw new Error(error.message);
}

export async function markAllRead(userId: string) {
    const { error } = await supabaseAdmin
        .from("notifications")
        .update({ read: true })
        .eq("user_id", userId)
        .eq("read", false);

    if (error) throw new Error(error.message);
}

export async function getUnreadCount(userId: string): Promise<number> {
    const { count, error } = await supabaseAdmin
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("read", false);

    if (error) return 0;
    return count || 0;
}

// ── New-match alerts ─────────────────────────────────────────
// At most one "new top matches" alert per user per ALERT_WINDOW, so a
// user who refreshes the feed all day isn't spammed. Fire-and-forget:
// callers must not await this on the request path.
const ALERT_WINDOW_MS = 20 * 60 * 60 * 1000;

export interface MatchAlertJob {
    id: string;
    title: string;
    company: string;
}

export async function maybeNotifyNewMatches(userId: string, jobs: MatchAlertJob[]): Promise<void> {
    if (jobs.length === 0) return;
    try {
        const since = new Date(Date.now() - ALERT_WINDOW_MS).toISOString();
        const { data, error } = await supabaseAdmin
            .from("notifications")
            .select("id")
            .eq("user_id", userId)
            .eq("type", "job_match")
            .gte("created_at", since)
            .limit(1);
        if (error || (data && data.length > 0)) return;

        const n = jobs.length;
        const top = jobs[0];
        await createNotification({
            user_id: userId,
            type: "job_match",
            title: `${n} new top match${n === 1 ? "" : "es"} for you`,
            message: `${top.title} at ${top.company}${n > 1 ? ` and ${n - 1} more` : ""}, posted in the last 24 hours.`,
            data: { job_ids: jobs.slice(0, 10).map(j => j.id), link: "/dashboard/jobs" },
        });
    } catch (err: any) {
        console.error("[Notifications] match alert failed:", err?.message);
    }
}
