import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY!;

// Admin client with service role key — full DB access, bypasses RLS.
//
// IMPORTANT: never run user session-setting auth calls (signInWithPassword,
// signInWithOAuth, setSession, verifyOtp…) on this shared instance. Those store
// an in-memory session on the client, and supabase-js then sends that user's
// `authenticated` JWT — instead of the service_role key — on every subsequent
// `.from()` query. That silently downgrades this client to a regular user, so
// writes to RLS-protected tables (resumes, jobs, …) start failing with
// "new row violates row-level security policy". Use createAuthClient() for
// those flows so this instance stays pure service_role.
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
        autoRefreshToken: false,
        persistSession: false,
    },
});

// Throwaway client for user-session auth flows (signInWithPassword, OAuth, etc.).
// Isolated per call and discarded afterwards, so the session it captures never
// leaks onto the shared supabaseAdmin client. See the note above for why.
export function createAuthClient() {
    return createClient(supabaseUrl, supabaseServiceKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
        },
    });
}

// One-shot boot probe. A paused/deleted Supabase project (or a container with
// no DNS egress) makes every auth and DB call fail with the opaque
// "fetch failed"; checking once at startup names the real problem in the logs.
export async function checkSupabaseReachability(): Promise<void> {
    const url = `${supabaseUrl.replace(/\/$/, "")}/auth/v1/health`;
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (res.status >= 500) {
            console.warn(
                `[supabase] ${url} returned HTTP ${res.status} — the project may be paused. ` +
                `Auth and DB queries will fail until it is resumed.`
            );
        }
    } catch (err: any) {
        const reason = err?.cause?.code || err?.cause?.message || err?.message || "unknown";
        console.error(
            `[supabase] Cannot reach ${url} (${reason}). ` +
            `Login, signup and all DB queries will fail. ` +
            `Check SUPABASE_URL in server/.env — the project may be paused or deleted.`
        );
    }
}
