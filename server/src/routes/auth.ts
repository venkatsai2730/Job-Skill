import { Router, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { supabaseAdmin, createAuthClient } from "../config/supabase.js";

const router = Router();

// Supabase reports connectivity failures (paused/deleted project, DNS failure,
// container with no egress) as a plain "fetch failed". Forwarding that as a 400
// makes it look like a bad email/password, so map it to 503 with an actionable
// message instead.
function isAuthProviderUnreachable(err: any): boolean {
    const code = err?.cause?.code || err?.code;
    const message = `${err?.message ?? ""} ${err?.cause?.message ?? ""}`;
    return (
        ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(code) ||
        /fetch failed|getaddrinfo|network|socket hang up/i.test(message)
    );
}

/** Returns true when it already sent a 503 for an unreachable Supabase project. */
function sendAuthProviderError(res: Response, error: any, context: string): boolean {
    if (!isAuthProviderUnreachable(error)) return false;

    const reason = error?.cause?.code || error?.cause?.message || error?.message;
    console.error(
        `[auth] ${context} failed: Supabase is unreachable (${reason}). ` +
        `Check SUPABASE_URL / SUPABASE_SERVICE_KEY in server/.env — the project may be paused or deleted.`
    );
    res.status(503).json({
        error: "Authentication service is unavailable: the configured Supabase project cannot be reached. " +
            "Check the server's SUPABASE_URL and that the project is running.",
    });
    return true;
}

// Generate JWT token
const generateToken = (userId: string, email: string): string => {
    return jwt.sign({ userId, email }, process.env.JWT_SECRET!, {
        expiresIn: "7d",
    });
};

// POST /api/auth/signup
router.post("/signup", async (req: Request, res: Response) => {
    try {
        const { email, password, fullName } = req.body;

        if (!email || !password) {
            res.status(400).json({ error: "Email and password are required" });
            return;
        }

        const generateReferralCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();
        const refCode = generateReferralCode();

        // Create user via Supabase Admin (skips email verification)
        const { data, error } = await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true, // Auto-confirm — no verification email
            user_metadata: { 
                full_name: fullName || "",
                referral_code: refCode,
                referred_by: req.body.referredBy || null 
            },
        });

        if (error) {
            // Handle duplicate user
            if (error.message.includes("already been registered")) {
                res.status(409).json({ error: "An account with this email already exists. Try signing in." });
                return;
            }
            if (sendAuthProviderError(res, error, "signup")) return;
            res.status(400).json({ error: error.message });
            return;
        }

        const token = generateToken(data.user.id, email);

        res.json({
            token,
            user: {
                id: data.user.id,
                email: data.user.email,
                fullName: data.user.user_metadata?.full_name || "",
            },
        });
    } catch (error: any) {
        if (sendAuthProviderError(res, error, "signup")) return;
        console.error("Signup error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

// POST /api/auth/login
router.post("/login", async (req: Request, res: Response) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            res.status(400).json({ error: "Email and password are required" });
            return;
        }

        // Verify credentials via Supabase. Use an isolated client so the resulting
        // user session never leaks onto shared supabaseAdmin (see config/supabase.ts).
        const { data, error } = await createAuthClient().auth.signInWithPassword({
            email,
            password,
        });

        if (error) {
            if (error.message.includes("Invalid login credentials")) {
                res.status(401).json({ error: "Invalid email or password" });
                return;
            }
            if (sendAuthProviderError(res, error, "login")) return;
            res.status(400).json({ error: error.message });
            return;
        }

        const token = generateToken(data.user.id, email);

        res.json({
            token,
            user: {
                id: data.user.id,
                email: data.user.email,
                fullName: data.user.user_metadata?.full_name || "",
            },
        });
    } catch (error: any) {
        if (sendAuthProviderError(res, error, "login")) return;
        console.error("Login error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

// POST /api/auth/google
router.post("/google", async (req: Request, res: Response) => {
    try {
        const redirectTo = req.body.redirectTo || process.env.CLIENT_URL + "/dashboard";

        const { data, error } = await createAuthClient().auth.signInWithOAuth({
            provider: "google",
            options: {
                redirectTo,
                queryParams: {
                    prompt: "select_account",
                },
            },
        });

        if (error) {
            if (sendAuthProviderError(res, error, "google-oauth")) return;
            res.status(400).json({ error: error.message });
            return;
        }

        res.json({ url: data.url });
    } catch (error: any) {
        if (sendAuthProviderError(res, error, "google-oauth")) return;
        console.error("Google auth error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

// POST /api/auth/logout
router.post("/logout", async (req: Request, res: Response) => {
    try {
        const authHeader = req.headers.authorization;
        const token = authHeader?.split(" ")[1];
        if (token) {
            try {
                const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
                await supabaseAdmin.auth.admin.signOut(decoded.userId);
            } catch { /* invalid token — still respond success */ }
        }
        res.json({ message: "Signed out successfully" });
    } catch (error: any) {
        console.error("Logout error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

// POST /api/auth/google/callback
router.post("/google/callback", async (req: Request, res: Response) => {
    try {
        const { access_token, refresh_token } = req.body;

        if (!access_token) {
            res.status(400).json({ error: "Access token required" });
            return;
        }

        // Get user from Supabase session
        const { data: { user }, error } = await supabaseAdmin.auth.getUser(access_token);

        if (error || !user) {
            if (error && sendAuthProviderError(res, error, "google-callback")) return;
            res.status(401).json({ error: "Invalid Google session" });
            return;
        }

        const token = generateToken(user.id, user.email!);

        res.json({
            token,
            user: {
                id: user.id,
                email: user.email,
                fullName: user.user_metadata?.full_name || user.user_metadata?.name || "",
            },
        });
    } catch (error: any) {
        console.error("Google callback error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

// GET /api/auth/me — get current user from JWT
router.get("/me", async (req: Request, res: Response) => {
    try {
        const authHeader = req.headers.authorization;
        const token = authHeader?.split(" ")[1];

        if (!token) {
            res.status(401).json({ error: "No token provided" });
            return;
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
            userId: string;
            email: string;
        };

        // Fetch profile from DB
        const { data: profile } = await supabaseAdmin
            .from("profiles")
            .select("*")
            .eq("user_id", decoded.userId)
            .single();

        res.json({
            user: {
                id: decoded.userId,
                email: decoded.email,
                fullName: profile?.display_name || "",
                plan: profile?.plan || "free",
                dailyCreditsUsed: profile?.daily_credits_used || 0,
                dailyCreditsLimit: profile?.daily_credits_limit || 5,
            },
        });
    } catch (error: any) {
        res.status(403).json({ error: "Invalid or expired token" });
    }
});

// POST /api/auth/forgot-password
router.post("/forgot-password", async (req: Request, res: Response) => {
    try {
        const { email } = req.body;

        if (!email) {
            res.status(400).json({ error: "Email is required" });
            return;
        }

        const redirectTo = (process.env.CLIENT_URL || "http://localhost:5173") + "/auth";

        await supabaseAdmin.auth.resetPasswordForEmail(email, {
            redirectTo,
        });

        // Always return success to prevent email enumeration
        res.json({ message: "If an account exists with this email, a password reset link has been sent." });
    } catch (error: any) {
        if (sendAuthProviderError(res, error, "forgot-password")) return;
        console.error("Forgot password error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

// POST /api/auth/change-password — requires JWT auth
router.post("/change-password", async (req: Request, res: Response) => {
    try {
        const authHeader = req.headers.authorization;
        const token = authHeader?.split(" ")[1];

        if (!token) {
            res.status(401).json({ error: "No token provided" });
            return;
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
            userId: string;
            email: string;
        };

        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            res.status(400).json({ error: "Current and new passwords are required" });
            return;
        }

        if (newPassword.length < 6) {
            res.status(400).json({ error: "New password must be at least 6 characters" });
            return;
        }

        // Verify current password by attempting sign in. Isolated client so the
        // session never leaks onto shared supabaseAdmin (see config/supabase.ts).
        const { error: signInError } = await createAuthClient().auth.signInWithPassword({
            email: decoded.email,
            password: currentPassword,
        });

        if (signInError) {
            if (sendAuthProviderError(res, signInError, "change-password")) return;
            res.status(401).json({ error: "Current password is incorrect" });
            return;
        }

        // Update password via admin API
        const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
            decoded.userId,
            { password: newPassword }
        );

        if (updateError) {
            if (sendAuthProviderError(res, updateError, "change-password")) return;
            res.status(400).json({ error: updateError.message });
            return;
        }

        res.json({ message: "Password updated successfully" });
    } catch (error: any) {
        if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
            res.status(403).json({ error: "Invalid or expired token" });
            return;
        }
        if (sendAuthProviderError(res, error, "change-password")) return;
        console.error("Change password error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

export default router;
