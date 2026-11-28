import { lazy, Suspense, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TENANT_ID } from './lib/firebase';
import {
  getDemoFallbackState,
  subscribeTenantData,
  type TenantSnapshotState,
} from './lib/tenantService';
import { StorefrontPage } from './pages/StorefrontPage';

const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage }))
);

function isAdminPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === '/admin';
}

function AppContent() {
  const [routeAdmin, setRouteAdmin] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false
  );
  const [tenantState, setTenantState] = useState<TenantSnapshotState>(() =>
    getDemoFallbackState()
  );
  const [loading, setLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState<Error | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setRouteAdmin(isAdminPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeTenantData(
      TENANT_ID,
      (next) => {
        setTenantState(next);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setSnapshotError(err);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    document.title = routeAdmin
      ? `${tenantState.tenant.name} — Painel Administrativo`
      : `${tenantState.tenant.name} — Pizzaria Artesanal`;
  }, [routeAdmin, tenantState.tenant.name]);

  if (snapshotError) {
    throw snapshotError;
  }

  const navigate = (toAdmin: boolean) => {
    const nextPath = toAdmin ? '/admin' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRouteAdmin(toAdmin);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (routeAdmin) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
            <p className="text-sm text-[#655B54]">Carregando painel administrativo...</p>
          </div>
        }
      >
        <AdminPage
          tenant={tenantState.tenant}
          categories={tenantState.categories}
          products={tenantState.products}
          tenantExistsInDb={tenantState.tenantExistsInDb}
          isUsingDemoCatalog={tenantState.isUsingDemoCatalog}
          onNavigateHome={() => navigate(false)}
        />
      </Suspense>
    );
  }

  return (
    <StorefrontPage
      tenant={tenantState.tenant}
      categories={tenantState.categories}
      products={tenantState.products}
      loading={loading}
      onNavigateAdmin={() => navigate(true)}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
