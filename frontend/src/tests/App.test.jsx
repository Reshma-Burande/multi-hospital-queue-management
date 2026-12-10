import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import {
  mapAppointmentFromApi,
  mapDoctorFromApi,
  mapHospitalFromApi,
  mapQueueTokenFromApi,
} from '../api/mappers';
import { parseApiError } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import AiAssistantPanel from '../components/AiAssistantPanel';
import HospitalsPage from '../pages/HospitalsPage';
import BookAppointmentPage from '../pages/BookAppointmentPage';
import * as hospitalApi from '../api/hospitalApi';
import * as doctorApi from '../api/doctorApi';
import * as appointmentApi from '../api/appointmentApi';
import * as aiApi from '../api/aiApi';
import * as AuthCtx from '../context/AuthContext';

describe('API Mappers and Error Parser', () => {
  it('maps FastAPI snake_case responses to frontend camelCase objects', () => {
    const hospital = mapHospitalFromApi({
      id: 1,
      name: 'Apex Hospital',
      city: 'Pune',
      address: '10 Main St',
      phone: '123456',
      email: 'a@b.com',
      departments: ['Cardiology'],
      emergency_24x7: true,
      active_doctors_count: 5,
      active_queue_count: 8,
      estimated_avg_wait_mins: 14,
    });
    expect(hospital.emergency24x7).toBe(true);
    expect(hospital.activeQueueCount).toBe(8);

    const doctor = mapDoctorFromApi({
      id: 2,
      hospital_id: 1,
      hospital_name: 'Apex Hospital',
      full_name: 'Dr. Maya',
      specialization: 'Cardiology',
      qualification: 'MD',
      start_time: '09:00 AM',
      end_time: '01:00 PM',
      is_available: true,
    });
    expect(doctor.hours).toBe('09:00 AM - 01:00 PM');
    expect(doctor.isAvailable).toBe(true);

    const appt = mapAppointmentFromApi({
      id: 9,
      patient_id: 3,
      hospital_id: 1,
      hospital_name: 'Apex',
      doctor_id: 2,
      doctor_name: 'Dr. Maya',
      specialization: 'Cardiology',
      appointment_date: '2026-12-10',
      time_slot: '10:00 AM - 10:30 AM',
      reason: 'Checkup',
      status: 'booked',
      token_code: 'T-004',
      estimated_wait_mins: 20,
    });
    expect(appt.tokenCode).toBe('T-004');

    const tok = mapQueueTokenFromApi({
      id: 4,
      appointment_id: 9,
      hospital_id: 1,
      hospital_name: 'Apex',
      doctor_id: 2,
      doctor_name: 'Dr. Maya',
      patient_name: 'Riya',
      token_code: 'T-004',
      status: 'waiting',
      estimated_wait_mins: 20,
    });
    expect(tok.patientName).toBe('Riya');
  });

  it('distinguishes backend offline errors from HTTP validation errors', () => {
    const offline = parseApiError(new Error('Network Error'), 'GET /api/hospitals');
    expect(offline.isBackendOffline).toBe(true);

    const httpErr = parseApiError(
      { response: { status: 409, data: { detail: 'Email already exists' } } },
      'POST /api/auth/register'
    );
    expect(httpErr.isBackendOffline).toBe(false);
    expect(httpErr.message).toBe('Email already exists');
  });
});

describe('UI Components & Pages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders readable healthcare status badges', () => {
    render(<StatusBadge status="in_progress" />);
    expect(screen.getByText('In Consultation')).toBeInTheDocument();
  });

  it('loads and filters hospitals from FastAPI on HospitalsPage', async () => {
    const fetchSpy = vi.spyOn(hospitalApi, 'fetchHospitals').mockResolvedValue([
      {
        id: 1,
        name: 'Sunrise General Hospital',
        city: 'Pune',
        address: '27 MG Road',
        phone: '+91 20 1234 5678',
        email: 'info@sunrise.com',
        departments: ['Cardiology', 'ENT'],
        emergency_24x7: true,
        active_doctors_count: 6,
        active_queue_count: 3,
        estimated_avg_wait_mins: 12,
      },
    ]);

    render(
      <MemoryRouter>
        <HospitalsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Sunrise General Hospital')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('books an appointment and displays assigned token on BookAppointmentPage', async () => {
    vi.spyOn(AuthCtx, 'useAuth').mockReturnValue({
      user: { id: 10, role: 'patient', full_name: 'Riya' },
      isAuthenticated: true,
      isPatient: true,
      isAdmin: false,
    });

    vi.spyOn(hospitalApi, 'fetchHospitals').mockResolvedValue([
      {
        id: 1,
        name: 'Apex Hospital',
        city: 'Pune',
        address: 'Baner Road',
        phone: '111222',
        email: 'apex@test.com',
        departments: ['Cardiology'],
        emergency_24x7: true,
      },
    ]);
    vi.spyOn(doctorApi, 'fetchDoctors').mockResolvedValue([
      {
        id: 5,
        hospital_id: 1,
        hospital_name: 'Apex Hospital',
        full_name: 'Dr. Aarav Deshmukh',
        specialization: 'Cardiology',
        qualification: 'MD',
        consultation_fee: 700,
        avg_consultation_mins: 15,
        available_days: ['Mon'],
        start_time: '09:30 AM',
        end_time: '02:00 PM',
        is_available: true,
      },
    ]);
    vi.spyOn(aiApi, 'predictWaitTime').mockResolvedValue({
      actual_patients_ahead: 2,
      avg_consultation_mins: 15,
      estimated_wait_mins: 30,
      confidence_range_mins: '26-36 mins',
      explanation: 'Advisory estimate based on 2 patients ahead.',
    });
    const bookSpy = vi.spyOn(appointmentApi, 'bookAppointment').mockResolvedValue({
      id: 99,
      hospital_name: 'Apex Hospital',
      doctor_id: 5,
      doctor_name: 'Dr. Aarav Deshmukh',
      appointment_date: '2026-12-10',
      time_slot: '10:00 AM - 10:30 AM',
      token_code: 'T-003',
    });

    render(
      <MemoryRouter>
        <BookAppointmentPage />
      </MemoryRouter>
    );

    const reasonInput = await screen.findByLabelText(/Symptoms \/ Reason for Visit/i);
    fireEvent.change(reasonInput, { target: { value: 'Routine checkup' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Generate Queue Token/i }));

    await waitFor(() => expect(bookSpy).toHaveBeenCalledTimes(1));
    const tokenMatches = await screen.findAllByText(/Token T-003/i);
    expect(tokenMatches.length).toBeGreaterThanOrEqual(1);
  });

  it('submits service query to AiAssistantPanel with non-diagnosis notice', async () => {
    const askSpy = vi.spyOn(aiApi, 'askHospitalAssistant').mockResolvedValue({
      reply: 'Cardiology OPD runs from 09:30 AM to 02:00 PM.',
      source: 'gemini_ai',
    });

    render(<AiAssistantPanel />);
    expect(
      screen.getByText(/does not provide medical diagnosis or treatment recommendations/i)
    ).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Ask about hospital departments/i);
    fireEvent.change(input, { target: { value: 'What are Cardiology hours?' } });
    fireEvent.click(screen.getByRole('button', { name: /Ask/i }));

    await waitFor(() => expect(askSpy).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(/Cardiology OPD runs from 09:30 AM to 02:00 PM/i)
    ).toBeInTheDocument();
  });
});
