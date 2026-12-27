import axios from "axios";

const localHostnames = new Set(["localhost", "127.0.0.1", "::1"]);
const frontendHostname = window.location.hostname;
const configuredApiUrl = import.meta.env.VITE_API_URL;
const configuredApiHostname = configuredApiUrl
  ? new URL(configuredApiUrl, window.location.origin).hostname
  : "";
const shouldUseConfiguredApi = configuredApiUrl
  && (localHostnames.has(frontendHostname) || !localHostnames.has(configuredApiHostname));
const apiBaseUrl = shouldUseConfiguredApi
  ? configuredApiUrl
  : import.meta.env.PROD
    ? "/api"
    : `${window.location.protocol}//${frontendHostname}:4000/api`;

export const api = axios.create({
  baseURL: apiBaseUrl
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("nsct_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null) {
    const response = (error as { response?: { data?: unknown } }).response;
    if (typeof response?.data === "object" && response.data !== null) {
      const apiError = (response.data as { error?: unknown }).error;
      if (typeof apiError === "string") return apiError;
    }
  }
  return fallback;
}

export type User = {
  id: string;
  fullName: string;
  email: string;
  role: string;
};

export function hasAdminRole(role: string | null | undefined): boolean {
  return ["SUPER_ADMIN", "ADMINISTRATOR", "CONTENT_MANAGER"].includes(role || "");
}
