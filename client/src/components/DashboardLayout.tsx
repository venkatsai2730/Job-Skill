import { Link, useLocation, useNavigate, Outlet } from "react-router-dom";
import {
  Shield, LayoutDashboard, MessageSquare, Briefcase, FileText,
  Linkedin, Settings, LogOut, ChevronDown, Bell,
  Kanban, Sparkles, Users, Building2, Chrome, MoreHorizontal,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NavItem = { label: string; icon: React.ComponentType<{ className?: string }>; path: string };

// Primary destinations stay in the bar; the rest live under "More" so the bar
// never overflows on a 1280px laptop.
const primaryNav: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
  { label: "Jobs", icon: Briefcase, path: "/dashboard/jobs" },
  { label: "Pipeline", icon: Kanban, path: "/dashboard/applications" },
  { label: "Resume", icon: FileText, path: "/dashboard/resume" },
  { label: "Interview", icon: Sparkles, path: "/dashboard/interview-prep" },
  { label: "AI Chat", icon: MessageSquare, path: "/dashboard/chat" },
];
const moreNav: NavItem[] = [
  { label: "Networking", icon: Users, path: "/dashboard/networking" },
  { label: "Companies", icon: Building2, path: "/dashboard/companies" },
  { label: "LinkedIn", icon: Linkedin, path: "/dashboard/linkedin" },
  { label: "Extension", icon: Chrome, path: "/dashboard/extension" },
];
const mobileNav: NavItem[] = primaryNav.slice(0, 4);
const mobileMore: NavItem[] = [...primaryNav.slice(4), ...moreNav];

const DashboardLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    const load = () => api.get<{ count: number }>("/api/notifications/unread-count")
      .then(d => setUnreadCount(d.count)).catch(() => {});
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, [user]);

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth");
  };

  const isActive = (path: string) => location.pathname === path;
  const moreActive = moreNav.some(i => isActive(i.path));
  const mobileMoreActive = mobileMore.some(i => isActive(i.path));

  const displayName = user?.fullName || user?.email?.split("@")[0] || "User";
  const initials = displayName.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2);
  const used = user?.dailyCreditsUsed ?? 0;
  const limit = user?.dailyCreditsLimit ?? 5;

  return (
    <div className="min-h-screen bg-bg-page flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:bg-gold focus:text-brand-800 focus:px-3 focus:py-2 focus:rounded-lg focus:font-semibold">
        Skip to content
      </a>

      {/* ── Top bar ── */}
      <header className="sticky top-0 z-50 bg-brand-800 text-white h-16 shrink-0">
        <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0 rounded-lg" aria-label="JobSkill AI home">
            <span className="w-9 h-9 rounded-lg bg-gold flex items-center justify-center">
              <Shield className="w-5 h-5 text-brand-800" aria-hidden="true" />
            </span>
            <span className="font-display font-bold text-base tracking-tight hidden sm:inline">JobSkill AI</span>
          </Link>

          <nav aria-label="Main" className="hidden md:flex items-stretch h-full flex-1 min-w-0 justify-center">
            {primaryNav.map(item => (
              <Link
                key={item.path}
                to={item.path}
                title={item.label}
                aria-current={isActive(item.path) ? "page" : undefined}
                className={`relative flex items-center gap-2 px-3 text-sm font-medium whitespace-nowrap transition-colors ${
                  isActive(item.path) ? "text-white" : "text-white/70 hover:text-white"
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="hidden lg:inline">{item.label}</span>
                {isActive(item.path) && <span className="absolute left-3 right-3 bottom-0 h-[3px] rounded-t bg-gold" aria-hidden="true" />}
              </Link>
            ))}
            <DropdownMenu>
              <DropdownMenuTrigger
                className={`relative flex items-center gap-1.5 px-3 text-sm font-medium outline-none transition-colors ${moreActive ? "text-white" : "text-white/70 hover:text-white"}`}
              >
                <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                <span className="hidden lg:inline">More</span>
                <ChevronDown className="w-3.5 h-3.5 hidden lg:block" aria-hidden="true" />
                {moreActive && <span className="absolute left-3 right-3 bottom-0 h-[3px] rounded-t bg-gold" aria-hidden="true" />}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center" className="w-52">
                {moreNav.map(item => (
                  <DropdownMenuItem key={item.path} asChild>
                    <Link to={item.path} className={`flex items-center gap-2.5 ${isActive(item.path) ? "font-semibold text-brand-800" : ""}`}>
                      <item.icon className="w-4 h-4" /> {item.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>

          <div className="flex items-center gap-2 lg:gap-3 shrink-0 ml-auto md:ml-0">
            <div className="hidden xl:flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white/10" title="AI credits used today">
              <span className="text-sm font-medium num whitespace-nowrap">{used}/{limit} credits</span>
              <span className="w-14 h-1.5 bg-white/20 rounded-full overflow-hidden" aria-hidden="true">
                <span className="block h-full bg-gold rounded-full" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
              </span>
            </div>

            <Link to="/pricing" className="hidden xl:inline text-sm font-semibold text-gold hover:underline underline-offset-4 whitespace-nowrap">
              Upgrade
            </Link>

            <button
              type="button"
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
              className="relative w-10 h-10 rounded-lg flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              <Bell className="w-5 h-5" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gold text-brand-800 text-xs font-bold leading-[18px] text-center num" aria-hidden="true">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-1.5 p-1 rounded-full outline-none hover:bg-white/10 transition-colors" aria-label="Account menu">
                <span className="w-8 h-8 rounded-full bg-brand-600 ring-1 ring-white/25 flex items-center justify-center font-display font-bold text-xs">
                  {initials}
                </span>
                <ChevronDown className="w-4 h-4 text-white/70 hidden sm:block" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="font-normal">
                  <p className="text-sm font-semibold text-brand-800 truncate">{displayName}</p>
                  <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/settings" className="flex items-center gap-2.5"><Settings className="w-4 h-4" /> Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="xl:hidden">
                  <Link to="/pricing" className="flex items-center gap-2.5"><Sparkles className="w-4 h-4" /> Upgrade ({used}/{limit} credits today)</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleSignOut} className="flex items-center gap-2.5 text-destructive focus:text-destructive">
                  <LogOut className="w-4 h-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* ── Mobile bottom nav ── */}
      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white border-t border-border grid grid-cols-5">
        {mobileNav.map(item => (
          <Link
            key={item.path}
            to={item.path}
            aria-current={isActive(item.path) ? "page" : undefined}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[56px] text-xs font-medium ${isActive(item.path) ? "text-brand-800" : "text-gray-500"}`}
          >
            {isActive(item.path) && <span className="absolute top-0 inset-x-4 h-[3px] rounded-b bg-gold" aria-hidden="true" />}
            <item.icon className="w-5 h-5" aria-hidden="true" />
            {item.label}
          </Link>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[56px] text-xs font-medium outline-none ${mobileMoreActive ? "text-brand-800" : "text-gray-500"}`}
          >
            {mobileMoreActive && <span className="absolute top-0 inset-x-4 h-[3px] rounded-b bg-gold" aria-hidden="true" />}
            <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
            More
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className="w-56 mb-2">
            {mobileMore.map(item => (
              <DropdownMenuItem key={item.path} asChild>
                <Link to={item.path} className={`flex items-center gap-2.5 py-2.5 ${isActive(item.path) ? "font-semibold text-brand-800" : ""}`}>
                  <item.icon className="w-4 h-4" /> {item.label}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>

      <main id="main" className="flex-1 pb-20 md:pb-0">
        <Outlet />
      </main>
    </div>
  );
};

export default DashboardLayout;
