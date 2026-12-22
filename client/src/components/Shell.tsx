import { Link, NavLink } from "react-router-dom";
import { BarChart3, BookOpenCheck, LayoutDashboard, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "../App";

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className={`grid h-10 w-10 place-items-center rounded-xl text-sm font-bold shadow-sm ${inverse ? "bg-white text-indigo-700" : "bg-indigo-600 text-white"}`}>N</span>
      <span className={`text-lg font-bold tracking-tight ${inverse ? "text-white" : "text-[#12223d]"}`}>NSCT <span className={inverse ? "text-indigo-200" : "text-indigo-600"}>PRO</span></span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const links = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/practice", label: "Practice", icon: BookOpenCheck },
    ...(["SUPER_ADMIN", "ADMINISTRATOR", "CONTENT_MANAGER"].includes(user?.role || "") ? [
      { to: "/admin", label: "Administration", icon: ShieldCheck },
      { to: "/admin/results", label: "Student performance", icon: BarChart3 }
    ] : [])
  ];
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${isActive ? "bg-white/10 text-white shadow-sm ring-1 ring-white/10" : "text-slate-300 hover:bg-white/5 hover:text-white"}`;
  const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${isActive ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`;
  const initials = user?.fullName?.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "S";

  return (
    <div className="min-h-screen bg-[#f4f6fb]">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[17rem] flex-col bg-[#12223d] px-5 py-6 lg:flex">
        <Brand inverse />
        <p className="mb-3 mt-10 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">Workspace</p>
        <nav className="space-y-1.5">
          {links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/admin"} className={linkClass}><Icon size={18} strokeWidth={1.8} />{label}</NavLink>)}
        </nav>
        <div className="mt-auto">
          <div className="mb-4 rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs font-semibold text-white">Stay consistent</p>
            <p className="mt-1 text-xs leading-5 text-slate-400">Small, focused practice adds up to confident preparation.</p>
          </div>
          <div className="flex items-center gap-3 border-t border-white/10 pt-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo-400/20 text-xs font-bold text-indigo-100">{initials}</span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{user?.fullName}</p><p className="mt-0.5 truncate text-[11px] text-slate-400">{user?.role.replace(/_/g, " ")}</p></div>
            <button onClick={logout} aria-label="Sign out" className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-[17rem]">
        <header className="sticky top-0 z-10 flex h-[4.5rem] items-center justify-between border-b border-slate-200/80 bg-white/95 px-5 backdrop-blur-md sm:px-7 lg:px-9">
          <div className="lg:hidden"><Brand /></div>
          <div className="hidden items-center gap-3 lg:flex"><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><BarChart3 size={18} /></span><div><p className="text-sm font-bold text-[#12223d]">Learning workspace</p><p className="text-xs text-slate-400">Your preparation, at a glance</p></div></div>
          <div className="ml-auto flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700 lg:hidden">{initials}</span>
            <div className="hidden text-right sm:block"><p className="text-sm font-semibold text-slate-800">{user?.fullName}</p><p className="text-[11px] capitalize text-slate-400">{user?.role.replace(/_/g, " ").toLowerCase()}</p></div>
            <button onClick={logout} aria-label="Sign out" className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 lg:hidden"><LogOut size={17} /></button>
          </div>
        </header>
        <nav aria-label="Main navigation" className="flex gap-1 overflow-x-auto border-b border-slate-200/80 bg-white px-4 py-2 lg:hidden">
          {links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/admin"} className={mobileLinkClass}><Icon size={15} />{label}</NavLink>)}
        </nav>
        <div className="mx-auto w-full max-w-[1500px] p-5 sm:p-7 lg:p-9">{children}</div>
      </main>
    </div>
  );
}
