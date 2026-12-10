/**
 * Response mappers converting FastAPI snake_case JSON payloads
 * into clean camelCase objects for React components.
 */

export function mapHospitalFromApi(h) {
  return {
    id: h.id,
    name: h.name,
    city: h.city,
    address: h.address,
    phone: h.phone,
    email: h.email,
    departments: Array.isArray(h.departments) ? h.departments : [],
    emergency24x7: Boolean(h.emergency_24x7),
    isActive: h.is_active !== false,
    activeDoctorsCount: h.active_doctors_count ?? 0,
    activeQueueCount: h.active_queue_count ?? 0,
    estimatedAvgWaitMins: h.estimated_avg_wait_mins ?? 15,
  };
}

export function mapDoctorFromApi(d) {
  return {
    id: d.id,
    hospitalId: d.hospital_id,
    hospitalName: d.hospital_name || '',
    fullName: d.full_name,
    specialization: d.specialization,
    qualification: d.qualification,
    experienceYears: d.experience_years ?? 0,
    consultationFee: d.consultation_fee ?? 0,
    avgConsultationMins: d.avg_consultation_mins ?? 15,
    availableDays: Array.isArray(d.available_days) ? d.available_days : [],
    hours: `${d.start_time || '09:30 AM'} - ${d.end_time || '02:30 PM'}`,
    isAvailable: Boolean(d.is_available),
    currentWaitingCount: d.current_waiting_count ?? 0,
    currentToken: d.current_token || '—',
  };
}

export function mapAppointmentFromApi(a) {
  return {
    id: a.id,
    patientId: a.patient_id,
    hospitalId: a.hospital_id,
    hospitalName: a.hospital_name,
    doctorId: a.doctor_id,
    doctorName: a.doctor_name,
    specialization: a.specialization,
    appointmentDate: a.appointment_date,
    timeSlot: a.time_slot,
    reason: a.reason,
    status: a.status,
    tokenId: a.token_id,
    tokenNumber: a.token_number,
    tokenCode: a.token_code || '—',
    tokenStatus: a.token_status,
    queuePosition: a.queue_position ?? 0,
    estimatedWaitMins: a.estimated_wait_mins ?? 0,
  };
}

export function mapQueueTokenFromApi(t) {
  return {
    id: t.id,
    appointmentId: t.appointment_id,
    hospitalId: t.hospital_id,
    hospitalName: t.hospital_name,
    doctorId: t.doctor_id,
    doctorName: t.doctor_name,
    patientName: t.patient_name,
    queueDate: t.queue_date,
    timeSlot: t.time_slot,
    tokenNumber: t.token_number,
    tokenCode: t.token_code,
    status: t.status,
    estimatedWaitMins: t.estimated_wait_mins ?? 0,
  };
}
