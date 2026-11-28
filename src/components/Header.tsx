import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { TenantConfig } from '../types/menu';

interface HeaderProps {
  tenant: TenantConfig;
  onNavigateAdmin: () => void;
}

export function Header({ tenant, onNavigateAdmin }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { label: 'Destaques', href: '#destaques' },
    { label: 'Cardápio', href: '#cardapio' },
  ];

  const handleNavClick = () => {
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF6F0]/95 backdrop-blur-sm border-b border-[#E5DDD0]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand wordmark */}
        <a
          href="#topo"
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#C83228] focus-visible:outline-offset-4 rounded"
        >
          {tenant.logoUrl ? (
            <img
              src={tenant.logoUrl}
              alt={tenant.name}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-md object-cover border border-[#E5DDD0]"
            />
          ) : null}
          <span className="font-display text-xl font-extrabold tracking-tight text-[#1A1614]">
            {tenant.name}
          </span>
        </a>

        {/* Zone 2: Navigation */}
        <nav
          aria-label="Navegação principal"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#524942]"
        >
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="whitespace-nowrap shrink-0 py-1 hover:text-[#1A1614] hover:underline underline-offset-4 decoration-[#C83228] decoration-2 transition-colors"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: Admin shortcut + Mobile menu */}
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="#cardapio"
            className="hidden md:inline-flex items-center justify-center px-4 py-2 min-h-[40px] bg-[#C83228] hover:bg-[#A8251C] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Ver cardápio
          </a>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#E5DDD0] bg-[#FFFDF9] text-[#1A1614] hover:bg-[#F3ECE1] transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#E5DDD0] bg-[#FAF6F0] px-4 py-3">
          <nav aria-label="Menu móvel" className="flex flex-col gap-1">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={handleNavClick}
                className="px-3 py-2.5 min-h-[44px] flex items-center text-sm font-medium text-[#1A1614] rounded-lg hover:bg-[#F3ECE1] transition-colors"
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigateAdmin();
              }}
              className="px-3 py-2.5 min-h-[44px] text-left text-sm font-medium text-[#655B54] hover:text-[#1A1614] rounded-lg hover:bg-[#F3ECE1]"
            >
              Painel administrativo
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
