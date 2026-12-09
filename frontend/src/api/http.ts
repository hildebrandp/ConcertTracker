import axios, { type InternalAxiosRequestConfig } from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4242/api";
const apiOrigin = new URL(baseURL, window.location.href).origin;

export const http = axios.create({
  baseURL,
  timeout: 15_000,
  withCredentials: true,
});

let csrfToken: string | undefined;
let csrfVersion = 0;
const csrfRequests = new WeakMap<InternalAxiosRequestConfig, number>();

export function clearCsrfToken() {
  csrfToken = undefined;
  csrfVersion++;
}

http.interceptors.request.use(config => {
  csrfRequests.set(config, csrfVersion);
  if (csrfToken && !["get", "head", "options"].includes(config.method?.toLowerCase() ?? "get")
      && new URL(http.getUri(config), window.location.href).origin === apiOrigin) {
    config.headers.set("X-CSRF-Token", csrfToken);
  }
  return config;
});

http.interceptors.response.use(response => {
  const token = response.headers["x-csrf-token"];
  const sameOrigin = new URL(http.getUri(response.config), window.location.href).origin === apiOrigin;
  const staleSessionCheck = response.config.url === "/auth/me" && csrfRequests.get(response.config) !== csrfVersion;
  if (sameOrigin && !staleSessionCheck && typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token) && token !== csrfToken) {
    csrfToken = token;
    csrfVersion++;
  }
  return response;
});
