import apiClient from './client';

export async function askHospitalAssistant(payload) {
  const { data } = await apiClient.post('/ai/assistant', payload);
  return data;
}

export async function predictWaitTime(payload) {
  const { data } = await apiClient.post('/ai/predict-wait-time', payload);
  return data;
}
