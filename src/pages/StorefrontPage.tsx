import { Clock, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Header } from '../components/Header';
import { ProductVisual } from '../components/ProductVisual';
import { DEMO_IMAGES } from '../data/demoData';
import { formatCurrencyBRL } from '../lib/whatsapp';
import type { Category, Product, TenantConfig } from '../types/menu';

interface StorefrontPageProps {
  tenant: TenantConfig;
  categories: Category[];
  products: Product[];
  loading: boolean;
  onNavigateAdmin: () => void;
}

function getDisplayPrice(product: Product): {
  hasVariants: boolean;
  minPrice: number;
  variants: Array<{ label: string; price: number }>;
} {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (variants.length === 0) {
    return { hasVariants: false, minPrice: product.price, variants: [] };
  }
  const minPrice = Math.min(...variants.map((v) => v.price));
  return { hasVariants: true, minPrice, variants };
}

export function StorefrontPage({
  tenant,
  categories,
  products,
  loading,
  onNavigateAdmin,
}: StorefrontPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);

  useEffect(() => {
    if (!previewProduct) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewProduct(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [previewProduct]);

  const activeCategories = useMemo(
    () =>
      [...categories]
        .filter((c) => c.active)
        .sort((a, b) => a.order - b.order),
    [categories]
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, Category>();
    categories.forEach((c) => map.set(c.id, c));
    return map;
  }, [categories]);

  const featuredProducts = useMemo(() => {
    const marked = products.filter((p) => p.featured && p.available);
    const list = marked.length > 0 ? marked : products.filter((p) => p.available);
    return list.slice(0, 3);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...products]
      .filter((p) => {
        const cat = categoryById.get(p.categoryId);
        if (cat && !cat.active) return false;
        if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) {
          return false;
        }
        if (q) {
          const hay = `${p.name} ${p.description} ${cat?.name ?? ''}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        if (a.available !== b.available) return a.available ? -1 : 1;
        return a.order - b.order;
      });
  }, [products, selectedCategory, searchQuery, categoryById]);

  const groupedCatalog = useMemo(() => {
    if (selectedCategory !== 'all' || searchQuery.trim()) {
      return null;
    }
    return activeCategories
      .map((cat) => ({
        category: cat,
        items: filteredProducts.filter((p) => p.categoryId === cat.id),
      }))
      .filter((group) => group.items.length > 0);
  }, [activeCategories, filteredProducts, selectedCategory, searchQuery]);

  const renderMenuRow = (product: Product) => {
    const cat = categoryById.get(product.categoryId);
    const unavailable = !product.available;
    const priceInfo = getDisplayPrice(product);

    return (
      <article
        key={product.id}
        onClick={() => setPreviewProduct(product)}
        className={`bg-[#FFFDF9] border border-[#E5DDD0] hover:border-[#C83228]/45 rounded-xl p-3.5 sm:p-4 flex items-stretch justify-between gap-4 cursor-pointer transition-colors ${
          unavailable ? 'opacity-65' : ''
        }`}
      >
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#655B54] mb-0.5">
              <span>{cat?.name ?? 'Cardápio'}</span>
              {unavailable && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#9E1F17] font-semibold">Indisponível</span>
                </>
              )}
            </div>

            <h3 className="font-display text-base sm:text-lg font-bold text-[#1A1614] leading-snug">
              {product.name}
            </h3>

            {product.description && (
              <p className="mt-1 text-xs sm:text-sm text-[#524942] leading-relaxed line-clamp-2">
                {product.description}
              </p>
            )}
          </div>

          <div className="pt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {priceInfo.hasVariants && (
              <span className="text-xs text-[#655B54]">A partir de</span>
            )}
            <span className="font-display text-base sm:text-lg font-bold text-[#1A1614] tabular-nums">
              {formatCurrencyBRL(priceInfo.minPrice)}
            </span>
            {priceInfo.hasVariants && (
              <span className="text-xs text-[#655B54] truncate">
                · {priceInfo.variants.map((v) => v.label).join(' · ')}
              </span>
            )}
          </div>
        </div>

        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-[#F3ECE1] border border-[#EFE7DA] shrink-0 self-center">
          <ProductVisual
            imageUrl={product.imageUrl}
            alt={product.name}
            categorySlug={cat?.slug}
            title={product.name}
            lazy={true}
          />
        </div>
      </article>
    );
  };

  return (
    <div id="topo" className="min-h-screen flex flex-col bg-[#FAF6F0] text-[#1A1614]">
      <Header tenant={tenant} onNavigateAdmin={onNavigateAdmin} />

      <main className="flex-1">
        {/* COMPACT MENU HEADER */}
        <section className="border-b border-[#E5DDD0] bg-[#FFFDF9]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-semibold text-[#C83228]">
                  Forno a lenha · Fermentação natural 48h
                </p>
                <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-[#1A1614] tracking-tight text-balance">
                  Pizza boa não precisa de ocasião.
                </h1>
                <p className="text-sm text-[#524942] leading-relaxed">
                  Explore os sabores assados na hora e escolha suas combinações favoritas.
                </p>
                {tenant.openingHours && (
                  <p className="pt-0.5 inline-flex items-center gap-1.5 text-xs text-[#655B54]">
                    <Clock className="w-3.5 h-3.5 text-[#C83228]" aria-hidden="true" />
                    <span>{tenant.openingHours}</span>
                  </p>
                )}
              </div>

              <div className="hidden sm:block w-56 lg:w-64 aspect-[16/10] rounded-xl overflow-hidden border border-[#E5DDD0] bg-[#EFE7DA] shrink-0">
                <img
                  src={DEMO_IMAGES.margherita}
                  alt={`Pizza artesanal da ${tenant.name}`}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* STICKY SEARCH & CATEGORY FILTER BAR */}
        <section
          id="cardapio"
          className="sticky top-16 z-20 bg-[#FAF6F0]/95 backdrop-blur-sm border-b border-[#E5DDD0]"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 text-[#655B54] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar pizza, ingrediente ou bebida..."
                  aria-label="Buscar no cardápio"
                  className="w-full pl-10 pr-4 py-2 min-h-[42px] bg-[#FFFDF9] border border-[#D9CEBE] rounded-lg text-sm text-[#1A1614] placeholder:text-[#8B8077] focus:outline-none focus:border-[#C83228]"
                />
              </div>

              <span className="hidden sm:inline text-xs text-[#655B54] tabular-nums">
                {filteredProducts.length}{' '}
                {filteredProducts.length === 1 ? 'item no cardápio' : 'itens no cardápio'}
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Categorias do cardápio"
              className="flex items-center gap-2 overflow-x-auto pb-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'all'}
                onClick={() => setSelectedCategory('all')}
                className={`px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-[#C83228] text-white'
                    : 'bg-[#F3ECE1] text-[#524942] hover:text-[#1A1614] hover:bg-[#EAE0D0]'
                }`}
              >
                Todas
              </button>
              {activeCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-[#C83228] text-white'
                      : 'bg-[#F3ECE1] text-[#524942] hover:text-[#1A1614] hover:bg-[#EAE0D0]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* MENU CONTENT */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
          {/* DESTAQUES */}
          {selectedCategory === 'all' && !searchQuery.trim() && featuredProducts.length > 0 && (
            <section id="destaques" aria-labelledby="destaques-title">
              <div className="flex items-baseline justify-between mb-4">
                <h2 id="destaques-title" className="font-display text-xl font-bold text-[#1A1614]">
                  Destaques da casa
                </h2>
                <span className="text-xs text-[#655B54]">Mais pedidos</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {featuredProducts.map((product) => {
                  const cat = categoryById.get(product.categoryId);
                  const priceInfo = getDisplayPrice(product);
                  return (
                    <article
                      key={`feat-${product.id}`}
                      onClick={() => setPreviewProduct(product)}
                      className="bg-[#FFFDF9] border border-[#E5DDD0] hover:border-[#C83228]/50 rounded-xl overflow-hidden flex md:flex-col cursor-pointer transition-colors"
                    >
                      <div className="w-28 sm:w-32 md:w-full aspect-square md:aspect-[16/10] bg-[#EFE7DA] shrink-0 overflow-hidden">
                        <ProductVisual
                          imageUrl={product.imageUrl}
                          alt={product.name}
                          categorySlug={cat?.slug}
                          title={product.name}
                          lazy={false}
                        />
                      </div>

                      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <h3 className="font-display text-base font-bold text-[#1A1614] leading-snug">
                            {product.name}
                          </h3>
                          <p className="mt-1 text-xs text-[#524942] line-clamp-2 leading-relaxed">
                            {product.description}
                          </p>
                        </div>

                        <div className="pt-1 flex flex-wrap items-baseline gap-1.5">
                          {priceInfo.hasVariants && (
                            <span className="text-xs text-[#655B54]">A partir de</span>
                          )}
                          <span className="font-display text-base font-bold text-[#1A1614] tabular-nums">
                            {formatCurrencyBRL(priceInfo.minPrice)}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* FULL MENU */}
          <section aria-label="Itens do cardápio">
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="h-32 rounded-xl bg-[#F3ECE1] border border-[#E5DDD0] animate-pulse"
                  />
                ))}
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="py-12 text-center bg-[#FFFDF9] border border-[#E5DDD0] rounded-xl px-6">
                <p className="font-display text-lg font-bold text-[#1A1614]">
                  Nenhum item encontrado
                </p>
                <p className="mt-1.5 text-sm text-[#655B54]">
                  Tente outro termo de busca ou visualize todas as categorias.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                  className="mt-4 px-4 py-2 bg-[#1A1614] text-white text-xs font-semibold rounded-lg hover:bg-[#C83228] transition-colors cursor-pointer"
                >
                  Limpar filtros
                </button>
              </div>
            ) : groupedCatalog ? (
              <div className="space-y-10">
                {groupedCatalog.map(({ category, items }) => (
                  <div key={category.id}>
                    <div className="flex items-baseline justify-between mb-4 pb-2 border-b border-[#E5DDD0]">
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1A1614]">
                        {category.name}
                      </h2>
                      <span className="text-xs text-[#655B54] tabular-nums">
                        {items.length} {items.length === 1 ? 'opção' : 'opções'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {items.map((item) => renderMenuRow(item))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredProducts.map((item) => renderMenuRow(item))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* MINIMAL FOOTER */}
      <footer className="border-t border-[#E5DDD0] bg-[#F3ECE1]/60 py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <span className="font-display text-sm font-extrabold text-[#1A1614]">
              {tenant.name}
            </span>
            {tenant.slug === 'forno-27' && (
              <span className="ml-2 text-xs text-[#655B54]">
                · Cardápio demonstrativo
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onNavigateAdmin}
            className="text-xs font-medium text-[#655B54] hover:text-[#1A1614] transition-colors cursor-pointer"
          >
            Painel administrativo
          </button>
        </div>
      </footer>

      {/* SIMPLE ITEM PREVIEW LIGHTBOX */}
      {previewProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1A1614]/60 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewProduct(null);
          }}
        >
          <div className="w-full sm:max-w-md bg-[#FFFDF9] border border-[#E5DDD0] rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-xl">
            <div className="relative aspect-[4/3] bg-[#F3ECE1]">
              <ProductVisual
                imageUrl={previewProduct.imageUrl}
                alt={previewProduct.name}
                categorySlug={categoryById.get(previewProduct.categoryId)?.slug}
                title={previewProduct.name}
                lazy={false}
              />
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                aria-label="Fechar detalhes"
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-[#FAF6F0] text-[#1A1614] border border-[#E5DDD0] flex items-center justify-center hover:bg-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-3">
              <p className="text-xs text-[#655B54]">
                {categoryById.get(previewProduct.categoryId)?.name ?? 'Cardápio'}
                {' · '}
                {previewProduct.available ? 'Disponível' : 'Indisponível no momento'}
              </p>
              <div className="flex items-start justify-between gap-4">
                <h2
                  id="preview-modal-title"
                  className="font-display text-2xl font-bold text-[#1A1614] leading-tight"
                >
                  {previewProduct.name}
                </h2>
                {(!previewProduct.variants || previewProduct.variants.length === 0) && (
                  <span className="font-display text-xl font-bold text-[#1A1614] tabular-nums shrink-0">
                    {formatCurrencyBRL(previewProduct.price)}
                  </span>
                )}
              </div>
              {previewProduct.description && (
                <p className="text-sm text-[#524942] leading-relaxed">
                  {previewProduct.description}
                </p>
              )}

              {previewProduct.variants && previewProduct.variants.length > 0 && (
                <div className="pt-2 border-t border-[#E5DDD0] space-y-2">
                  <p className="text-xs font-semibold text-[#655B54]">
                    Tamanhos disponíveis
                  </p>
                  <div className="divide-y divide-[#EFE7DA] bg-[#FAF6F0] border border-[#E5DDD0] rounded-xl">
                    {previewProduct.variants.map((variant, idx) => (
                      <div
                        key={idx}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="font-medium text-[#1A1614]">{variant.label}</span>
                        <span className="font-display font-bold text-[#C83228] tabular-nums">
                          {formatCurrencyBRL(variant.price)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
