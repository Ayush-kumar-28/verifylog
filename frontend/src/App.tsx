import { Suspense, lazy } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HomePage } from './pages/HomePage';
import { AuthPage } from './pages/AuthPage';
import { RoleSelectionPage } from './pages/RoleSelectionPage';
import { ProfileSetupPage } from './pages/ProfileSetupPage';
import { PublicProfilePage } from './pages/PublicProfilePage';

const ClientDashboardPage = lazy(() =>
  import('./pages/ClientDashboardPage').then((m) => ({ default: m.ClientDashboardPage })),
);
const FreelancerDashboardPage = lazy(() =>
  import('./pages/FreelancerDashboardPage').then((m) => ({ default: m.FreelancerDashboardPage })),
);

function TokenAuthScreen({ mode }: { mode: 'reset' | 'verify' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  if (mode === 'reset' && user) {
    return <Navigate to="/" replace />;
  }
  return (
    <AuthPage
      initialMode={mode}
      initialToken={params.get('token') ?? ''}
      onBackHome={() => navigate('/')}
      onSwitchMode={(nextMode) => navigate(nextMode === 'login' ? '/login' : '/signup')}
      onDone={() => navigate('/')}
    />
  );
}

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
      <Route path="/reset-password" element={<TokenAuthScreen mode="reset" />} />
      <Route path="/verify-email" element={<TokenAuthScreen mode="verify" />} />
      <Route path="/freelancers/:idOrSlug" element={<PublicProfilePage />} />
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

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
          Loading VerifiedLog workspace...
        </div>
      }
    >
      <Routes>
        <Route path="/freelancers/:idOrSlug" element={<PublicProfilePage />} />
        <Route path="/verify-email" element={<TokenAuthScreen mode="verify" />} />
        <Route path="/reset-password" element={<TokenAuthScreen mode="reset" />} />
        <Route
          path="*"
          element={
            !user ? (
              <UnauthenticatedRoutes />
            ) : !user.primaryRole ? (
              <RoleSelectionPage />
            ) : !user.isProfileCompleted ? (
              <ProfileSetupPage />
            ) : user.primaryRole === 'CLIENT' ? (
              <ClientDashboardPage />
            ) : (
              <FreelancerDashboardPage />
            )
          }
        />
      </Routes>
    </Suspense>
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
