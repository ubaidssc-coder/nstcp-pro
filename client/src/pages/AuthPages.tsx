import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Eye, EyeOff } from "lucide-react";
import { api, getApiErrorMessage, hasAdminRole } from "../api";
import { useAuth } from "../App";
import { Brand } from "../components/Shell";
import { showSuccessAlert } from "../feedback";
import { useState } from "react";

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const registerSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  university: z.string().optional(),
  degreeProgramme: z.string().optional(),
  currentSemester: z.coerce.number().min(1).max(12).optional(),
  graduationYear: z.coerce.number().min(2024).max(2040).optional()
});

export function LoginPage() {
  return <LoginForm adminOnly={false} />;
}

export function AdminLoginPage() {
  return <LoginForm adminOnly />;
}

function LoginForm({ adminOnly }: { adminOnly: boolean }) {
  const { setAuth, user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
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
  return (
    <AuthLayout
      title={adminOnly ? "Administrator sign in" : "Welcome back"}
      subtitle={adminOnly ? "Sign in to manage NSCT PRO content" : "Continue your NSCT preparation journey"}
    >
      <form onSubmit={handleSubmit(submit)} className="space-y-4">
        {error && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div><label htmlFor={adminOnly ? "admin-login-email" : "login-email"} className="mb-2 block text-sm font-medium text-slate-700">Email</label><input id={adminOnly ? "admin-login-email" : "login-email"} className="input" type="email" {...register("email")} /></div>
        <div><label htmlFor={adminOnly ? "admin-login-password" : "login-password"} className="mb-2 block text-sm font-medium text-slate-700">Password</label><div className="relative"><input id={adminOnly ? "admin-login-password" : "login-password"} className="input pr-12" type={showPassword ? "text" : "password"} {...register("password")} /><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center rounded-r-xl text-slate-500 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></div>
        <button className="button-primary w-full" disabled={isSubmitting}>{isSubmitting ? "Signing in..." : adminOnly ? "Sign in to admin dashboard" : "Sign in"}</button>
      </form>
      {adminOnly
        ? <p className="mt-5 text-center text-sm text-slate-500">Student? <Link className="font-semibold text-indigo-600" to="/login">Sign in here</Link></p>
        : <><p className="mt-5 text-center text-sm text-slate-500">No account? <Link className="font-semibold text-indigo-600" to="/register">Create one</Link></p><p className="mt-3 text-center text-sm text-slate-500">Administrator? <Link className="font-semibold text-indigo-600" to="/admin/login">Sign in here</Link></p></>}
    </AuthLayout>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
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
        <Field label="Password" error={errors.password?.message}><input className="input" type="password" {...register("password")} /></Field>
        <Field label="University"><input className="input" {...register("university")} /></Field>
        <Field label="Degree programme"><input className="input" placeholder="BS Computer Science" {...register("degreeProgramme")} /></Field>
        <Field label="Current semester"><input className="input" type="number" {...register("currentSemester")} /></Field>
        <Field label="Graduation year"><input className="input" type="number" {...register("graduationYear")} /></Field>
        <button className="button-primary sm:col-span-2" disabled={isSubmitting}>{isSubmitting ? "Creating account..." : "Create account"}</button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-500">Already registered? <Link className="font-semibold text-indigo-600" to="/login">Sign in</Link></p>
    </AuthLayout>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return <div><label className="mb-2 block text-sm font-medium text-slate-700">{label}</label>{children}{error && <p className="mt-1 text-xs text-red-600">{error}</p>}</div>;
}

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-2">
      <div className="hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Brand />
        <div><p className="text-4xl font-bold leading-tight">Evidence-based preparation for every student.</p><p className="mt-5 max-w-lg text-slate-300">Track mastery, target weak topics and build confidence across the complete computing syllabus.</p></div>
        <p className="text-sm text-white/50">NSCT PRO preparation platform</p>
      </div>
      <div className="flex items-center justify-center p-5">
        <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          <div className="mb-8 lg:hidden"><Brand /></div>
          <h1 className="text-2xl font-bold text-navy">{title}</h1><p className="mt-2 text-sm text-slate-500">{subtitle}</p><div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}
