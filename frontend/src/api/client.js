import axios from 'axios';

/**
 * Real FastAPI Backend HTTP Client
 * --------------------------------
 * Reads VITE_API_BASE_URL (default: http://localhost:8000/api).
 * Never returns mocked/fake backend responses.
 */
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('mediqueue_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * Normalizes Axios errors so the UI can clearly distinguish between
 * "backend server not connected yet" vs real backend validation/auth errors.
 */
export function parseApiError(error, endpointLabel = 'API') {
  if (!error.response) {
    return {
      isBackendOffline: true,
      message: `Unable to reach FastAPI backend (${API_BASE_URL}) for "${endpointLabel}". Ensure the backend server is running.`,
    };
  }

  const detail = error.response?.data?.detail;
  const message =
    typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((item) => item.msg).join(', ')
        : error.message || 'Request failed.';

  return {
    isBackendOffline: false,
    status: error.response.status,
    message,
  };
}

export default apiClient;
