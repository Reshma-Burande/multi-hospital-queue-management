import apiClient from './client';

export async function fetchLiveQueue(params = {}) {
  const { data } = await apiClient.get('/queue/live', { params });
  return data;
}

export async function updateQueueTokenStatus(tokenId, status) {
  const { data } = await apiClient.patch(`/queue/${tokenId}/status`, { status });
  return data;
}

export async function fetchAdminDashboard(params = {}) {
  const { data } = await apiClient.get('/admin/dashboard', { params });
  return data;
}
