import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { createContext, useContext, useState } from "react";
import { LandingPage } from "./pages/LandingPage";
import { AdminLoginPage, AdminResetPasswordPage, LoginPage, RegisterPage, SecretAdminAccessPage } from "./pages/AuthPages";
import { DashboardPage } from "./pages/DashboardPage";
import { PracticePage } from "./pages/PracticePage";
import { AdminPage } from "./pages/AdminPage";
import { AdminResultsPage } from "./pages/AdminResultsPage";
import { AdminPromptAssessmentPage } from "./pages/AdminPromptAssessmentPage";
import { AdminExamManagementPage } from "./pages/AdminExamManagementPage";
import { ExaminationPage } from "./pages/ExaminationPage";
import { NsctResultPage, NsctSittingRunnerPage } from "./pages/NsctSittingPage";
import {
  PromptAssessmentListPage,
  PromptAssessmentWorkspacePage,
  PromptPracticeWorkspacePage
} from "./pages/PromptAssessmentPage";
import { PromptResultPage } from "./pages/PromptResultPage";
import { hasAdminRole, type User } from "./api";
import { showSuccessAlert } from "./feedback";
import { ThemeProvider } from "./ThemeContext";
import { TinyBlocksPreloader } from "./components/TinyBlocksPreloader";

type AuthContextValue = {
  user: User | null;
  setAuth: (token: string, user: User) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

function isAuthorizedAdmin(user: User | null | undefined): boolean {
  return Boolean(user && hasAdminRole(user.role) && user.email.toLowerCase() === "ubaid.ssc@stmu.edu.pk");
}

function Protected({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  const { user } = useAuth();
  if (!user) return <Navigate to={admin ? "/admin/login" : "/login"} replace />;
  if (admin && !isAuthorizedAdmin(user)) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function DashboardRoute() {
  const { user } = useAuth();
  const admin = isAuthorizedAdmin(user);
  return <Protected>{admin ? <Navigate to="/admin" replace /> : <DashboardPage />}</Protected>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem("nsct_user");
    return saved ? JSON.parse(saved) : null;
  });
  const navigate = useNavigate();

  const setAuth = (token: string, nextUser: User) => {
    localStorage.setItem("nsct_token", token);
    localStorage.setItem("nsct_user", JSON.stringify(nextUser));
    setUser(nextUser);
  };
  const logout = () => {
    localStorage.removeItem("nsct_token");
    localStorage.removeItem("nsct_user");
    setUser(null);
    showSuccessAlert("Signed out.");
    navigate("/");
  };

  return (
    <ThemeProvider>
      <TinyBlocksPreloader />
      <AuthContext.Provider value={{ user, setAuth, logout }}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin/reset-password" element={<AdminResetPasswordPage />} />
          <Route path="/admin-portal-ubaid" element={<SecretAdminAccessPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/dashboard" element={<DashboardRoute />} />
          <Route path="/practice" element={<Protected><PracticePage /></Protected>} />
          <Route path="/prompt-assessments" element={<Protected><PromptAssessmentListPage /></Protected>} />
          <Route path="/prompt-assessments/:assessmentId" element={<Protected><PromptAssessmentWorkspacePage /></Protected>} />
          <Route path="/prompt-assessments/attempts/:attemptId/result" element={<Protected><PromptResultPage /></Protected>} />
          <Route path="/prompt-practice" element={<Protected><PromptPracticeWorkspacePage /></Protected>} />
          <Route path="/prompt-practice/:scenarioId" element={<Protected><PromptPracticeWorkspacePage /></Protected>} />
          <Route path="/examinations/:examinationId" element={<Protected><ExaminationPage /></Protected>} />
          <Route path="/nsct-examinations/attempts/:attemptId" element={<Protected><NsctSittingRunnerPage /></Protected>} />
          <Route path="/nsct-examinations/attempts/:attemptId/result" element={<Protected><NsctResultPage /></Protected>} />
          <Route path="/admin" element={<Protected admin><AdminPage /></Protected>} />
          <Route path="/admin/results" element={<Protected admin><AdminResultsPage /></Protected>} />
          <Route path="/admin/prompt-assessments" element={<Protected admin><AdminPromptAssessmentPage /></Protected>} />
          <Route path="/admin/examinations" element={<Protected admin><AdminExamManagementPage /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthContext.Provider>
    </ThemeProvider>
  );
}
