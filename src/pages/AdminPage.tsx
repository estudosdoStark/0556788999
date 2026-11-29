import {
  ArrowLeft,
  Download,
  Edit3,
  FolderOpen,
  ImagePlus,
  Lock,
  LogOut,
  Package,
  Plus,
  QrCode,
  RotateCcw,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProductVisual } from '../components/ProductVisual';
import { DEMO_IMAGES } from '../data/demoData';
import {
  deleteCategory,
  deleteProduct,
  fetchAuthStatus,
  loginWithPassword,
  restoreDemoCatalog,
  saveCategory,
  saveProduct,
  slugify,
  toggleProductAvailability,
  updateSettings,
  uploadImage,
  verifySession,
  type AuthStatusPayload,
} from '../lib/apiClient';
import { prepareImageForUpload } from '../lib/imageUpload';
import { formatCurrencyBRL } from '../lib/whatsapp';
import type { Category, Product, TenantConfig } from '../types/menu';

interface VariantDraft {
  label: string;
  price: string;
}

interface AdminPageProps {
  tenant: TenantConfig;
  categories: Category[];
  products: Product[];
  storageReady: boolean;
  authToken: string | null;
  onAuthTokenChange: (token: string | null) => void;
  onRefreshMenu: () => Promise<void>;
  onNavigateHome: () => void;
}

type AdminTab = 'produtos' | 'categorias' | 'configuracoes' | 'qrcode';

