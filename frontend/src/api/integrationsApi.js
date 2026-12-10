import apiClient from './client';

export async function fetchIntegrationsStatus() {
  const { data } = await apiClient.get('/integrations/status');
  return data;
}

export async function runOpenClawBriefing(payload = {}) {
  const { data } = await apiClient.post('/integrations/openclaw/briefing', payload);
  return data;
}

export async function testN8nWebhook() {
  const { data } = await apiClient.post('/integrations/n8n/test');
  return data;
}
