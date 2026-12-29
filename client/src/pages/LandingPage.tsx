import { motion } from "framer-motion";
import {
  ArrowDownRight, ArrowRight, Award, BarChart3, BookOpenCheck, BrainCircuit,
  CheckCircle2, Clock3, Moon, ShieldCheck, Sparkles, Sun, Target, Zap
} from "lucide-react";
import { Link } from "react-router-dom";
import { Brand, PartnerLogos } from "../components/Shell";
import { useTheme } from "../ThemeContext";

const subjects = [
  "Programming Fundamentals",
  "Database Systems",
  "Data Structures",
  "Computer Networks",
  "Operating Systems",
  "Software Engineering"
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen overflow-hidden bg-white text-slate-900 dark:bg-[#060a17] dark:text-slate-100">
      <nav className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 lg:px-8">
        <Brand />
        <div className="flex items-center gap-3 sm:gap-5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <Link
            to="/login"
            className="hidden text-sm font-semibold text-slate-600 transition hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 sm:block"
          >
            Sign in
          </Link>
          <Link to="/register" className="button-primary !rounded-full !px-5 !py-2.5">
            Get started <ArrowRight size={16} />
          </Link>
        </div>
      </nav>

      <main>
        <header className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 pb-20 pt-10 md:grid-cols-[1.05fr_.95fr] md:pb-28 md:pt-16 lg:px-8">
          <div className="bg-grid-pattern pointer-events-none absolute inset-0 -z-10 opacity-70" />
          <div className="pointer-events-none absolute -left-48 top-0 -z-10 h-[34rem] w-[34rem] rounded-full bg-indigo-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -right-32 bottom-0 -z-10 h-[28rem] w-[28rem] rounded-full bg-cyan-500/10 blur-3xl" />

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="relative"
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-white/90 px-3.5 py-2 text-xs font-bold uppercase tracking-[.14em] text-indigo-700 shadow-sm backdrop-blur dark:border-indigo-500/30 dark:bg-slate-900/80 dark:text-indigo-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> NSCT 2026 preparation
            </span>
            <h1 className="mt-7 max-w-2xl text-[2.7rem] font-bold leading-[1.08] tracking-[-.045em] text-[#12223d] dark:text-white sm:text-5xl lg:text-[4.1rem]">
              Your next skill milestone starts{" "}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-cyan-300">
                with practice.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-600 dark:text-slate-300 sm:text-lg sm:leading-8">
              A focused, structured way to prepare for Pakistan&apos;s National Skill Competency Test. Build confidence one concept at a time.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className="button-primary !rounded-full !px-6 !py-3.5">
                Start practicing <ArrowRight size={17} />
              </Link>
              <Link to="/login" className="button-secondary !rounded-full !px-6 !py-3.5">
                Explore your dashboard
              </Link>
            </div>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-medium text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-emerald-500" /> Structured question bank
              </span>
              <span className="flex items-center gap-2">
                <BarChart3 size={17} className="text-cyan-500" /> Progress that stays with you
              </span>
            </div>
            <div className="mt-8 border-t border-slate-200/70 pt-6 dark:border-slate-800/80">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[.16em] text-slate-400">
                Supported by
              </p>
              <PartnerLogos />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="relative mx-auto w-full max-w-[34rem]"
          >
            <div className="absolute -right-7 -top-8 h-32 w-32 rounded-full border-[20px] border-indigo-500/10" />
            <div className="relative rounded-[2rem] bg-gradient-to-br from-[#0b1739] via-[#12223d] to-[#1b1f4b] p-3 shadow-[0_30px_90px_-35px_rgba(15,23,42,.75)] ring-1 ring-white/10 sm:p-5">
              <div className="rounded-[1.4rem] bg-white p-5 dark:bg-[#0d1428] sm:p-7">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[.14em] text-slate-400">Your weekly snapshot</p>
                    <p className="mt-2 text-3xl font-bold tracking-tight text-[#12223d] dark:text-white">
                      78<span className="text-xl">%</span>
                    </p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Practice accuracy</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <ArrowDownRight size={14} className="rotate-[-45deg]" /> 12%
                  </span>
                </div>
                <div className="mt-8 flex h-36 items-end gap-2.5 sm:gap-3.5">
                  {[42, 58, 49, 73, 62, 88, 78].map((height, index) => (
                    <div key={index} className="flex h-full flex-1 items-end rounded-t-lg bg-indigo-50 dark:bg-slate-800/80">
                      <div
                        className={`w-full rounded-t-lg ${
                          index === 5
                            ? "bg-gradient-to-t from-indigo-600 to-cyan-400"
                            : "bg-indigo-300 dark:bg-indigo-500/50"
                        }`}
                        style={{ height: `${height}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                </div>
                <div className="mt-6 flex items-center gap-3 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-900/80">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                    <Award size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#12223d] dark:text-white">A little better every day</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Your progress, clearly measured</p>
                  </div>
                  <CheckCircle2 size={18} className="text-emerald-500" />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-4 text-white backdrop-blur">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10">
                    <Target size={19} className="text-cyan-300" />
                  </span>
                  <div>
                    <p className="text-xl font-bold">240+</p>
                    <p className="text-xs text-white/60">Practice attempts</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-4 text-white backdrop-blur">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10">
                    <Clock3 size={19} className="text-indigo-300" />
                  </span>
                  <div>
                    <p className="text-xl font-bold">18h</p>
                    <p className="text-xs text-white/60">Time invested</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-5 hidden items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-[#0d1428] sm:flex">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Zap size={19} />
              </span>
              <div>
                <p className="text-sm font-bold text-[#12223d] dark:text-white">Keep your momentum</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Pick up where you left off</p>
              </div>
            </div>
          </motion.div>
        </header>

        <section className="border-y border-slate-100 bg-[#f7f8fc] py-16 dark:border-slate-800/80 dark:bg-[#0a1022] sm:py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-400">
                  <Sparkles size={13} /> Built around your exam
                </p>
                <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#12223d] dark:text-white sm:text-4xl">
                  A complete computing curriculum
                </h2>
                <p className="mt-3 max-w-2xl text-base leading-7 text-slate-500 dark:text-slate-400">
                  Work through the subjects that matter, with practice and progress in one place.
                </p>
              </div>
              <BookOpenCheck className="hidden text-indigo-300 dark:text-indigo-500/40 md:block" size={44} strokeWidth={1.5} />
            </div>
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.map((subject, index) => (
                <div key={subject} className="card-interactive group p-6">
                  <div className="flex items-start justify-between">
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-indigo-500/15 dark:text-indigo-300">
                      <BrainCircuit size={20} />
                    </span>
                    <span className="text-xs font-bold tracking-widest text-slate-300 dark:text-slate-600">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-5 font-bold text-[#12223d] dark:text-white">{subject}</h3>
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Topics, quizzes and subject insights</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16 sm:py-20 lg:px-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-400">
                A clear path forward
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#12223d] dark:text-white sm:text-4xl">
                Turn preparation into progress
              </h2>
            </div>
            <ArrowDownRight className="hidden text-indigo-300 dark:text-indigo-500/40 sm:block" size={34} />
          </div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {[
              ["01", "Set your focus", "Choose a subject, explore a topic or take on a full mock examination."],
              ["02", "Practice with purpose", "Work through questions and build a stronger understanding of each concept."],
              ["03", "See how far you’ve come", "Review your performance and focus your next study session where it counts."]
            ].map(([number, title, text]) => (
              <div key={number} className="card p-6 sm:p-7">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  {number}
                </span>
                <h3 className="mt-5 text-lg font-bold text-[#12223d] dark:text-white">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">{text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 bg-[#f7f8fc] px-5 py-7 dark:border-slate-800/80 dark:bg-[#0a1022]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 lg:px-3">
          <Brand />
          <p className="text-sm text-slate-500 dark:text-slate-400">A considered approach to NSCT preparation.</p>
          <Link
            to="/register"
            className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Begin your preparation <ArrowRight size={15} />
          </Link>
        </div>
      </footer>
    </div>
  );
}