export function AdminPage({
  tenant,
  categories,
  products,
  storageReady,
  authToken,
  onAuthTokenChange,
  onRefreshMenu,
  onNavigateHome,
}: AdminPageProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  // Login state
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Admin navigation & feedback
  const [activeTab, setActiveTab] = useState<AdminTab>('produtos');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Product editor state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodVariants, setProdVariants] = useState<VariantDraft[]>([]);
  const [prodCategory, setProdCategory] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodOrder, setProdOrder] = useState('1');
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);
  const [uploadingProductPhoto, setUploadingProductPhoto] = useState(false);
  const prodPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Category editor state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [showCatForm, setShowCatForm] = useState(false);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catOrder, setCatOrder] = useState('1');
  const [catActive, setCatActive] = useState(true);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(null);

  // Settings editor state
  const [setName, setSetName] = useState(tenant.name);
  const [setLogoUrl, setSetLogoUrl] = useState(tenant.logoUrl ?? '');
  const [setHours, setSetHours] = useState(tenant.openingHours);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // QR Code state
  const [qrTargetUrl, setQrTargetUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [qrDataUrl, setQrDataUrl] = useState('');
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    async function initAuth() {
      try {
        const status = await fetchAuthStatus();
        if (!active) return;
        setAuthStatus(status);
        if (authToken) {
          try {
            await verifySession(authToken);
          } catch {
            if (active) onAuthTokenChange(null);
          }
        }
      } catch {
        if (active) {
          setAuthStatus({ configured: true, storageReady: true });
          setLoginError('Não foi possível verificar o servidor. Confira se a API está ativa.');
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    }
    void initAuth();
    return () => {
      active = false;
    };
  }, [authToken, onAuthTokenChange]);

  useEffect(() => {
    setSetName(tenant.name);
    setSetLogoUrl(tenant.logoUrl ?? '');
    setSetHours(tenant.openingHours);
  }, [tenant]);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  );

  const sortedProducts = useMemo(
    () => [...products].sort((a, b) => a.order - b.order),
    [products]
  );

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    categories.forEach((c) => map.set(c.id, c));
    return map;
  }, [categories]);

  const productCountByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach((p) => {
      counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    });
    return counts;
  }, [products]);

  useEffect(() => {
    if (activeTab !== 'qrcode' || !qrTargetUrl.trim()) return;
    let active = true;
    QRCode.toDataURL(qrTargetUrl.trim(), {
      width: 512,
      margin: 2,
      color: {
        dark: '#1A1614',
        light: '#FFFDF9',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [activeTab, qrTargetUrl]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setSubmittingAuth(true);
    try {
      const { token } = await loginWithPassword(password);
      onAuthTokenChange(token);
      setPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Senha incorreta.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const openNewProductForm = () => {
    setEditingProductId(null);
    setProdName('');
    setProdDesc('');
    setProdPrice('');
    setProdVariants([]);
    setProdCategory(sortedCategories[0]?.id ?? '');
    setProdImageUrl('');
    setProdAvailable(true);
    setProdFeatured(false);
    setProdOrder(String(products.length + 1));
    setShowProductForm(true);
  };

  const openEditProductForm = (product: Product) => {
    setEditingProductId(product.id);
    setProdName(product.name);
    setProdDesc(product.description);
    setProdPrice(String(product.price));
    setProdVariants(
      Array.isArray(product.variants)
        ? product.variants.map((v) => ({ label: v.label, price: String(v.price) }))
        : []
    );
    setProdCategory(product.categoryId);
    setProdImageUrl(product.imageUrl ?? '');
    setProdAvailable(product.available);
    setProdFeatured(product.featured);
    setProdOrder(String(product.order));
    setShowProductForm(true);
  };

  const handleUploadProductPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !authToken) return;
    setUploadingProductPhoto(true);
    try {
      const prepared = await prepareImageForUpload(file, {
        maxDimension: 960,
        preserveTransparency: false,
      });
      const { url } = await uploadImage(authToken, prepared);
      setProdImageUrl(url);
      notify('ok', 'Foto anexada. Clique em "Salvar produto" para concluir.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Não foi possível enviar a foto.');
    } finally {
      setUploadingProductPhoto(false);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !authToken) return;
    setUploadingLogo(true);
    try {
      const prepared = await prepareImageForUpload(file, {
        maxDimension: 420,
        preserveTransparency: true,
      });
      const { url } = await uploadImage(authToken, prepared);
      setSetLogoUrl(url);
      notify('ok', 'Logotipo anexado. Clique em "Salvar configurações" para aplicar.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Não foi possível enviar o logotipo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;

    const cleanedVariants = prodVariants
      .map((v) => ({
        label: v.label.trim(),
        price: Number(v.price.replace(',', '.')),
      }))
      .filter((v) => v.label.length > 0 || Number.isFinite(v.price));

    for (const v of cleanedVariants) {
      if (!v.label) {
        notify('err', 'Preencha o nome de cada tamanho ou remova a linha vazia.');
        return;
      }
      if (!Number.isFinite(v.price) || v.price < 0 || v.price > 10000) {
        notify('err', `Informe um preço válido para "${v.label}".`);
        return;
      }
    }

    const parsedBasePrice = Number(prodPrice.replace(',', '.'));
    const effectivePrice =
      cleanedVariants.length > 0
        ? Math.min(...cleanedVariants.map((v) => v.price))
        : parsedBasePrice;

    if (!Number.isFinite(effectivePrice) || effectivePrice < 0 || effectivePrice > 10000) {
      notify('err', 'Informe um preço válido para o produto.');
      return;
    }

    setBusy(true);
    try {
      await saveProduct(authToken, {
        id: editingProductId ?? undefined,
        name: prodName,
        description: prodDesc,
        price: effectivePrice,
        variants: cleanedVariants.length > 0 ? cleanedVariants : undefined,
        categoryId: prodCategory,
        imageUrl: prodImageUrl,
        available: prodAvailable,
        featured: prodFeatured,
        order: Number(prodOrder) || 0,
      });
      await onRefreshMenu();
      setShowProductForm(false);
      notify('ok', editingProductId ? 'Produto atualizado.' : 'Produto adicionado ao cardápio.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao salvar produto.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAvailability = async (product: Product) => {
    if (!authToken) return;
    setBusy(true);
    try {
      await toggleProductAvailability(authToken, product.id, !product.available);
      await onRefreshMenu();
      notify(
        'ok',
        !product.available ? `${product.name} ativado no cardápio.` : `${product.name} pausado.`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao atualizar disponibilidade.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!authToken) return;
    setBusy(true);
    try {
      await deleteProduct(authToken, productId);
      await onRefreshMenu();
      setConfirmDeleteProdId(null);
      notify('ok', 'Produto excluído.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao excluir produto.');
    } finally {
      setBusy(false);
    }
  };

  const openNewCatForm = () => {
    setEditingCatId(null);
    setCatName('');
    setCatSlug('');
    setCatOrder(String(categories.length + 1));
    setCatActive(true);
    setShowCatForm(true);
  };

  const openEditCatForm = (cat: Category) => {
    setEditingCatId(cat.id);
    setCatName(cat.name);
    setCatSlug(cat.slug);
    setCatOrder(String(cat.order));
    setCatActive(cat.active);
    setShowCatForm(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setBusy(true);
    try {
      await saveCategory(authToken, {
        id: editingCatId ?? undefined,
        name: catName,
        slug: catSlug || slugify(catName),
        order: Number(catOrder) || 0,
        active: catActive,
      });
      await onRefreshMenu();
      setShowCatForm(false);
      notify('ok', editingCatId ? 'Categoria atualizada.' : 'Categoria criada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao salvar categoria.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (!authToken) return;
    const linked = productCountByCategory.get(catId) ?? 0;
    if (linked > 0) {
      notify('err', `Não é possível excluir: há ${linked} produto(s) vinculado(s) a esta categoria.`);
      return;
    }
    setBusy(true);
    try {
      await deleteCategory(authToken, catId);
      await onRefreshMenu();
      setConfirmDeleteCatId(null);
      notify('ok', 'Categoria excluída.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao excluir categoria.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setBusy(true);
    try {
      await updateSettings(authToken, {
        name: setName,
        logoUrl: setLogoUrl,
        openingHours: setHours,
      });
      await onRefreshMenu();
      notify('ok', 'Configurações atualizadas.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreDemo = async () => {
    if (!authToken) return;
    setBusy(true);
    try {
      await restoreDemoCatalog(authToken);
      await onRefreshMenu();
      notify('ok', 'Cardápio demonstrativo FORNO 27 restaurado.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao restaurar cardápio.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadQrPng = async () => {
    if (!qrTargetUrl.trim()) return;
    try {
      const canvas = qrCanvasRef.current || document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 1140;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FAF6F0';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#E5DDD0';
      ctx.lineWidth = 6;
      ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      ctx.fillStyle = '#C83228';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CARDÁPIO DIGITAL', canvas.width / 2, 100);

      ctx.fillStyle = '#1A1614';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(tenant.name.toUpperCase(), canvas.width / 2, 165);

      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, qrTargetUrl.trim(), {
        width: 680,
        margin: 2,
        color: {
          dark: '#1A1614',
          light: '#FFFDF9',
        },
      });
      ctx.drawImage(qrCanvas, (canvas.width - 680) / 2, 220, 680, 680);

      ctx.fillStyle = '#524942';
      ctx.font = '600 28px sans-serif';
      ctx.fillText('Aponte a câmera do celular para abrir o cardápio', canvas.width / 2, 975);

      ctx.fillStyle = '#8B8077';
      ctx.font = '22px sans-serif';
      ctx.fillText(qrTargetUrl.trim().slice(0, 58), canvas.width / 2, 1025);

      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `qrcode-${tenant.slug || 'cardapio'}.png`;
      link.click();
    } catch {
      notify('err', 'Não foi possível gerar o arquivo PNG do QR Code.');
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <p className="text-sm text-[#655B54]">Verificando acesso...</p>
      </div>
    );
  }

  // PASSWORD-ONLY LOGIN (strictly backed by server ADMIN_PASSWORD)
  if (!authToken) {
    const isLockedUnconfigured = authStatus !== null && !authStatus.configured;

    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#1A1614] flex flex-col justify-center items-center px-4 py-12">
        <div className="w-full max-w-sm bg-[#FFFDF9] border border-[#E5DDD0] rounded-2xl p-7 sm:p-8">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#655B54] hover:text-[#1A1614] mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Voltar para o cardápio</span>
          </button>

          <div className="w-10 h-10 rounded-xl bg-[#F3ECE1] text-[#C83228] flex items-center justify-center mb-4">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>

          <h1 className="font-display text-2xl font-extrabold text-[#1A1614]">
            {isLockedUnconfigured ? 'Painel bloqueado' : 'Painel administrativo'}
          </h1>
          <p className="mt-1.5 text-sm text-[#655B54] leading-relaxed">
            {isLockedUnconfigured
              ? 'Por segurança, nenhuma senha pode ser criada pelo site. Defina a variável ADMIN_PASSWORD no painel do servidor (Cloudflare Pages ou Secrets) para liberar o acesso.'
              : `Digite a senha para gerenciar o cardápio de ${tenant.name}.`}
          </p>

          {!storageReady && (
            <div className="mt-4 p-3 rounded-lg bg-[#C83228]/10 border border-[#C83228]/30 text-xs text-[#9E1F17] leading-relaxed">
              No Cloudflare Pages, vincule um KV Namespace chamado <code className="font-mono font-semibold">MENU_KV</code> em <strong>Settings → Functions</strong> para salvar alterações.
            </div>
          )}

          {!isLockedUnconfigured && (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="admin-pass" className="block text-xs font-semibold text-[#1A1614] mb-1.5">
                  Senha
                </label>
                <input
                  id="admin-pass"
                  type="password"
                  required
                  autoFocus
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              {loginError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#C83228]/10 border border-[#C83228]/30 text-xs text-[#9E1F17] leading-relaxed"
                >
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full py-3 px-4 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {submittingAuth ? 'Entrando...' : 'Entrar'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1A1614] flex flex-col">
      {/* Top Admin Bar */}
      <header className="bg-[#FFFDF9] border-b border-[#E5DDD0] sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#524942] hover:text-[#1A1614] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Ver cardápio</span>
            </button>
            <span className="text-[#D9CEBE]" aria-hidden="true">/</span>
            <h1 className="font-display text-lg font-bold text-[#1A1614] truncate">
              {tenant.name} · Painel
            </h1>
          </div>

          <button
            type="button"
            onClick={() => onAuthTokenChange(null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 flex-1 space-y-6">
        {!storageReady && (
          <div className="p-4 rounded-xl bg-[#C83228]/10 border border-[#C83228]/30 text-xs text-[#9E1F17] leading-relaxed">
            Para salvar alterações no Cloudflare Pages, vincule um KV Namespace com o nome <code className="font-mono font-semibold">MENU_KV</code> em <strong>Settings → Functions → KV namespace bindings</strong>.
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`px-4 py-3 rounded-xl border text-sm font-medium ${
              feedback.type === 'ok'
                ? 'bg-[#FFFDF9] border-[#2E6F40]/40 text-[#225430]'
                : 'bg-[#C83228]/10 border-[#C83228]/30 text-[#9E1F17]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Admin Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Seções do painel administrativo"
          className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-[#E5DDD0]"
        >
          {(
            [
              { id: 'produtos', label: 'Produtos', icon: Package },
              { id: 'categorias', label: 'Categorias', icon: FolderOpen },
              { id: 'configuracoes', label: 'Configurações', icon: Settings },
              { id: 'qrcode', label: 'QR Code', icon: QrCode },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1A1614] text-white'
                    : 'bg-[#F3ECE1] text-[#524942] hover:text-[#1A1614]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB: PRODUTOS */}
        {activeTab === 'produtos' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold">Produtos do cardápio</h2>
                <p className="text-xs text-[#655B54]">
                  Adicione sabores, ajuste preços, altere fotos por URL ou pause itens esgotados.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRestoreDemo()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] border border-[#D9CEBE] bg-[#FFFDF9] hover:bg-[#F3ECE1] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restaurar modelo</span>
                </button>
                <button
                  type="button"
                  disabled={sortedCategories.length === 0}
                  onClick={openNewProductForm}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] disabled:bg-[#D9CEBE] disabled:text-[#655B54] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Novo produto</span>
                </button>
              </div>
            </div>

            {showProductForm && (
              <form
                onSubmit={handleSaveProduct}
                className="bg-[#FFFDF9] border border-[#D9CEBE] rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold">
                    {editingProductId ? 'Editar produto' : 'Adicionar novo produto'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowProductForm(false)}
                    className="text-xs font-semibold text-[#655B54] hover:text-[#1A1614] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="p-name" className="block text-xs font-semibold mb-1">
                      Nome do produto *
                    </label>
                    <input
                      id="p-name"
                      type="text"
                      required
                      maxLength={80}
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder="Ex.: Margherita Especial"
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="p-price" className="block text-xs font-semibold mb-1">
                        {prodVariants.length > 0 ? 'Menor preço (automático)' : 'Preço (R$) *'}
                      </label>
                      <input
                        id="p-price"
                        type="text"
                        required={prodVariants.length === 0}
                        disabled={prodVariants.length > 0}
                        value={
                          prodVariants.length > 0
                            ? (() => {
                                const prices = prodVariants
                                  .map((v) => Number(v.price.replace(',', '.')))
                                  .filter((n) => Number.isFinite(n) && n >= 0);
                                return prices.length > 0 ? String(Math.min(...prices)) : '0';
                              })()
                            : prodPrice
                        }
                        onChange={(e) => setProdPrice(e.target.value)}
                        placeholder="58.00"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg tabular-nums disabled:opacity-60 focus:outline-none focus:border-[#C83228]"
                      />
                    </div>

                    <div>
                      <label htmlFor="p-order" className="block text-xs font-semibold mb-1">
                        Ordem
                      </label>
                      <input
                        id="p-order"
                        type="number"
                        min={0}
                        max={10000}
                        value={prodOrder}
                        onChange={(e) => setProdOrder(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg tabular-nums focus:outline-none focus:border-[#C83228]"
                      />
                    </div>
                  </div>
                </div>

                {/* SIZE / PRICE VARIANTS */}
                <div className="p-4 bg-[#FAF6F0] border border-[#D9CEBE] rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-semibold text-[#1A1614]">
                        Tamanhos e preços (opcional)
                      </span>
                      <span className="text-xs text-[#655B54]">
                        Use se o item tiver opções como Broto, Média ou Grande.
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {prodVariants.length === 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setProdVariants([
                              { label: 'Broto (25 cm)', price: prodPrice || '42' },
                              { label: 'Grande (35 cm)', price: prodPrice || '58' },
                            ])
                          }
                          className="px-2.5 py-1.5 text-xs font-semibold bg-[#F3ECE1] hover:bg-[#EAE0D0] text-[#1A1614] rounded-lg cursor-pointer"
                        >
                          Usar Broto / Grande
                        </button>
                      )}
                      {prodVariants.length < 10 && (
                        <button
                          type="button"
                          onClick={() =>
                            setProdVariants((prev) => [...prev, { label: '', price: '' }])
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-[#D9CEBE] bg-[#FFFDF9] hover:bg-[#F3ECE1] rounded-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Adicionar tamanho</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {prodVariants.length > 0 && (
                    <div className="space-y-2">
                      {prodVariants.map((variant, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={40}
                            value={variant.label}
                            onChange={(e) =>
                              setProdVariants((prev) =>
                                prev.map((item, i) =>
                                  i === index ? { ...item, label: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Ex.: Grande (35 cm)"
                            className="flex-1 min-w-0 px-3 py-2 text-sm bg-[#FFFDF9] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                          />
                          <input
                            type="text"
                            value={variant.price}
                            onChange={(e) =>
                              setProdVariants((prev) =>
                                prev.map((item, i) =>
                                  i === index ? { ...item, price: e.target.value } : item
                                )
                              )
                            }
                            placeholder="58.00"
                            className="w-28 px-3 py-2 text-sm bg-[#FFFDF9] border border-[#D9CEBE] rounded-lg tabular-nums focus:outline-none focus:border-[#C83228]"
                          />
                          <button
                            type="button"
                            aria-label="Remover tamanho"
                            onClick={() =>
                              setProdVariants((prev) => prev.filter((_, i) => i !== index))
                            }
                            className="p-2 text-[#655B54] hover:text-[#C83228] rounded-lg cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="p-cat" className="block text-xs font-semibold mb-1">
                    Categoria *
                  </label>
                  <select
                    id="p-cat"
                    required
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                  >
                    {sortedCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="p-desc" className="block text-xs font-semibold mb-1">
                    Descrição (até 280 caracteres)
                  </label>
                  <textarea
                    id="p-desc"
                    rows={2}
                    maxLength={280}
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    placeholder="Descreva os ingredientes principais..."
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold mb-1.5">
                    Foto do produto (opcional)
                  </span>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 bg-[#FAF6F0] border border-[#D9CEBE] rounded-xl">
                    <div className="w-24 h-20 rounded-lg overflow-hidden bg-[#EFE7DA] border border-[#E5DDD0] shrink-0">
                      <ProductVisual
                        imageUrl={prodImageUrl}
                        alt={prodName || 'Pré-visualização da foto'}
                        categorySlug={categoryMap.get(prodCategory)?.slug}
                        title={prodName || 'Sem foto'}
                        lazy={false}
                      />
                    </div>

                    <div className="flex-1 space-y-2">
                      <input
                        ref={prodPhotoInputRef}
                        id="p-img-file"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => void handleUploadProductPhoto(e)}
                        className="sr-only"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingProductPhoto || busy}
                          onClick={() => prodPhotoInputRef.current?.click()}
                          className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] bg-[#1A1614] hover:bg-[#C83228] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {uploadingProductPhoto
                              ? 'Enviando foto...'
                              : prodImageUrl
                                ? 'Trocar foto'
                                : 'Anexar foto'}
                          </span>
                        </button>

                        {prodImageUrl && (
                          <button
                            type="button"
                            disabled={uploadingProductPhoto || busy}
                            onClick={() => setProdImageUrl('')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] border border-[#D9CEBE] bg-[#FFFDF9] hover:bg-[#F3ECE1] text-xs font-semibold text-[#524942] rounded-lg transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remover</span>
                          </button>
                        )}
                      </div>

                      <p className="text-xs text-[#655B54]">
                        Escolha uma imagem da galeria ou tire uma foto pelo celular (JPG, PNG ou WebP).
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[#655B54]">Ou use uma foto pronta:</span>
                    {(
                      [
                        ['Margherita', DEMO_IMAGES.margherita],
                        ['Pepperoni', DEMO_IMAGES.pepperoni],
                        ['Burrata', DEMO_IMAGES.burrata],
                        ['4 Queijos', DEMO_IMAGES.quatroQueijos],
                        ['Doce', DEMO_IMAGES.docePistache],
                      ] as const
                    ).map(([label, url]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setProdImageUrl(url)}
                        className="px-2 py-1 bg-[#F3ECE1] hover:bg-[#EAE0D0] rounded text-[#1A1614] cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prodAvailable}
                      onChange={(e) => setProdAvailable(e.target.checked)}
                      className="w-4 h-4 accent-[#C83228]"
                    />
                    <span>Disponível no cardápio</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prodFeatured}
                      onChange={(e) => setProdFeatured(e.target.checked)}
                      className="w-4 h-4 accent-[#C83228]"
                    />
                    <span>Exibir nos Destaques</span>
                  </label>
                </div>

                <div className="pt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowProductForm(false)}
                    className="px-4 py-2.5 text-sm font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busy || uploadingProductPhoto}
                    className="px-5 py-2.5 bg-[#C83228] hover:bg-[#A8251C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    {busy ? 'Salvando...' : 'Salvar produto'}
                  </button>
                </div>
              </form>
            )}

            <div className="bg-[#FFFDF9] border border-[#E5DDD0] rounded-xl divide-y divide-[#E5DDD0]">
              {sortedProducts.map((product) => {
                const cat = categoryMap.get(product.categoryId);
                return (
                  <div
                    key={product.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-16 h-12 rounded-lg overflow-hidden bg-[#F3ECE1] border border-[#E5DDD0] shrink-0">
                        <ProductVisual
                          imageUrl={product.imageUrl}
                          alt={product.name}
                          categorySlug={cat?.slug}
                          title={product.name}
                          lazy={true}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-[#655B54]">
                          <span>{cat?.name ?? 'Sem categoria'}</span>
                          {product.featured && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#C83228] font-semibold">Destaque</span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display text-base font-bold text-[#1A1614] truncate">
                          {product.name}
                        </h3>
                        <p className="text-xs text-[#524942] tabular-nums">
                          {product.variants && product.variants.length > 0
                            ? `A partir de ${formatCurrencyBRL(
                                Math.min(...product.variants.map((v) => v.price))
                              )} · ${product.variants.map((v) => v.label).join(' · ')}`
                            : formatCurrencyBRL(product.price)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleAvailability(product)}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                          product.available
                            ? 'bg-[#FAF6F0] border-[#D9CEBE] text-[#1A1614] hover:bg-[#F3ECE1]'
                            : 'bg-[#C83228]/10 border-[#C83228]/30 text-[#9E1F17]'
                        }`}
                      >
                        {product.available ? 'Ativo' : 'Pausado'}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditProductForm(product)}
                        aria-label={`Editar ${product.name}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>

                      {confirmDeleteProdId === product.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteProduct(product.id)}
                            className="px-3 py-1.5 min-h-[36px] text-xs font-semibold bg-[#C83228] text-white rounded-lg cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProdId(null)}
                            className="px-2 py-1.5 min-h-[36px] text-xs text-[#655B54] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProdId(product.id)}
                          aria-label={`Excluir ${product.name}`}
                          className="p-2 min-h-[36px] text-[#655B54] hover:text-[#C83228] border border-transparent hover:border-[#E5DDD0] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB: CATEGORIAS */}
        {activeTab === 'categorias' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold">Categorias</h2>
                <p className="text-xs text-[#655B54]">
                  Organize as seções do cardápio. Categorias com produtos vinculados não podem ser excluídas.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewCatForm}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Nova categoria</span>
              </button>
            </div>

            {showCatForm && (
              <form
                onSubmit={handleSaveCategory}
                className="bg-[#FFFDF9] border border-[#D9CEBE] rounded-xl p-6 space-y-4"
              >
                <h3 className="font-display text-lg font-bold">
                  {editingCatId ? 'Editar categoria' : 'Nova categoria'}
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="c-name" className="block text-xs font-semibold mb-1">
                      Nome *
                    </label>
                    <input
                      id="c-name"
                      type="text"
                      required
                      maxLength={60}
                      value={catName}
                      onChange={(e) => {
                        setCatName(e.target.value);
                        if (!editingCatId) setCatSlug(slugify(e.target.value));
                      }}
                      placeholder="Ex.: Pizzas Veganas"
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                    />
                  </div>

                  <div>
                    <label htmlFor="c-slug" className="block text-xs font-semibold mb-1">
                      Identificador (slug)
                    </label>
                    <input
                      id="c-slug"
                      type="text"
                      maxLength={60}
                      value={catSlug}
                      onChange={(e) => setCatSlug(slugify(e.target.value))}
                      placeholder="pizzas-veganas"
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                    />
                  </div>

                  <div>
                    <label htmlFor="c-order" className="block text-xs font-semibold mb-1">
                      Ordem
                    </label>
                    <input
                      id="c-order"
                      type="number"
                      min={0}
                      max={10000}
                      value={catOrder}
                      onChange={(e) => setCatOrder(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg tabular-nums focus:outline-none focus:border-[#C83228]"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={catActive}
                    onChange={(e) => setCatActive(e.target.checked)}
                    className="w-4 h-4 accent-[#C83228]"
                  />
                  <span>Categoria visível no cardápio público</span>
                </label>

                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCatForm(false)}
                    className="px-4 py-2.5 text-sm font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 bg-[#C83228] hover:bg-[#A8251C] text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    {busy ? 'Salvando...' : 'Salvar categoria'}
                  </button>
                </div>
              </form>
            )}

            <div className="bg-[#FFFDF9] border border-[#E5DDD0] rounded-xl divide-y divide-[#E5DDD0]">
              {sortedCategories.map((cat) => {
                const linkedCount = productCountByCategory.get(cat.id) ?? 0;
                return (
                  <div
                    key={cat.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-xs text-[#655B54] flex items-center gap-2">
                        <span className="tabular-nums">Ordem {cat.order}</span>
                        <span aria-hidden="true">·</span>
                        <span>{cat.active ? 'Ativa' : 'Oculta'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {linkedCount} {linkedCount === 1 ? 'produto' : 'produtos'}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-[#1A1614] mt-0.5">
                        {cat.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditCatForm(cat)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>

                      {linkedCount > 0 ? (
                        <span className="text-xs text-[#655B54] px-2">
                          Vinculada a produtos
                        </span>
                      ) : confirmDeleteCatId === cat.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteCategory(cat.id)}
                            className="px-3 py-1.5 min-h-[36px] text-xs font-semibold bg-[#C83228] text-white rounded-lg cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCatId(null)}
                            className="px-2 py-1.5 min-h-[36px] text-xs text-[#655B54] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCatId(cat.id)}
                          aria-label={`Excluir categoria ${cat.name}`}
                          className="p-2 min-h-[36px] text-[#655B54] hover:text-[#C83228] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB: CONFIGURAÇÕES */}
        {activeTab === 'configuracoes' && (
          <section className="max-w-2xl space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold">Configurações do cardápio</h2>
              <p className="text-xs text-[#655B54]">
                Atualize o nome, logotipo e horário exibidos no topo do cardápio público.
              </p>
            </div>

            <form
              onSubmit={handleSaveSettings}
              className="bg-[#FFFDF9] border border-[#E5DDD0] rounded-xl p-6 space-y-4"
            >
              <div>
                <label htmlFor="s-name" className="block text-xs font-semibold mb-1">
                  Nome da pizzaria *
                </label>
                <input
                  id="s-name"
                  type="text"
                  required
                  maxLength={100}
                  value={setName}
                  onChange={(e) => setSetName(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold mb-1.5">
                  Logotipo da pizzaria (opcional)
                </span>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 bg-[#FAF6F0] border border-[#D9CEBE] rounded-xl">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#EFE7DA] border border-[#E5DDD0] flex items-center justify-center shrink-0">
                    {setLogoUrl ? (
                      <img
                        src={setLogoUrl}
                        alt={setName || 'Logotipo'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="w-5 h-5 text-[#655B54]" aria-hidden="true" />
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <input
                      ref={logoInputRef}
                      id="s-logo-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={(e) => void handleUploadLogo(e)}
                      className="sr-only"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={uploadingLogo || busy}
                        onClick={() => logoInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] bg-[#1A1614] hover:bg-[#C83228] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {uploadingLogo
                            ? 'Enviando logo...'
                            : setLogoUrl
                              ? 'Trocar logotipo'
                              : 'Anexar logotipo'}
                        </span>
                      </button>

                      {setLogoUrl && (
                        <button
                          type="button"
                          disabled={uploadingLogo || busy}
                          onClick={() => setSetLogoUrl('')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] border border-[#D9CEBE] bg-[#FFFDF9] hover:bg-[#F3ECE1] text-xs font-semibold text-[#524942] rounded-lg transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remover</span>
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-[#655B54]">
                      Envie a imagem da marca para aparecer no cabeçalho do cardápio.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="s-hours" className="block text-xs font-semibold mb-1">
                  Horário de funcionamento
                </label>
                <input
                  id="s-hours"
                  type="text"
                  maxLength={220}
                  value={setHours}
                  onChange={(e) => setSetHours(e.target.value)}
                  placeholder="Terça a Domingo · 18h às 23h30"
                  className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={busy || uploadingLogo}
                  className="px-6 py-3 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  {busy ? 'Salvando...' : 'Salvar configurações'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* TAB: QR CODE */}
        {activeTab === 'qrcode' && (
          <section className="max-w-2xl space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold">QR Code do cardápio</h2>
              <p className="text-xs text-[#655B54]">
                Gere e baixe em PNG para imprimir em mesas, balcão ou caixas de pizza.
              </p>
            </div>

            <div className="bg-[#FFFDF9] border border-[#E5DDD0] rounded-xl p-6 space-y-6">
              <div>
                <label htmlFor="qr-url" className="block text-xs font-semibold mb-1">
                  Endereço público do cardápio
                </label>
                <input
                  id="qr-url"
                  type="url"
                  value={qrTargetUrl}
                  onChange={(e) => setQrTargetUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-6 p-6 bg-[#FAF6F0] border border-[#E5DDD0] rounded-xl">
                <div className="w-52 h-52 bg-[#FFFDF9] border border-[#E5DDD0] rounded-xl p-3 flex items-center justify-center shrink-0">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR Code do cardápio de ${tenant.name}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-[#655B54]">Gerando QR Code...</span>
                  )}
                </div>

                <div className="space-y-3 text-center sm:text-left">
                  <p className="text-xs font-semibold text-[#C83228]">Pronto para impressão</p>
                  <h3 className="font-display text-xl font-bold text-[#1A1614]">
                    {tenant.name}
                  </h3>
                  <p className="text-xs text-[#524942] break-all">
                    {qrTargetUrl}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleDownloadQrPng()}
                    className="inline-flex items-center gap-2 px-5 py-3 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Baixar QR Code em PNG</span>
                  </button>
                </div>
              </div>
              <canvas ref={qrCanvasRef} className="hidden" aria-hidden="true" />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
