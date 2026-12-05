import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HomePage } from './pages/HomePage';
import { AuthPage } from './pages/AuthPage';
import { RoleSelectionPage } from './pages/RoleSelectionPage';
import { ProfileSetupPage } from './pages/ProfileSetupPage';
import { ClientDashboardPage } from './pages/ClientDashboardPage';
import { FreelancerDashboardPage } from './pages/FreelancerDashboardPage';

function UnauthenticatedRoutes() {
  const navigate = useNavigate();

  return (
    <Routes>
      <Route
        path="/"
        element={
          <HomePage
            onNavigateAuth={(mode) => navigate(mode === 'login' ? '/login' : '/signup')}
          />
        }
      />
      <Route
        path="/login"
        element={
          <AuthPage
            initialMode="login"
            onBackHome={() => navigate('/')}
            onSwitchMode={(mode) => navigate(mode === 'login' ? '/login' : '/signup')}
          />
        }
      />
      <Route
        path="/signup"
        element={
          <AuthPage
            initialMode="register"
            onBackHome={() => navigate('/')}
            onSwitchMode={(mode) => navigate(mode === 'login' ? '/login' : '/signup')}
          />
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function AppRouter() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Loading VerifiedLog workspace...
      </div>
    );
  }

  if (!user) {
    return <UnauthenticatedRoutes />;
  }

  if (!user.primaryRole) {
    return <RoleSelectionPage />;
  }

  if (!user.isProfileCompleted) {
    return <ProfileSetupPage />;
  }

  return user.primaryRole === 'CLIENT' ? (
    <ClientDashboardPage />
  ) : (
    <FreelancerDashboardPage />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </BrowserRouter>
  );
}
