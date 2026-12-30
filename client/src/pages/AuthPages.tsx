import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Eye, EyeOff, Moon, ShieldCheck, Sparkles, Sun } from "lucide-react";
import { api, getApiErrorMessage, hasAdminRole } from "../api";
import { useAuth } from "../App";
import { Brand, PartnerLogos } from "../components/Shell";
import { showSuccessAlert } from "../feedback";
import { useState } from "react";
import { useTheme } from "../ThemeContext";

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const adminResetSchema = z.object({
  email: z.string().email(),
  recoveryCode: z.string().regex(/^[a-f0-9]{64}$/i, "Enter the 64-character recovery code."),
  newPassword: z.string().min(16).max(72),
  confirmPassword: z.string().min(16).max(72)
}).refine((values) => values.newPassword === values.confirmPassword, {
  path: ["confirmPassword"],
  message: "Passwords do not match."
});
const registerSchema = z.object({
  fullName: z.string().trim().min(2),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  university: z.string().trim().optional(),
  degreeProgramme: z.string().trim().optional(),
  currentSemester: z.coerce.number().int().min(1).max(8).optional(),
  graduationYear: z.coerce.number().int().min(2024).max(2028).optional()
});

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export function LoginPage() {
  return <LoginForm adminOnly={false} />;
}

export function AdminLoginPage() {
  return <LoginForm adminOnly />;
}

const secretAdminSchema = z.object({
  email: z.string().email(),
  fullName: z.string().trim().optional()
});

