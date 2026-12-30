import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3, Bell, BookOpenCheck, ChevronDown, ChevronRight, LayoutDashboard, LogOut,
  Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck, Sparkles, Sun, X
} from "lucide-react";
import { hasAdminRole } from "../api";
import { useAuth } from "../App";
import { useTheme } from "../ThemeContext";
import { TinyBlocksLogoMark } from "./TinyBlocksPreloader";
import tinyblocksLogo from "../../../tinyblocks-logo.jpg";

export function Brand({ inverse = false, compact = false }: { inverse?: boolean; compact?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded-xl">
      <TinyBlocksLogoMark className="h-8 w-8 shrink-0" />
      {!compact && <SeLogoMark className="h-8 w-auto shrink-0" />}
      {!compact && (
        <span className={`text-lg font-bold tracking-tight ${inverse ? "text-white" : "text-slate-900 dark:text-white"}`}>
          NSCT <span className={inverse ? "text-cyan-300" : "text-indigo-600 dark:text-indigo-400"}>PRO</span>
        </span>
      )}
    </Link>
  );
}

export function SeLogoMark({ className = "h-7 w-auto" }: { className?: string }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <img
        src="/logos/se.png"
        alt="Department of Software Engineering"
        onError={() => setImgFailed(true)}
        className={`${className} object-contain`}
      />
    );
  }

  return (
    <svg viewBox="0 0 64 64" className="h-7 w-7 shrink-0" aria-hidden="true">
      <polygon points="32,4 60,32 32,60 4,32" fill="#102a4c" />
      <polygon points="32,4 60,32 32,60" fill="#1474b8" />
      <path d="M46 14 L52 14 L52 20" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
      <circle cx="46" cy="14" r="1.8" fill="#38bdf8" />
      <text
        x="32"
        y="40"
        textAnchor="middle"
        fontFamily="Inter, sans-serif"
        fontWeight="900"
        fontSize="24"
        fill="#f8fafc"
        letterSpacing="-1"
      >
        SE
      </text>
    </svg>
  );
}

export function AppFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className="border-t border-slate-200/80 bg-white/70 px-5 py-4 backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#070d1f]/70 sm:px-7 lg:px-9">
      <div className={`mx-auto flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center ${compact ? "max-w-7xl" : "max-w-[1500px]"}`}>
        <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <SeLogoMark className="h-7 w-auto shrink-0" />
          <span>
            Initiated by <strong className="font-semibold text-slate-900 dark:text-white">Department of Software Engineering</strong>
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <TinyBlocksLogoMark className="h-5 w-5 shrink-0" />
          <span>
            Developed by <strong className="font-semibold text-slate-900 dark:text-white">TinyBlocks</strong>
          </span>
        </div>
      </div>
    </footer>
  );
}

