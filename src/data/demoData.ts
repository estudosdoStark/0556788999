import type { Category, Product, TenantConfig } from '../types/menu';

/**
 * Dados demonstrativos da pizzaria fictícia FORNO 27.
 * Utilizados quando o tenant ainda não foi populado no Firestore
 * e também disponíveis para importação com 1 clique no painel /admin.
 */
export const DEMO_IMAGES = {
  margherita: '/src/assets/images/hero_forno27_pizza_1795902543773.jpg',
  pepperoni: '/src/assets/images/pizza_pepperoni_artesanal_1795902543135.jpg',
  burrata: '/src/assets/images/pizza_burrata_parma_1795902543884.jpg',
  quatroQueijos: '/src/assets/images/pizza_quatro_queijos_1795902544135.jpg',
  docePistache: '/src/assets/images/pizza_doce_pistache_1795902544292.jpg',
  fornoHistoria: '/src/assets/images/forno_artesanal_historia_1795902545422.jpg',
} as const;

export const DEMO_TENANT_SETTINGS: Omit<TenantConfig, 'id' | 'adminUid' | 'updatedAt'> = {
  name: 'FORNO 27',
  slug: 'forno-27',
  logoUrl: '',
  whatsapp: '5511999990027',
  address: 'Rua dos Pinheiros, 427 — Pinheiros, São Paulo - SP',
  openingHours: 'Terça a Domingo · 18h às 23h30',
  instagram: '@forno27pizza',
  deliveryInfo:
    'Entregamos em até 40 min na região (taxa fixa R$ 9,00) ou retirada sem taxa no balcão.',
  aboutTitle: 'Massa viva, fogo alto e respeito ao tempo de cada fermentação.',
  aboutText:
    'A FORNO 27 nasceu da vontade de fazer pizza artesanal sem formalidade: massa de fermentação natural maturada por 48 horas, molho de tomate italiano triturado na casa e forno a lenha a 450 °C. Cada borda tostada sai leve, aerada e feita para dividir na mesa da sala ou direto na caixa.',
};

export const DEMO_CATEGORIES: Omit<Category, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'pizzas-tradicionais',
    name: 'Pizzas tradicionais',
    slug: 'pizzas-tradicionais',
    order: 1,
    active: true,
  },
  {
    id: 'pizzas-especiais',
    name: 'Pizzas especiais',
    slug: 'pizzas-especiais',
    order: 2,
    active: true,
  },
  {
    id: 'pizzas-doces',
    name: 'Pizzas doces',
    slug: 'pizzas-doces',
    order: 3,
    active: true,
  },
  {
    id: 'bebidas',
    name: 'Bebidas',
    slug: 'bebidas',
    order: 4,
    active: true,
  },
  {
    id: 'combos',
    name: 'Combos',
    slug: 'combos',
    order: 5,
    active: true,
  },
];

