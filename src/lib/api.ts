export function getApiBaseUrl(): string {
  let apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
  const isBrowser = typeof window !== 'undefined';
  const isLocalhost = isBrowser
    ? window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    : process.env.NODE_ENV !== 'production';

  if (!apiUrl || (!isLocalhost && (apiUrl.includes('127.0.0.1') || apiUrl.includes('localhost')))) {
    apiUrl = 'https://miampos-dashboard.vercel.app';
  }

  return apiUrl.replace(/\/api\/?$/, '').replace(/\/$/, '');
}

export function getSalonBasePath(slug: string): string {
  if (typeof window !== 'undefined' && slug) {
    const host = window.location.hostname.toLowerCase();
    if (
      host.startsWith(`${slug.toLowerCase()}.`) &&
      !host.endsWith('.vercel.app') &&
      !host.includes('localhost')
    ) {
      return '';
    }
  }
  return slug ? `/${slug}` : '';
}

export function isExplicitDemoSlug(slug: string): boolean {
  const s = (slug || '').trim().toLowerCase();
  return s === 'atelier-coiffure' || s === 'demo';
}

export const DEMO_BOOKING_PAYLOAD = {
  merchantId: 'demo-salon',
  slug: 'atelier-coiffure',
  isDemo: true,
  bookingEnabled: true,
  hasConfiguredStaff: true,
  settings: {
    name: 'L’Atelier Coiffure & Beauté (Démo)',
    storeDescription:
      'Salon de coiffure, soins experts et colorations dans un cadre chaleureux. Démonstration interactive MiamPOS.',
    logo: '',
    clickCollectBanner: '',
    themeColor: '#111827',
    storePhone: '01 42 68 34 50',
    storeAddress: '18 Rue de la Paix, 75002 Paris',
    ccShowImages: true,
    ccShowDescriptions: true,
    ccOrderNotesEnabled: true,
  },
  weeklySchedule: {
    mon: { isOpen: false, ranges: [] },
    tue: { isOpen: true, ranges: [{ start: '09:30', end: '19:00' }] },
    wed: { isOpen: true, ranges: [{ start: '09:30', end: '19:00' }] },
    thu: { isOpen: true, ranges: [{ start: '09:30', end: '19:30' }] },
    fri: { isOpen: true, ranges: [{ start: '09:30', end: '19:30' }] },
    sat: { isOpen: true, ranges: [{ start: '09:00', end: '18:30' }] },
    sun: { isOpen: false, ranges: [] },
  },
  staff: [
    {
      id: 'staff-1',
      name: 'Sarah',
      role: 'Maître Coiffeuse & Visagiste',
      initials: 'SC',
      color: '#EC4899',
      serviceCategoryIds: [],
      serviceProductIds: [],
    },
    {
      id: 'staff-2',
      name: 'Alexandre',
      role: 'Coloriste & Balayages',
      initials: 'AL',
      color: '#8B5CF6',
      serviceCategoryIds: [],
      serviceProductIds: [],
    },
    {
      id: 'staff-3',
      name: 'Inès',
      role: 'Styliste & Soins Profonds',
      initials: 'IB',
      color: '#0EA5E9',
      serviceCategoryIds: [],
      serviceProductIds: [],
    },
  ],
  categories: [
    { id: 'cat-femme', name: 'Coiffure & Coupe Femme' },
    { id: 'cat-couleur', name: 'Colorations & Balayages' },
    { id: 'cat-homme', name: 'Espace Homme & Barbe' },
  ],
  services: [
    {
      id: 'serv-1',
      categoryId: 'cat-femme',
      name: 'Forfait Shampoing, Coupe & Brushing',
      description: 'Diagnostic personnalisé, shampoing traitant, coupe sur-mesure et brushing.',
      price: 48,
      durationMinutes: 45,
      modifiers: [
        {
          id: 'grp-soin',
          name: 'Soin complémentaire au bac',
          isRequired: false,
          isMultiple: true,
          options: [
            { id: 'opt-1', name: 'Masque Réparateur Kératine', price: 12, durationMinutes: 10 },
            { id: 'opt-2', name: 'Massage Crânien Relaxant', price: 15, durationMinutes: 15 },
          ],
        },
      ],
    },
    {
      id: 'serv-2',
      categoryId: 'cat-femme',
      name: 'Brushing Souple ou Wavy',
      description: 'Shampoing adapté et mise en forme souple ou wavy longue tenue.',
      price: 32,
      durationMinutes: 30,
      modifiers: [],
    },
    {
      id: 'serv-3',
      categoryId: 'cat-couleur',
      name: 'Balayage Signature & Patine Gloss',
      description: 'Éclaircissement fondu naturel, patine neutralisante et coiffage.',
      price: 115,
      durationMinutes: 120,
      modifiers: [
        {
          id: 'grp-long',
          name: 'Longueur des cheveux',
          isRequired: true,
          isMultiple: false,
          options: [
            { id: 'opt-court', name: 'Cheveux courts à mi-longs', price: 0, durationMinutes: 0 },
            { id: 'opt-long', name: 'Cheveux longs (+15 min)', price: 20, durationMinutes: 15 },
          ],
        },
      ],
    },
    {
      id: 'serv-4',
      categoryId: 'cat-homme',
      name: 'Forfait Coupe Homme & Barbe',
      description: 'Coupe ciseaux/tondeuse, taille de barbe au rasoir et serviette chaude.',
      price: 38,
      durationMinutes: 45,
      modifiers: [],
    },
  ],
};

export async function fetchSalonBookingPayload(slug: string): Promise<any | null> {
  const base = getApiBaseUrl();
  try {
    const res = await fetch(
      `${base}/api/store/booking?slug=${encodeURIComponent(slug)}`,
      { cache: 'no-store' }
    );
    if (res.ok) {
      return await res.json();
    }
    if (res.status === 404 && isExplicitDemoSlug(slug)) {
      return DEMO_BOOKING_PAYLOAD;
    }
    return null;
  } catch {
    if (isExplicitDemoSlug(slug)) {
      return DEMO_BOOKING_PAYLOAD;
    }
    return null;
  }
}
