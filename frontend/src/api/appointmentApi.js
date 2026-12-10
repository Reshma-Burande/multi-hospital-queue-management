import apiClient from './client';

export async function bookAppointment(payload) {
  const { data } = await apiClient.post('/appointments', payload);
  return data;
}

export async function fetchMyAppointments() {
  const { data } = await apiClient.get('/appointments/my');
  return data;
}

export async function cancelAppointment(appointmentId) {
  const { data } = await apiClient.patch(`/appointments/${appointmentId}/cancel`);
  return data;
}
