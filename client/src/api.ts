import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api" : "http://localhost:4000/api")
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
