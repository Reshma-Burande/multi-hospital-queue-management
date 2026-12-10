import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, RefreshCw } from 'lucide-react';
import { fetchHospitals } from '../api/hospitalApi';
import { fetchDoctors } from '../api/doctorApi';
import { mapDoctorFromApi, mapHospitalFromApi } from '../api/mappers';
import { parseApiError } from '../api/client';
import DoctorCard from '../components/DoctorCard';
import SampleDataNotice from '../components/SampleDataNotice';

export default function DoctorsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialHospitalId = searchParams.get('hospitalId') || 'all';

  const [hospitals, setHospitals] = useState([]);
  const [allDoctors, setAllDoctors] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [search, setSearch] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState(initialHospitalId);
  const [specFilter, setSpecFilter] = useState('all');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDoctors = useCallback(async (params = {}, updateOptions = false) => {
    setLoading(true);
    setApiStatus(null);
    try {
      const data = await fetchDoctors(params);
      const mapped = Array.isArray(data) ? data.map(mapDoctorFromApi) : [];
      setDoctors(mapped);
      if (updateOptions) {
        setAllDoctors(mapped);
      }
    } catch (err) {
      const parsed = parseApiError(err, 'GET /api/doctors');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const hospData = await fetchHospitals();
        setHospitals(Array.isArray(hospData) ? hospData.map(mapHospitalFromApi) : []);
      } catch {
        // Handled cleanly by loadDoctors error banner if offline
      }
      await loadDoctors({}, true);
    }
    init();
  }, [loadDoctors]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const params = {};
      if (hospitalFilter !== 'all') params.hospital_id = hospitalFilter;
      if (specFilter !== 'all') params.specialization = specFilter;
      if (onlyAvailable) params.is_available = true;
      if (search.trim()) params.search = search.trim();
      loadDoctors(params, false);
    }, 220);

    return () => clearTimeout(timer);
  }, [hospitalFilter, specFilter, onlyAvailable, search, loadDoctors]);

  const specializations = useMemo(
    () => [...new Set(allDoctors.map((d) => d.specialization))],
    [allDoctors]
  );

  function handleHospitalChange(value) {
    setHospitalFilter(value);
    if (value === 'all') {
      searchParams.delete('hospitalId');
    } else {
      searchParams.set('hospitalId', value);
    }
    setSearchParams(searchParams);
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Find a Doctor</h1>
            <p className="page-subtitle">
              Search specialists across partner hospitals with live queue counts.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => loadDoctors({}, true)}
            disabled={loading}
          >
            <RefreshCw size={16} />
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>

        <SampleDataNotice apiStatus={apiStatus} />

        <div className="filter-bar">
          <div className="filter-grow input-with-icon">
            <Search size={16} />
            <input
              type="text"
              className="form-control"
              placeholder="Search doctor name or specialty..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="filter-select">
            <select
              className="form-control"
              value={hospitalFilter}
              onChange={(e) => handleHospitalChange(e.target.value)}
              aria-label="Filter by hospital"
            >
              <option value="all">All Hospitals</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-select">
            <select
              className="form-control"
              value={specFilter}
              onChange={(e) => setSpecFilter(e.target.value)}
              aria-label="Filter by specialization"
            >
              <option value="all">All Specializations</option>
              {specializations.map((spec) => (
                <option key={spec} value={spec}>
                  {spec}
                </option>
              ))}
            </select>
          </div>

          <label
            className="flex-center text-sm"
            style={{ cursor: 'pointer', fontWeight: 500 }}
          >
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
            />
            Available only
          </label>
        </div>

        {loading ? (
          <div className="card">Loading doctors from database...</div>
        ) : doctors.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
            <h3 style={{ marginTop: 0 }}>No doctors found</h3>
            <p className="text-muted">Adjust your filters to view more specialists.</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearch('');
                handleHospitalChange('all');
                setSpecFilter('all');
                setOnlyAvailable(false);
              }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid-3">
            {doctors.map((doctor) => (
              <DoctorCard key={doctor.id} doctor={doctor} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
