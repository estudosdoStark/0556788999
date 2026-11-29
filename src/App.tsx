import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PizzaIntro } from './components/PizzaIntro';
import {
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_TENANT_SETTINGS,
} from './data/demoData';
import { fetchMenu, type MenuPayload } from './lib/apiClient';
import { StorefrontPage } from './pages/StorefrontPage';

const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage }))
);

function isAdminPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === '/admin';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getFallbackMenu(): MenuPayload {
  return {
    tenant: {
      id: 'forno-27',
      adminUid: 'password-admin',
      ...DEMO_TENANT_SETTINGS,
    },
    categories: DEMO_CATEGORIES.map((c) => ({ ...c })),
    products: DEMO_PRODUCTS.map((p) => ({ ...p })),
    storageReady: true,
  };
}

function AppContent() {
  const [routeAdmin, setRouteAdmin] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false
  );
  const [showIntro, setShowIntro] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? !isAdminPath(window.location.pathname) && !prefersReducedMotion()
      : false
  );
  const [menuState, setMenuState] = useState<MenuPayload>(() => getFallbackMenu());
  const [loading, setLoading] = useState(true);
  // Keep admin Bearer token strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setRouteAdmin(isAdminPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshMenu = useCallback(async () => {
    try {
      const payload = await fetchMenu();
      setMenuState(payload);
    } catch {
      // Keep fallback demo data if API is temporarily unreachable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMenu();
  }, [refreshMenu]);

  useEffect(() => {
    document.title = routeAdmin
      ? `${menuState.tenant.name} — Painel Administrativo`
      : `${menuState.tenant.name} — Cardápio Digital`;
  }, [routeAdmin, menuState.tenant.name]);

  const handleFinishIntro = useCallback(() => {
    setShowIntro(false);
  }, []);

  const navigate = (toAdmin: boolean) => {
    const nextPath = toAdmin ? '/admin' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    if (toAdmin) {
      setShowIntro(false);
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
          tenant={menuState.tenant}
          categories={menuState.categories}
          products={menuState.products}
          storageReady={menuState.storageReady}
          authToken={authToken}
          onAuthTokenChange={setAuthToken}
          onRefreshMenu={refreshMenu}
          onNavigateHome={() => navigate(false)}
        />
      </Suspense>
    );
  }

  return (
    <>
      {showIntro && (
        <PizzaIntro restaurantName={menuState.tenant.name} onComplete={handleFinishIntro} />
      )}
      <StorefrontPage
        tenant={menuState.tenant}
        categories={menuState.categories}
        products={menuState.products}
        loading={loading}
        onNavigateAdmin={() => navigate(true)}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
