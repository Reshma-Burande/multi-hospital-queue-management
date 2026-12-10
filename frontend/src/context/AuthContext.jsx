import { createContext, useContext, useEffect, useState } from 'react';
import { fetchCurrentUser, loginUser, registerPatient } from '../api/authApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  async function refreshUser() {
    const token = localStorage.getItem('mediqueue_access_token');
    if (!token) {
      setUser(null);
      setLoadingAuth(false);
      return null;
    }

    try {
      const profile = await fetchCurrentUser();
      setUser(profile);
      return profile;
    } catch {
      localStorage.removeItem('mediqueue_access_token');
      setUser(null);
      return null;
    } finally {
      setLoadingAuth(false);
    }
  }

  useEffect(() => {
    refreshUser();
  }, []);

  async function login(credentials) {
    const data = await loginUser(credentials);
    if (data?.access_token) {
      localStorage.setItem('mediqueue_access_token', data.access_token);
    }
    setUser(data?.user || null);
    return data;
  }

  async function register(payload) {
    const createdUser = await registerPatient(payload);
    return createdUser;
  }

  function logout() {
    localStorage.removeItem('mediqueue_access_token');
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isAdmin: user?.role === 'admin',
        isPatient: user?.role === 'patient',
        loadingAuth,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
