import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw } from 'lucide-react';
import { fetchHospitals } from '../api/hospitalApi';
import { mapHospitalFromApi } from '../api/mappers';
import { parseApiError } from '../api/client';
import HospitalCard from '../components/HospitalCard';
import SampleDataNotice from '../components/SampleDataNotice';

export default function HospitalsPage() {
  const [allHospitals, setAllHospitals] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [apiStatus, setApiStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadHospitals = useCallback(async (params = {}, updateOptions = false) => {
    setLoading(true);
    setApiStatus(null);
    try {
      const data = await fetchHospitals(params);
      const mapped = Array.isArray(data) ? data.map(mapHospitalFromApi) : [];
      setHospitals(mapped);
      if (updateOptions) {
        setAllHospitals(mapped);
      }
    } catch (err) {
      const parsed = parseApiError(err, 'GET /api/hospitals');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHospitals({}, true);
  }, [loadHospitals]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (cityFilter !== 'all') params.city = cityFilter;
      if (deptFilter !== 'all') params.department = deptFilter;
      loadHospitals(params, false);
    }, 220);

    return () => clearTimeout(timer);
  }, [search, cityFilter, deptFilter, loadHospitals]);

  const cities = useMemo(
    () => [...new Set(allHospitals.map((h) => h.city))],
    [allHospitals]
  );

  const departments = useMemo(
    () => [...new Set(allHospitals.flatMap((h) => h.departments))],
    [allHospitals]
  );

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Hospital Directory</h1>
            <p className="page-subtitle">
              Search live hospitals, inspect active departments, and check current OPD queue load.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => loadHospitals({}, true)}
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
              placeholder="Search hospital name or address..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="filter-select">
            <select
              className="form-control"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              aria-label="Filter by city"
            >
              <option value="all">All Cities</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-select">
            <select
              className="form-control"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
            >
              <option value="all">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="card">Loading hospitals from database...</div>
        ) : hospitals.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
            <h3 style={{ marginTop: 0 }}>No hospitals match your search</h3>
            <p className="text-muted">Try clearing your city or department filter.</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearch('');
                setCityFilter('all');
                setDeptFilter('all');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid-2">
            {hospitals.map((hospital) => (
              <HospitalCard key={hospital.id} hospital={hospital} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