export function SecretAdminAccessPage() {
  const { setAuth } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof secretAdminSchema>>({
    resolver: zodResolver(secretAdminSchema)
  });

  const submit = async (values: z.infer<typeof secretAdminSchema>) => {
    setError("");
    try {
      const { data } = await api.post("/auth/admin/secret-access", {
        email: values.email,
        fullName: values.fullName || undefined
      });
      setAuth(data.token, data.user);
      showSuccessAlert("Administrator access granted.");
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to access administrator dashboard"));
    }
  };

  return (
    <AuthLayout title="Administrator access" subtitle="Passwordless access for the authorized administrator">
      <form onSubmit={handleSubmit(submit)} className="space-y-4">
        {error && <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <Field label="Full name (optional)" error={errors.fullName?.message}>
          <input className="input" placeholder="Ubaid" {...register("fullName")} />
        </Field>
        <Field label="Administrator email" error={errors.email?.message}>
          <input className="input" type="email" placeholder="ubaid.ssc@stmu.edu.pk" {...register("email")} />
        </Field>
        <button className="button-primary w-full" disabled={isSubmitting}>
          {isSubmitting ? "Opening admin dashboard..." : "Open admin dashboard"}
        </button>
      </form>
    </AuthLayout>
  );
}

const emailOnlyLoginSchema = z.object({ email: z.string().email() });

function LoginForm({ adminOnly }: { adminOnly: boolean }) {
  const { setAuth, user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailOnlyMode, setEmailOnlyMode] = useState(false);
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const { register: registerEmailOnly, handleSubmit: handleEmailOnlySubmit, formState: { isSubmitting: isEmailOnlySubmitting } } = useForm<z.infer<typeof emailOnlyLoginSchema>>({ resolver: zodResolver(emailOnlyLoginSchema) });
  if (adminOnly && hasAdminRole(user?.role)) return <Navigate to="/admin" replace />;

  const submit = async (values: z.infer<typeof loginSchema>) => {
    setError("");
    try {
      const { data } = await api.post("/auth/login", values);
      if (adminOnly && !hasAdminRole(data.user?.role)) {
        setError("This account does not have administrator access.");
        return;
      }
      setAuth(data.token, data.user);
      showSuccessAlert("Welcome back.");
      navigate(adminOnly ? "/admin" : "/dashboard");
    } catch (error) { setError(getApiErrorMessage(error, "Unable to sign in")); }
  };

  const submitEmailOnly = async (values: z.infer<typeof emailOnlyLoginSchema>) => {
    setError("");
    try {
      const { data } = await api.post("/auth/student/email-login", values);
      setAuth(data.token, data.user);
      showSuccessAlert("Welcome back.");
      navigate("/dashboard");
    } catch (error) { setError(getApiErrorMessage(error, "Unable to sign in")); }
  };

  return (
    <AuthLayout
      title={adminOnly ? "Administrator sign in" : "Welcome back"}
      subtitle={adminOnly ? "Sign in to manage NSCT PRO content" : emailOnlyMode ? "Sign in using only your imported student email" : "Continue your NSCT preparation journey"}
    >
      {!adminOnly && emailOnlyMode ? (
        <form onSubmit={handleEmailOnlySubmit(submitEmailOnly)} className="space-y-4">
          {error && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          <div><label htmlFor="student-email-only" className="mb-2 block text-sm font-medium text-slate-700">Student email</label><input id="student-email-only" className="input" type="email" placeholder="student@university.edu.pk" {...registerEmailOnly("email")} /></div>
          <button className="button-primary w-full" disabled={isEmailOnlySubmitting}>{isEmailOnlySubmitting ? "Signing in..." : "Sign in with email"}</button>
        </form>
      ) : (
        <form onSubmit={handleSubmit(submit)} className="space-y-4">
          {error && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          <div><label htmlFor={adminOnly ? "admin-login-email" : "login-email"} className="mb-2 block text-sm font-medium text-slate-700">Email</label><input id={adminOnly ? "admin-login-email" : "login-email"} className="input" type="email" {...register("email")} /></div>
          <div><label htmlFor={adminOnly ? "admin-login-password" : "login-password"} className="mb-2 block text-sm font-medium text-slate-700">Password</label><div className="relative"><input id={adminOnly ? "admin-login-password" : "login-password"} className="input pr-12" type={showPassword ? "text" : "password"} {...register("password")} /><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center rounded-r-xl text-slate-500 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></div>
          <button className="button-primary w-full" disabled={isSubmitting}>{isSubmitting ? "Signing in..." : adminOnly ? "Sign in to admin dashboard" : "Sign in"}</button>
        </form>
      )}
      {adminOnly
        ? <><p className="mt-5 text-center text-sm text-slate-500"><Link className="font-semibold text-indigo-600" to="/admin/reset-password">Forgot your password? Use a recovery code</Link></p><p className="mt-3 text-center text-sm text-slate-500">Student? <Link className="font-semibold text-indigo-600" to="/login">Sign in here</Link></p></>
        : <>
            <p className="mt-4 text-center text-sm text-slate-500">
              <button type="button" onClick={() => { setError(""); setEmailOnlyMode((mode) => !mode); }} className="font-semibold text-indigo-600 hover:text-indigo-700">
                {emailOnlyMode ? "Use email and password instead" : "Imported student? Sign in with email only"}
              </button>
            </p>
            <p className="mt-3 text-center text-sm text-slate-500">No account? <Link className="font-semibold text-indigo-600" to="/register">Create one</Link></p>
          </>}
    </AuthLayout>
  );
}

export function AdminResetPasswordPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof adminResetSchema>>({
    resolver: zodResolver(adminResetSchema)
  });
  const isSecureContext = window.location.protocol === "https:"
    || ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);

  const submit = async (values: z.infer<typeof adminResetSchema>) => {
    setError("");
    try {
      await api.post("/auth/admin/reset-password", {
        email: values.email,
        recoveryCode: values.recoveryCode,
        newPassword: values.newPassword
      });
      showSuccessAlert("Your password has been reset. Sign in with your new password.");
      navigate("/admin/login", { replace: true });
    } catch (error) {
      setError(getApiErrorMessage(error, "Unable to reset password."));
    }
  };

  return (
    <AuthLayout title="Reset administrator password" subtitle="Use a one-time recovery code issued by an operator">
      {!isSecureContext && <div role="alert" className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Password recovery requires HTTPS. Configure HTTPS for this site before resetting a password.</div>}
      <form onSubmit={handleSubmit(submit)} className="space-y-4">
        {error && <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div>
          <label htmlFor="admin-reset-email" className="mb-2 block text-sm font-medium text-slate-700">Admin email</label>
          <input id="admin-reset-email" className="input" type="email" autoComplete="username" {...register("email")} />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>
        <div>
          <label htmlFor="admin-reset-code" className="mb-2 block text-sm font-medium text-slate-700">One-time recovery code</label>
          <input id="admin-reset-code" className="input font-mono" autoComplete="off" {...register("recoveryCode")} />
          {errors.recoveryCode && <p className="mt-1 text-xs text-red-600">{errors.recoveryCode.message}</p>}
        </div>
        <div>
          <label htmlFor="admin-reset-new-password" className="mb-2 block text-sm font-medium text-slate-700">New password</label>
          <input id="admin-reset-new-password" className="input" type="password" autoComplete="new-password" {...register("newPassword")} />
          {errors.newPassword && <p className="mt-1 text-xs text-red-600">{errors.newPassword.message}</p>}
        </div>
        <div>
          <label htmlFor="admin-reset-confirm-password" className="mb-2 block text-sm font-medium text-slate-700">Confirm new password</label>
          <input id="admin-reset-confirm-password" className="input" type="password" autoComplete="new-password" {...register("confirmPassword")} />
          {errors.confirmPassword && <p className="mt-1 text-xs text-red-600">{errors.confirmPassword.message}</p>}
        </div>
        <button className="button-primary w-full" disabled={isSubmitting || !isSecureContext}>
          {isSubmitting ? "Resetting password..." : "Reset password"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-500"><Link className="font-semibold text-indigo-600" to="/admin/login">Back to administrator sign in</Link></p>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      university: "Shifa Tameer-E-Millat University"
    }
  });
  const submit = async (values: z.infer<typeof registerSchema>) => {
    setError("");
    try {
      await api.post("/auth/register", values);
      showSuccessAlert("Your account has been created.");
      navigate("/login");
    } catch (error) { setError(getApiErrorMessage(error, "Unable to create account")); }
  };
  return (
    <AuthLayout title="Create your account" subtitle="Start tracking your preparation journey">
      <form onSubmit={handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2">
        {error && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:col-span-2">{error}</div>}
        <Field label="Full name" error={errors.fullName?.message}><input className="input" {...register("fullName")} /></Field>
        <Field label="Email" error={errors.email?.message}><input className="input" type="email" {...register("email")} /></Field>
        <Field label="Password" error={errors.password?.message}>
          <div className="relative">
            <input
              className="input pr-12"
              type={showPassword ? "text" : "password"}
              placeholder="At least 8 characters"
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center rounded-r-xl text-slate-500 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </Field>
        <Field label="University" error={errors.university?.message}>
          <input className="input" {...register("university", { setValueAs: emptyToUndefined })} />
        </Field>
        <Field label="Degree programme" error={errors.degreeProgramme?.message}>
          <select aria-label="Degree programme" className="input" {...register("degreeProgramme", { setValueAs: emptyToUndefined })}>
            <option value="">Select degree programme</option>
            <option value="Software Engineering">Software Engineering</option>
            <option value="Cyber Security">Cyber Security</option>
            <option value="Computer Science">Computer Science</option>
            <option value="Artificial Intelligence">Artificial Intelligence</option>
          </select>
        </Field>
        <Field label="Current semester" error={errors.currentSemester?.message}>
          <select aria-label="Current semester" className="input" {...register("currentSemester", { setValueAs: emptyToUndefined })}>
            <option value="">Select semester</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((semester) => (
              <option key={semester} value={semester}>Semester {semester}</option>
            ))}
          </select>
        </Field>
        <Field label="Graduation year" error={errors.graduationYear?.message}>
          <select aria-label="Graduation year" className="input" {...register("graduationYear", { setValueAs: emptyToUndefined })}>
            <option value="">Select year</option>
            {[2024, 2025, 2026, 2027, 2028].map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
        </Field>
        <button className="button-primary sm:col-span-2" disabled={isSubmitting}>{isSubmitting ? "Creating account..." : "Create account"}</button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-500">Already registered? <Link className="font-semibold text-indigo-600" to="/login">Sign in</Link></p>
    </AuthLayout>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return <div><label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">{label}</label>{children}{error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}</div>;
}

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="grid min-h-screen bg-[var(--bg-canvas)] lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#070d1f] via-[#0b1739] to-[#1a1f4d] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="bg-grid-pattern pointer-events-none absolute inset-0 opacity-25" />
        <div className="pointer-events-none absolute -right-24 top-20 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-12 h-72 w-72 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="relative"><Brand inverse /></div>
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 backdrop-blur">
            <Sparkles size={13} /> NSCT PRO Platform
          </span>
          <p className="mt-5 text-4xl font-bold leading-tight tracking-tight">Evidence-based preparation for every student.</p>
          <p className="mt-5 max-w-lg text-slate-300">Track mastery, target weak topics and build confidence across the complete computing syllabus.</p>
        </div>
        <div className="relative space-y-4">
          <PartnerLogos inverse />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
            <span className="flex items-center gap-2"><ShieldCheck size={15} className="text-emerald-400" /> Initiated by Department of Software Engineering</span>
            <span>Developed by <strong className="text-white/90">TinyBlocks</strong></span>
          </div>
        </div>
      </div>
      <div className="relative flex items-center justify-center p-5">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          className="absolute right-5 top-5 grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          className="card w-full max-w-xl rounded-3xl p-6 sm:p-9"
        >
          <div className="mb-8 lg:hidden"><Brand /></div>
          <h1 className="text-2xl font-bold text-[#12223d] dark:text-white">{title}</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
          <div className="mt-7">{children}</div>
        </motion.div>
      </div>
    </div>
  );
}
