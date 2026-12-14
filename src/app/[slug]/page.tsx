import type { Metadata } from 'next';
import { SalonBookingClient } from './SalonBookingClient';
import { fetchSalonBookingPayload } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const payload = await fetchSalonBookingPayload(slug);
  if (!payload || !payload.settings) {
    return {
      title: 'Salon introuvable | MiamPOS',
      robots: { index: false, follow: false },
    };
  }
  const s = payload.settings;
  const name = s.name || slug;
  const description =
    s.storeDescription ||
    s.clickCollectMessage ||
    `Prenez rendez-vous en ligne chez ${name}. Choisissez vos prestations, votre praticien et votre créneau en direct.`;

  return {
    title: `${name} | Prendre Rendez-vous en Ligne`,
    description,
    openGraph: {
      title: `${name} | Réservation en Ligne`,
      description,
      locale: 'fr_FR',
      type: 'website',
    },
  };
}

export default async function SalonBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialPayload = await fetchSalonBookingPayload(slug);

  return <SalonBookingClient slug={slug} initialPayload={initialPayload} />;
}
