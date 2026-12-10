import apiClient from './client';

export async function fetchDoctors(params = {}) {
  const { data } = await apiClient.get('/doctors', { params });
  return data;
}

export async function createDoctor(payload) {
  const { data } = await apiClient.post('/doctors', payload);
  return data;
}

export async function updateDoctor(doctorId, payload) {
  const { data } = await apiClient.put(`/doctors/${doctorId}`, payload);
  return data;
}

export async function deleteDoctor(doctorId) {
  const { data } = await apiClient.delete(`/doctors/${doctorId}`);
  return data;
}