export function PartnerLogos({ inverse = false }: { inverse?: boolean }) {
  const [stmuSrc, setStmuSrc] = useState("/logos/stmu.png");
  const [stmuError, setStmuError] = useState(false);
  const [tinyBlocksError, setTinyBlocksError] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-4">
      {/* STMU Logo */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 ${
          inverse
            ? "border-white/15 bg-white/10 text-white"
            : "border-slate-200/80 bg-[#0b1739] text-white dark:border-slate-800 dark:bg-white/10"
        }`}
      >
        {!stmuError ? (
          <img
            src={stmuSrc}
            alt="Shifa Tameer-e-Millat University"
            className="h-7 w-auto object-contain"
            onError={() => {
              if (stmuSrc === "/logos/stmu.png") {
                setStmuSrc("https://stmu.edu.pk/wp-content/uploads/2025/11/STMU-Signature-scaled.png");
              } else {
                setStmuError(true);
              }
            }}
          />
        ) : (
          <span className="text-xs font-bold tracking-wide text-[#0b1739]">STMU</span>
        )}
      </div>

      {/* SE Department Logo */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 ${
          inverse
            ? "border-white/15 bg-white/10 text-white"
            : "border-slate-200/80 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        }`}
      >
        <SeLogoMark className="h-7 w-auto shrink-0" />
        <span className="text-xs font-bold tracking-tight">Software Engineering</span>
      </div>

      {/* TinyBlocks Logo */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 ${
          inverse
            ? "border-white/15 bg-white/10 text-white"
            : "border-slate-200/80 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        }`}
      >
        {!tinyBlocksError ? (
          <span className="inline-flex items-center gap-2 text-xs font-bold tracking-tight">
            <img
              src={tinyblocksLogo}
              alt="TinyBlocks"
              className="h-7 w-7 rounded-lg object-cover"
              onError={() => setTinyBlocksError(true)}
            />
            TinyBlocks
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-tight">
            <svg viewBox="0 0 24 24" className="h-5 w-5 text-indigo-500" fill="currentColor" aria-hidden="true">
              <rect x="3" y="3" width="8" height="8" rx="2" />
              <rect x="13" y="3" width="8" height="8" rx="2" opacity="0.7" />
              <rect x="3" y="13" width="8" height="8" rx="2" opacity="0.7" />
              <rect x="13" y="13" width="8" height="8" rx="2" />
            </svg>
            TinyBlocks
          </span>
        )}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const isAdmin = hasAdminRole(user?.role);

  const links = useMemo(
    () => [
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Primary" },
      { to: "/practice", label: "Practice", icon: BookOpenCheck, group: "Primary" },
      ...(!isAdmin
        ? [{ to: "/prompt-assessments", label: "Prompt Assessments", icon: Sparkles, group: "Primary" }]
        : []),
      ...(isAdmin
        ? [
            { to: "/admin", label: "Administration", icon: ShieldCheck, group: "Management" },
            { to: "/admin/results", label: "Student performance", icon: BarChart3, group: "Management" },
            { to: "/admin/prompt-assessments", label: "AI Prompt Engineering Assessment", icon: Sparkles, group: "Management" },
            { to: "/admin/examinations", label: "Examination Management", icon: BookOpenCheck, group: "Management" }
          ]
        : [])
    ],
    [isAdmin]
  );

  const quickActions = useMemo(
    () => [
      ...links.map((item) => ({ label: item.label, to: item.to, hint: item.group })),
      { label: "Toggle appearance theme", to: "__theme__", hint: "Preference" }
    ],
    [links]
  );

  const filteredActions = quickActions.filter((item) =>
    item.label.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setNotificationsOpen(false);
        setProfileOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    const onClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-150 ${
      isActive
        ? "bg-gradient-to-r from-indigo-500/25 to-cyan-500/10 text-white shadow-sm ring-1 ring-indigo-400/30"
        : "text-slate-300 hover:bg-white/5 hover:text-white"
    }`;

  const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
      isActive
        ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
        : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
    }`;

  const initials =
    user?.fullName
      ?.split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "S";

  const firstName = user?.fullName?.split(/\s+/)[0] || "Learner";
  const formattedDate = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric"
  }).format(new Date());

  const pageTitle = (() => {
    const p = location.pathname;
    if (p.startsWith("/admin/examinations")) return "Examination Management";
    if (p.startsWith("/admin/prompt-assessments")) return "AI Prompt Engineering Assessment";
    if (p.startsWith("/admin/results")) return "Student Performance";
    if (p.startsWith("/admin")) return "Administration";
    if (p.startsWith("/nsct-examinations")) return "My NSCT Examinations";
    if (p.startsWith("/prompt-assessments")) return "Prompt Assessments";
    if (p.startsWith("/examinations")) return "Mock Examination";
    if (p.startsWith("/practice")) return "Practice";
    return "Dashboard";
  })();

  const primaryLinks = links.filter((l) => l.group === "Primary");
  const managementLinks = links.filter((l) => l.group === "Management");

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-slate-800/80 bg-[#070d1f] py-5 transition-all duration-200 lg:flex ${
          collapsed ? "w-[5.25rem] px-3" : "w-[17rem] px-5"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <Brand inverse compact={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>

        <div className="mt-8 flex-1 space-y-6 overflow-y-auto">
          <div>
            {!collapsed && (
              <p className="mb-2.5 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                Workspace
              </p>
            )}
            <nav className="space-y-1.5" aria-label="Primary navigation">
              {primaryLinks.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} title={collapsed ? label : undefined} className={linkClass}>
                  <Icon size={18} strokeWidth={1.8} className="shrink-0" />
                  {!collapsed && <span className="truncate">{label}</span>}
                </NavLink>
              ))}
            </nav>
          </div>

          {managementLinks.length > 0 && (
            <div>
              {!collapsed && (
                <p className="mb-2.5 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                  Administration
                </p>
              )}
              <nav className="space-y-1.5" aria-label="Administration navigation">
                {managementLinks.map(({ to, label, icon: Icon }) => (
                  <NavLink key={to} to={to} end={to === "/admin"} title={collapsed ? label : undefined} className={linkClass}>
                    <Icon size={18} strokeWidth={1.8} className="shrink-0" />
                    {!collapsed && <span className="truncate">{label}</span>}
                  </NavLink>
                ))}
              </nav>
            </div>
          )}
        </div>

        <div className="mt-auto space-y-3">
          {!collapsed && (
            <div className="rounded-2xl border border-indigo-400/15 bg-gradient-to-br from-indigo-500/10 to-cyan-500/5 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-200">
                <Sparkles size={14} className="text-cyan-300" />
                Stay consistent
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-400">
                Focused daily practice builds lasting mastery across every computing topic.
              </p>
            </div>
          )}
          <div className={`flex items-center gap-3 border-t border-white/10 pt-4 ${collapsed ? "justify-center" : ""}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500/30 to-cyan-500/20 text-xs font-bold text-indigo-100 ring-1 ring-white/10">
              {initials}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{user?.fullName}</p>
                <p className="mt-0.5 truncate text-[11px] text-slate-400">{user?.role.replace(/_/g, " ")}</p>
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <LogOut size={17} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="relative z-10 flex h-full w-72 flex-col bg-[#070d1f] p-5 text-white shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <Brand inverse />
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="mt-8 space-y-2">
                {links.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === "/admin"}
                    onClick={() => setMobileDrawerOpen(false)}
                    className={linkClass}
                  >
                    <Icon size={18} />
                    {label}
                  </NavLink>
                ))}
              </div>
              <div className="mt-auto border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <LogOut size={17} /> Sign out
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main content area */}
      <main className={`flex min-h-screen flex-col transition-all duration-200 ${collapsed ? "lg:pl-[5.25rem]" : "lg:pl-[17rem]"}`}>
        <header className="sticky top-0 z-20 flex h-[4.5rem] items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#070d1f]/85 sm:px-7 lg:px-9">
          <div className="flex items-center gap-3 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu size={18} />
            </button>
            <Brand />
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <span>NSCT PRO</span>
                <ChevronRight size={12} />
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">{pageTitle}</span>
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Welcome back, {firstName} <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">· {formattedDate}</span>
              </p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {/* Global quick search */}
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSearchOpen(true);
              }}
              aria-label="Open quick search"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-2 text-xs font-medium text-slate-500 transition hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-400 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
            >
              <Search size={14} />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 shadow-sm dark:bg-slate-800 md:inline">
                Ctrl K
              </kbd>
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
              className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200/90 bg-white text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {/* Notification center */}
            <div ref={notificationsRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                className="relative grid h-9 w-9 place-items-center rounded-xl border border-slate-200/90 bg-white text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500/50"
              >
                <Bell size={16} />
                <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-indigo-500" />
              </button>
              <AnimatePresence>
                {notificationsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-[#0d1428]"
                  >
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Notifications</p>
                    <div className="mt-3 space-y-2.5 text-xs">
                      <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/80">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">NSCT 2026 Syllabus Active</p>
                        <p className="mt-1 text-slate-500 dark:text-slate-400">
                          Practice quizzes and mock examinations are synced with your progress.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Profile dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotificationsOpen(false);
                }}
                aria-label="Account menu"
                aria-expanded={profileOpen}
                className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white py-1.5 pl-1.5 pr-2.5 transition hover:border-indigo-300 dark:border-slate-700/80 dark:bg-slate-900 dark:hover:border-indigo-500/50"
              >
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-[11px] font-bold text-white">
                  {initials}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block max-w-[8rem] truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {user?.fullName}
                  </span>
                </span>
                <ChevronDown size={14} className="text-slate-400" />
              </button>
              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-[#0d1428]"
                  >
                    <div className="border-b border-slate-100 pb-2.5 dark:border-slate-800">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{user?.fullName}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
                    </div>
                    <div className="mt-2 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          logout();
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                      >
                        <LogOut size={14} /> Sign out
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Mobile horizontal navigation strip */}
        <nav
          aria-label="Main navigation"
          className="flex gap-1 overflow-x-auto border-b border-slate-200/80 bg-white px-4 py-2 dark:border-slate-800/80 dark:bg-[#070d1f] lg:hidden"
        >
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === "/admin"} className={mobileLinkClass}>
              <Icon size={15} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="mx-auto w-full max-w-[1500px] flex-1 p-5 sm:p-7 lg:p-9">{children}</div>
        <AppFooter />
      </main>

      {/* Global quick-search modal */}
      <AnimatePresence>
        {searchOpen && (
          <div
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSearchOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-24 backdrop-blur-sm"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Quick navigation search"
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0d1428]"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                <Search size={17} className="text-slate-400" />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Jump to Dashboard, Practice, Administration..."
                  className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto p-2">
                {filteredActions.length ? (
                  filteredActions.map((item) => (
                    <button
                      key={item.to}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        if (item.to === "__theme__") toggleTheme();
                        else navigate(item.to);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
                    >
                      <span>{item.label}</span>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {item.hint}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-6 text-center text-xs text-slate-500">No matching destinations.</p>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
