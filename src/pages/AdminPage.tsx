import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Edit3,
  FolderOpen,
  LogOut,
  Package,
  Plus,
  QrCode,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProductVisual } from '../components/ProductVisual';
import { DEMO_IMAGES } from '../data/demoData';
import { auth, TENANT_ID } from '../lib/firebase';
import {
  BOOTSTRAP_OWNER_EMAIL,
  bootstrapTenantForOwner,
  deleteCategory,
  deleteProduct,
  saveCategory,
  saveProduct,
  seedDemoCatalogForTenant,
  slugify,
  toggleProductAvailability,
  updateTenantSettings,
} from '../lib/tenantService';
import { formatCurrencyBRL } from '../lib/whatsapp';
import type { Category, Product, TenantConfig } from '../types/menu';

interface AdminPageProps {
  tenant: TenantConfig;
  categories: Category[];
  products: Product[];
  tenantExistsInDb: boolean;
  isUsingDemoCatalog: boolean;
  onNavigateHome: () => void;
}

type AdminTab = 'produtos' | 'categorias' | 'configuracoes' | 'qrcode';

export function AdminPage({
  tenant,
  categories,
  products,
  tenantExistsInDb,
  isUsingDemoCatalog,
  onNavigateHome,
}: AdminPageProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Admin navigation & feedback
  const [activeTab, setActiveTab] = useState<AdminTab>('produtos');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);

  // Product editor state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodOrder, setProdOrder] = useState('1');
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);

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
  const [setWhatsapp, setSetWhatsapp] = useState(tenant.whatsapp);
  const [setAddress, setSetAddress] = useState(tenant.address);
  const [setHours, setSetHours] = useState(tenant.openingHours);
  const [setInstagram, setSetInstagram] = useState(tenant.instagram ?? '');
  const [setDeliveryInfo, setSetDeliveryInfo] = useState(tenant.deliveryInfo ?? '');
  const [setAboutTitle, setSetAboutTitle] = useState(tenant.aboutTitle ?? '');
  const [setAboutText, setSetAboutText] = useState(tenant.aboutText ?? '');

  // QR Code state
  const [qrTargetUrl, setQrTargetUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [qrDataUrl, setQrDataUrl] = useState('');
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    setSetName(tenant.name);
    setSetLogoUrl(tenant.logoUrl ?? '');
    setSetWhatsapp(tenant.whatsapp);
    setSetAddress(tenant.address);
    setSetHours(tenant.openingHours);
    setSetInstagram(tenant.instagram ?? '');
    setSetDeliveryInfo(tenant.deliveryInfo ?? '');
    setSetAboutTitle(tenant.aboutTitle ?? '');
    setSetAboutText(tenant.aboutText ?? '');
  }, [tenant]);

  const isAuthorizedAdmin = Boolean(
    user && tenantExistsInDb && tenant.adminUid && user.uid === tenant.adminUid
  );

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
    if (!isUsingDemoCatalog) {
      products.forEach((p) => {
        counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
      });
    }
    return counts;
  }, [products, isUsingDemoCatalog]);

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

  const [bootstrapping, setBootstrapping] = useState(false);
  const autoBootstrappedRef = useRef(false);

  const canAutoBootstrap = Boolean(
    user &&
      !tenantExistsInDb &&
      user.emailVerified &&
      user.email === BOOTSTRAP_OWNER_EMAIL
  );

  const handleBootstrapTenant = async (uid: string) => {
    setBootstrapping(true);
    setLoginError('');
    try {
      await bootstrapTenantForOwner(TENANT_ID, uid);
      notify('ok', `Estabelecimento "${TENANT_ID}" inicializado com o cardápio FORNO 27.`);
    } catch (err) {
      notify(
        'err',
        err instanceof Error
          ? err.message
          : 'Não foi possível inicializar o estabelecimento no Firestore.'
      );
    } finally {
      setBootstrapping(false);
    }
  };

  useEffect(() => {
    if (canAutoBootstrap && user && !autoBootstrappedRef.current) {
      autoBootstrappedRef.current = true;
      void handleBootstrapTenant(user.uid);
    }
  }, [canAutoBootstrap, user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setLoginError('E-mail ou senha incorretos.');
      } else if (code === 'auth/operation-not-allowed') {
        setLoginError(
          'O login por E-mail e Senha ainda não está ativado no Firebase Authentication deste projeto. Use "Entrar com Google" abaixo ou ative no Console.'
        );
      } else if (code === 'auth/too-many-requests') {
        setLoginError('Muitas tentativas seguidas. Aguarde alguns instantes.');
      } else {
        setLoginError('Não foi possível entrar. Verifique suas credenciais.');
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoginError('');
    setLoggingIn(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        setLoginError('Janela de login fechada antes da conclusão.');
      } else if (code === 'auth/popup-blocked') {
        setLoginError('O navegador bloqueou o popup de login. Permita popups e tente novamente.');
      } else {
        setLoginError('Não foi possível entrar com o Google.');
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const openNewProductForm = () => {
    setEditingProductId(null);
    setProdName('');
    setProdDesc('');
    setProdPrice('');
    setProdCategory(sortedCategories[0]?.id ?? '');
    setProdImageUrl('');
    setProdAvailable(true);
    setProdFeatured(false);
    setProdOrder(String((isUsingDemoCatalog ? 0 : products.length) + 1));
    setShowProductForm(true);
  };

  const openEditProductForm = (product: Product) => {
    setEditingProductId(product.id);
    setProdName(product.name);
    setProdDesc(product.description);
    setProdPrice(String(product.price));
    setProdCategory(product.categoryId);
    setProdImageUrl(product.imageUrl ?? '');
    setProdAvailable(product.available);
    setProdFeatured(product.featured);
    setProdOrder(String(product.order));
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const parsedPrice = Number(prodPrice.replace(',', '.'));
      await saveProduct(TENANT_ID, {
        id: editingProductId ?? undefined,
        name: prodName,
        description: prodDesc,
        price: parsedPrice,
        categoryId: prodCategory,
        imageUrl: prodImageUrl,
        available: prodAvailable,
        featured: prodFeatured,
        order: Number(prodOrder) || 0,
      });
      setShowProductForm(false);
      notify('ok', editingProductId ? 'Produto atualizado com sucesso.' : 'Produto adicionado ao cardápio.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao salvar produto.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAvailability = async (product: Product) => {
    if (isUsingDemoCatalog) {
      notify('err', 'Importe ou crie produtos reais no banco antes de alterar a disponibilidade.');
      return;
    }
    setBusy(true);
    try {
      await toggleProductAvailability(TENANT_ID, product.id, !product.available);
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
    setBusy(true);
    try {
      await deleteProduct(TENANT_ID, productId);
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
    setCatOrder(String((isUsingDemoCatalog ? 0 : categories.length) + 1));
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
    setBusy(true);
    try {
      await saveCategory(TENANT_ID, {
        id: editingCatId ?? undefined,
        name: catName,
        slug: catSlug || slugify(catName),
        order: Number(catOrder) || 0,
        active: catActive,
      });
      setShowCatForm(false);
      notify('ok', editingCatId ? 'Categoria atualizada.' : 'Categoria criada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao salvar categoria.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    const linked = productCountByCategory.get(catId) ?? 0;
    if (linked > 0) {
      notify('err', `Não é possível excluir: há ${linked} produto(s) vinculado(s) a esta categoria.`);
      return;
    }
    setBusy(true);
    try {
      await deleteCategory(TENANT_ID, catId);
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
    setBusy(true);
    try {
      await updateTenantSettings(TENANT_ID, {
        name: setName,
        logoUrl: setLogoUrl,
        whatsapp: setWhatsapp,
        address: setAddress,
        openingHours: setHours,
        instagram: setInstagram,
        deliveryInfo: setDeliveryInfo,
        aboutTitle: setAboutTitle,
        aboutText: setAboutText,
      });
      notify('ok', 'Configurações do estabelecimento atualizadas.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    setBusy(true);
    try {
      await seedDemoCatalogForTenant(TENANT_ID);
      notify('ok', 'Cardápio demonstrativo importado para o Firestore com sucesso.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao importar cardápio.');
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

      // Clean warm background
      ctx.fillStyle = '#FAF6F0';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle frame
      ctx.strokeStyle = '#E5DDD0';
      ctx.lineWidth = 6;
      ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      // Brand header
      ctx.fillStyle = '#C83228';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CARDÁPIO DIGITAL', canvas.width / 2, 100);

      ctx.fillStyle = '#1A1614';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(tenant.name.toUpperCase(), canvas.width / 2, 165);

      // QR image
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

      // Footer instruction
      ctx.fillStyle = '#524942';
      ctx.font = '600 28px sans-serif';
      ctx.fillText('Aponte a câmera do celular para fazer seu pedido', canvas.width / 2, 975);

      ctx.fillStyle = '#8B8077';
      ctx.font = '22px sans-serif';
      ctx.fillText(qrTargetUrl.trim().slice(0, 58), canvas.width / 2, 1025);

      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `qrcode-${tenant.slug || TENANT_ID}.png`;
      link.click();
    } catch {
      notify('err', 'Não foi possível gerar o arquivo PNG do QR Code.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <p className="text-sm text-[#655B54]">Verificando sessão administrativa...</p>
      </div>
    );
  }

  // LOGIN SCREEN (NO PUBLIC SIGNUP)
  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#1A1614] flex flex-col justify-center items-center px-4 py-12">
        <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E5DDD0] rounded-2xl p-8">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#655B54] hover:text-[#1A1614] mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Voltar para {tenant.name}</span>
          </button>

          <p className="text-xs font-semibold text-[#C83228] mb-1">
            Painel do estabelecimento · {TENANT_ID}
          </p>
          <h1 className="font-display text-2xl font-extrabold text-[#1A1614]">
            Acesso administrativo
          </h1>
          <p className="mt-2 text-sm text-[#655B54] leading-relaxed">
            Entre com o e-mail e a senha cadastrados pelo administrador do sistema. Não há cadastro público nesta página.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold text-[#1A1614] mb-1.5">
                E-mail
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@suapizzaria.com.br"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="block text-xs font-semibold text-[#1A1614] mb-1.5">
                Senha
              </label>
              <input
                id="admin-pass"
                type="password"
                required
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
              disabled={loggingIn}
              className="w-full py-3 px-4 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {loggingIn ? 'Entrando...' : 'Entrar com e-mail e senha'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E5DDD0]" />
            <span className="text-xs text-[#655B54]">ou</span>
            <div className="h-px flex-1 bg-[#E5DDD0]" />
          </div>

          <button
            type="button"
            disabled={loggingIn}
            onClick={() => void handleGoogleLogin()}
            className="w-full py-3 px-4 min-h-[44px] bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#D9CEBE] text-[#1A1614] text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Entrar com Google</span>
          </button>
        </div>
      </div>
    );
  }

  // AUTHORIZATION GUARD (UID MUST MATCH tenant.adminUid)
  if (!isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#1A1614] flex flex-col justify-center items-center px-4 py-12">
        <div className="w-full max-w-lg bg-[#FFFDF9] border border-[#E5DDD0] rounded-2xl p-8 space-y-5">
          <div className="w-11 h-11 rounded-full bg-[#C83228]/10 text-[#C83228] flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold text-[#1A1614]">
              {!tenantExistsInDb
                ? `Estabelecimento "${TENANT_ID}" ainda não vinculado`
                : 'Acesso não autorizado para este estabelecimento'}
            </h1>
            <p className="mt-2 text-sm text-[#524942] leading-relaxed">
              {!tenantExistsInDb
                ? canAutoBootstrap
                  ? `Inicializando o documento tenants/${TENANT_ID} e o cardápio demonstrativo no Firestore para a sua conta...`
                  : `Sua conta (${user.email ?? 'autenticada'}) está conectada, mas o documento tenants/${TENANT_ID} ainda não foi criado no Firestore com o seu UID de administrador.`
                : `O usuário autenticado (${user.email ?? user.uid}) não corresponde ao adminUid configurado para o estabelecimento "${TENANT_ID}".`}
            </p>
          </div>

          {canAutoBootstrap && (
            <button
              type="button"
              disabled={bootstrapping}
              onClick={() => void handleBootstrapTenant(user.uid)}
              className="w-full py-3 px-4 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {bootstrapping
                ? 'Inicializando FORNO 27 no Firestore...'
                : `Inicializar "${TENANT_ID}" no Firestore agora`}
            </button>
          )}

          <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E5DDD0] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#655B54]">Seu UID no Firebase Auth</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(user.uid);
                  setCopiedUid(true);
                  setTimeout(() => setCopiedUid(false), 2000);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#C83228] hover:underline cursor-pointer"
              >
                {copiedUid ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copiar UID</span>
                  </>
                )}
              </button>
            </div>
            <code className="block text-xs font-mono break-all text-[#1A1614]">
              {user.uid}
            </code>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onNavigateHome}
              className="px-4 py-2.5 text-sm font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] cursor-pointer"
            >
              Ver site público
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#C83228] hover:bg-[#C83228]/10 rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sair da conta</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1A1614] flex flex-col">
      {/* Top Admin Bar */}
      <header className="bg-[#FFFDF9] border-b border-[#E5DDD0] sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#524942] hover:text-[#1A1614] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Site público</span>
            </button>
            <span className="text-[#D9CEBE]" aria-hidden="true">/</span>
            <h1 className="font-display text-lg font-bold text-[#1A1614] truncate">
              {tenant.name} · Painel
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-[#655B54]">{user.email}</span>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 flex-1 space-y-6">
        {/* Feedback Banner */}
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

        {/* Demo Seeder Banner when tenant catalog in Firestore is still empty */}
        {isUsingDemoCatalog && (
          <div className="bg-[#FFFDF9] border border-[#D9CEBE] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#1A1614] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C83228]" aria-hidden="true" />
                <span>Seu cardápio no Firestore ainda está vazio</span>
              </h2>
              <p className="mt-1 text-xs text-[#655B54]">
                O site público está exibindo os itens demonstrativos da FORNO 27. Você pode importá-los para o Firestore com 1 clique e editá-los livremente.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSeedDemo()}
              className="px-4 py-2.5 bg-[#C83228] hover:bg-[#A8251C] disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busy ? 'Importando...' : 'Importar cardápio FORNO 27'}
            </button>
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
                  Adicione sabores, ajuste preços, altere URLs de imagem ou pause itens esgotados.
                </p>
              </div>
              <button
                type="button"
                disabled={isUsingDemoCatalog || sortedCategories.length === 0}
                onClick={openNewProductForm}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] disabled:bg-[#D9CEBE] disabled:text-[#655B54] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Novo produto</span>
              </button>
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
                        Preço (R$) *
                      </label>
                      <input
                        id="p-price"
                        type="text"
                        required
                        value={prodPrice}
                        onChange={(e) => setProdPrice(e.target.value)}
                        placeholder="58.00"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg tabular-nums focus:outline-none focus:border-[#C83228]"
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
                  <label htmlFor="p-img" className="block text-xs font-semibold mb-1">
                    URL da imagem externa (opcional)
                  </label>
                  <input
                    id="p-img"
                    type="text"
                    maxLength={500}
                    value={prodImageUrl}
                    onChange={(e) => setProdImageUrl(e.target.value)}
                    placeholder="https://exemplo.com/minha-pizza.jpg"
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                  />
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    <span className="text-[#655B54]">Atalhos de foto modelo:</span>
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
                    <span>Disponível para pedidos</span>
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
                    disabled={busy}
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
                          {formatCurrencyBRL(product.price)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy || isUsingDemoCatalog}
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
                        disabled={isUsingDemoCatalog}
                        onClick={() => openEditProductForm(product)}
                        aria-label={`Editar ${product.name}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] disabled:opacity-50 cursor-pointer"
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
                          disabled={isUsingDemoCatalog}
                          onClick={() => setConfirmDeleteProdId(product.id)}
                          aria-label={`Excluir ${product.name}`}
                          className="p-2 min-h-[36px] text-[#655B54] hover:text-[#C83228] border border-transparent hover:border-[#E5DDD0] rounded-lg disabled:opacity-40 cursor-pointer"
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
                disabled={isUsingDemoCatalog}
                onClick={openNewCatForm}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#C83228] hover:bg-[#A8251C] disabled:bg-[#D9CEBE] disabled:text-[#655B54] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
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
                        disabled={isUsingDemoCatalog}
                        onClick={() => openEditCatForm(cat)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold border border-[#D9CEBE] rounded-lg hover:bg-[#F3ECE1] disabled:opacity-50 cursor-pointer"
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
                          disabled={isUsingDemoCatalog}
                          onClick={() => setConfirmDeleteCatId(cat.id)}
                          aria-label={`Excluir categoria ${cat.name}`}
                          className="p-2 min-h-[36px] text-[#655B54] hover:text-[#C83228] rounded-lg disabled:opacity-40 cursor-pointer"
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
          <section className="max-w-3xl space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold">Configurações do estabelecimento</h2>
              <p className="text-xs text-[#655B54]">
                Atualize os dados exibidos no site público e o número de WhatsApp que recebe os pedidos.
              </p>
            </div>

            <form
              onSubmit={handleSaveSettings}
              className="bg-[#FFFDF9] border border-[#E5DDD0] rounded-xl p-6 space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-[#EFE7DA] text-xs text-[#655B54]">
                <div>
                  <span className="font-semibold text-[#1A1614] block">Identificador (Tenant ID)</span>
                  <span className="font-mono">{tenant.id}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#1A1614] block">UID do Administrador (somente leitura)</span>
                  <span className="font-mono break-all">{tenant.adminUid}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  <label htmlFor="s-whatsapp" className="block text-xs font-semibold mb-1">
                    WhatsApp (com DDI e DDD) *
                  </label>
                  <input
                    id="s-whatsapp"
                    type="text"
                    required
                    maxLength={25}
                    value={setWhatsapp}
                    onChange={(e) => setSetWhatsapp(e.target.value)}
                    placeholder="5511999990027"
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg tabular-nums focus:outline-none focus:border-[#C83228]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="s-logo" className="block text-xs font-semibold mb-1">
                    URL do logotipo (opcional)
                  </label>
                  <input
                    id="s-logo"
                    type="text"
                    maxLength={500}
                    value={setLogoUrl}
                    onChange={(e) => setSetLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                  />
                </div>

                <div>
                  <label htmlFor="s-insta" className="block text-xs font-semibold mb-1">
                    Instagram
                  </label>
                  <input
                    id="s-insta"
                    type="text"
                    maxLength={100}
                    value={setInstagram}
                    onChange={(e) => setSetInstagram(e.target.value)}
                    placeholder="@forno27pizza"
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="s-address" className="block text-xs font-semibold mb-1">
                  Endereço completo *
                </label>
                <input
                  id="s-address"
                  type="text"
                  required
                  maxLength={220}
                  value={setAddress}
                  onChange={(e) => setSetAddress(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div>
                <label htmlFor="s-hours" className="block text-xs font-semibold mb-1">
                  Horários de funcionamento *
                </label>
                <input
                  id="s-hours"
                  type="text"
                  required
                  maxLength={220}
                  value={setHours}
                  onChange={(e) => setSetHours(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div>
                <label htmlFor="s-delivery" className="block text-xs font-semibold mb-1">
                  Informações de entrega
                </label>
                <textarea
                  id="s-delivery"
                  rows={2}
                  maxLength={320}
                  value={setDeliveryInfo}
                  onChange={(e) => setSetDeliveryInfo(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div>
                <label htmlFor="s-about-title" className="block text-xs font-semibold mb-1">
                  Título da seção Sobre
                </label>
                <input
                  id="s-about-title"
                  type="text"
                  maxLength={140}
                  value={setAboutTitle}
                  onChange={(e) => setSetAboutTitle(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div>
                <label htmlFor="s-about-text" className="block text-xs font-semibold mb-1">
                  História da pizzaria
                </label>
                <textarea
                  id="s-about-text"
                  rows={4}
                  maxLength={1500}
                  value={setAboutText}
                  onChange={(e) => setSetAboutText(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#D9CEBE] rounded-lg focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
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
                Gere e baixe em PNG para imprimir em mesas, caixas de pizza, balcão ou cartões.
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
