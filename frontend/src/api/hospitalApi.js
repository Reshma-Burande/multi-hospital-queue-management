import apiClient from './client';

export async function fetchHospitals(params = {}) {
  const { data } = await apiClient.get('/hospitals', { params });
  return data;
}

export async function fetchHospitalById(hospitalId) {
  const { data } = await apiClient.get(`/hospitals/${hospitalId}`);
  return data;
}

export async function createHospital(payload) {
  const { data } = await apiClient.post('/hospitals', payload);
  return data;
}

export async function updateHospital(hospitalId, payload) {
  const { data } = await apiClient.put(`/hospitals/${hospitalId}`, payload);
  return data;
}