export const DEMO_PRODUCTS: Omit<Product, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'margherita-classica',
    name: 'Margherita da Casa',
    description:
      'Molho de tomate pelado, mozzarella fior di latte fresca, folhas de manjericão e azeite extravirgem.',
    price: 44,
    variants: [
      { label: 'Broto (25 cm)', price: 44 },
      { label: 'Grande (35 cm)', price: 58 },
    ],
    imageUrl: DEMO_IMAGES.margherita,
    categoryId: 'pizzas-tradicionais',
    featured: true,
    available: true,
    order: 1,
  },
  {
    id: 'pepperoni-mel-picante',
    name: 'Pepperoni & Hot Honey',
    description:
      'Pepperoni artesanal curado e levemente crocante, mozzarella fresca e fio de mel picante da casa.',
    price: 52,
    variants: [
      { label: 'Broto (25 cm)', price: 52 },
      { label: 'Grande (35 cm)', price: 68 },
    ],
    imageUrl: DEMO_IMAGES.pepperoni,
    categoryId: 'pizzas-especiais',
    featured: true,
    available: true,
    order: 2,
  },
  {
    id: 'burrata-parma',
    name: 'Burrata & Parma',
    description:
      'Burrata cremosa inteira, fatias de presunto de Parma, rúcula selvagem, tomatinhos assados e azeite.',
    price: 62,
    variants: [
      { label: 'Broto (25 cm)', price: 62 },
      { label: 'Grande (35 cm)', price: 79 },
    ],
    imageUrl: DEMO_IMAGES.burrata,
    categoryId: 'pizzas-especiais',
    featured: true,
    available: true,
    order: 3,
  },
  {
    id: 'quatro-queijos-forno',
    name: 'Quatro Queijos & Pimenta',
    description:
      'Gorgonzola cremoso, mozzarella fior di latte, provolone defumado, parmesão maturado e pimenta-do-reino.',
    price: 66,
    imageUrl: DEMO_IMAGES.quatroQueijos,
    categoryId: 'pizzas-tradicionais',
    featured: false,
    available: true,
    order: 4,
  },
  {
    id: 'calabresa-artesanal',
    name: 'Calabresa na Lenha',
    description:
      'Linguiça calabresa artesanal fatiada fina, cebola roxa caramelizada no forno, azeitonas pretas e orégano.',
    price: 60,
    imageUrl: DEMO_IMAGES.pepperoni,
    categoryId: 'pizzas-tradicionais',
    featured: false,
    available: true,
    order: 5,
  },
  {
    id: 'marinara-alho-assado',
    name: 'Marinara Rústica',
    description:
      'Tomate pelado temperado, lâminas de alho confitado, orégano fresco e azeite de ervas (sem queijo).',
    price: 49,
    imageUrl: DEMO_IMAGES.margherita,
    categoryId: 'pizzas-tradicionais',
    featured: false,
    available: true,
    order: 6,
  },
  {
    id: 'pistache-ganache-morango',
    name: 'Ganache, Morango & Pistache',
    description:
      'Ganache de chocolate meio amargo 54%, morangos frescos fatiados e pistache torrado crocante.',
    price: 64,
    imageUrl: DEMO_IMAGES.docePistache,
    categoryId: 'pizzas-doces',
    featured: false,
    available: true,
    order: 7,
  },
  {
    id: 'doce-leite-flor-sal',
    name: 'Doce de Leite & Flor de Sal',
    description:
      'Massa fininha assada com doce de leite cremoso mineiro, lâminas de amêndoas tostadas e flor de sal.',
    price: 56,
    imageUrl: DEMO_IMAGES.docePistache,
    categoryId: 'pizzas-doces',
    featured: false,
    available: false,
    order: 8,
  },
  {
    id: 'soda-italiana-limao',
    name: 'Soda Italiana de Limão Siciliano',
    description: 'Preparada na hora com xarope artesanal de limão siciliano, água com gás e alecrim (350 ml).',
    price: 16,
    imageUrl: '',
    categoryId: 'bebidas',
    featured: false,
    available: true,
    order: 9,
  },
  {
    id: 'refrigerante-lata',
    name: 'Refrigerante Lata 350 ml',
    description: 'Coca-Cola Original, Coca-Cola Sem Açúcar ou Guaraná Antarctica bem gelado.',
    price: 9,
    imageUrl: '',
    categoryId: 'bebidas',
    featured: false,
    available: true,
    order: 10,
  },
  {
    id: 'cerveja-ipa-artesanal',
    name: 'Cerveja IPA Artesanal Long Neck',
    description: 'Cerveja artesanal de perfil cítrico e amargor equilibrado, ideal para pizzas intensas (355 ml).',
    price: 22,
    imageUrl: '',
    categoryId: 'bebidas',
    featured: false,
    available: true,
    order: 11,
  },
  {
    id: 'combo-noite-forno27',
    name: 'Combo Noite FORNO 27',
    description:
      '1 Pizza Tradicional + 1 Pizza Especial + 2 Refrigerantes Lata. Perfeito para compartilhar em até 4 pessoas.',
    price: 132,
    imageUrl: DEMO_IMAGES.margherita,
    categoryId: 'combos',
    featured: false,
    available: true,
    order: 12,
  },
];
