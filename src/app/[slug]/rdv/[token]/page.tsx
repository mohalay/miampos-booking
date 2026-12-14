'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Calendar as CalendarIcon,
  MapPin,
  Phone,
  Check,
  X,
  Download,
  ArrowLeft,
  AlertCircle,
  Scissors,
  Navigation,
} from 'lucide-react';
import { getApiBaseUrl, getSalonBasePath } from '@/lib/api';
import { downloadBeautyAppointmentIcs } from '@/lib/beautyIcs';

function formatSalonLabel(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const letters = trimmed.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase()) {
    const lower = trimmed.toLowerCase();
    return lower.replace(/(^|[+\-/•]\s*)([a-zà-ÿ])/g, (_, prefix: string, ch: string) => {
      return `${prefix}${ch.toUpperCase()}`;
    });
  }
  return trimmed;
}

function formatPrice(amount: number): string {
  const n = Math.round(Number(amount || 0) * 100) / 100;
  return Number.isInteger(n) ? `${n} €` : `${n.toFixed(2).replace('.', ',')} €`;
}

function formatFrenchDate(dateStr: string): string {
  const [y, m, d] = (dateStr || '').split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function BookingAppointmentTrackPage() {
  const params = useParams<{ slug: string; token: string }>();
  const slug = params?.slug || '';
  const token = params?.token || '';
  const salonHomeHref = getSalonBasePath(slug) || '/';

  const [data, setData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    async function load() {
      setIsLoading(true);
      try {
        const base = getApiBaseUrl();
        const res = await fetch(
          `${base}/api/store/booking/appointments/${encodeURIComponent(token)}`,
          { cache: 'no-store' }
        );
        const json = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok || !json?.appointment) {
          setErrorMsg(json?.error || 'Rendez-vous introuvable.');
        } else {
          setData(json);
        }
      } catch {
        if (active) setErrorMsg('Impossible de charger ce rendez-vous.');
      } finally {
        if (active) setIsLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleConfirmCancel = async () => {
    setIsCancelling(true);
    try {
      const base = getApiBaseUrl();
      const res = await fetch(
        `${base}/api/store/booking/appointments/${encodeURIComponent(token)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: 'Annulé par le client en ligne' }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Impossible d’annuler ce rendez-vous.');
      }
      setData((prev: any) =>
        prev
          ? {
              ...prev,
              appointment: { ...prev.appointment, status: 'CANCELLED', canCancel: false },
            }
          : prev
      );
      setShowCancelConfirm(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erreur lors de l’annulation.');
      setShowCancelConfirm(false);
    } finally {
      setIsCancelling(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#111827] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center border border-[#111827]/[0.08]">
          <AlertCircle size={22} className="text-red-600 mx-auto mb-3" />
          <h1 className="font-bold text-lg text-[#111827]">Rendez-vous introuvable</h1>
          <p className="text-xs text-[#6B7280] mt-1">{errorMsg}</p>
          <Link
            href={salonHomeHref}
            className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl bg-[#111827] text-white text-xs font-semibold"
          >
            <ArrowLeft size={14} />
            <span>Retour au salon</span>
          </Link>
        </div>
      </div>
    );
  }

  const { salon, appointment } = data;
  const isCancelled = appointment.status === 'CANCELLED';
  const mapsUrl = salon.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${salon.name} ${salon.address}`)}`
    : '';

  return (
    <div className="min-h-screen bg-[#F6F5F2] text-[#111827] py-8 px-4">
      <div className="max-w-lg mx-auto space-y-5">
        <Link
          href={salonHomeHref}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4B5563] hover:text-[#111827]"
        >
          <ArrowLeft size={14} />
          <span>Retour à {salon.name}</span>
        </Link>

        <div className="bg-white rounded-2xl border border-[#111827]/[0.08] overflow-hidden">
          <div className="p-6 sm:p-7 text-center border-b border-[#111827]/[0.08]">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center mx-auto mb-3 text-white ${
                isCancelled ? 'bg-stone-500' : 'bg-emerald-600'
              }`}
            >
              {isCancelled ? <X size={20} /> : <Check size={20} strokeWidth={2.25} />}
            </div>
            <p
              className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${
                isCancelled ? 'text-[#6B7280]' : 'text-emerald-700'
              }`}
            >
              {isCancelled ? 'Statut annulé' : 'Réservation active'}
            </p>
            <h1 className="font-bold text-xl text-[#111827] tracking-tight mt-1">
              {salon.name}
            </h1>
            <p className="text-xs text-[#6B7280] mt-1">
              Référence : <span className="font-semibold text-[#111827]">{appointment.bookingNumber}</span>
            </p>
          </div>

          <div className="p-6 sm:p-7 space-y-5 text-xs sm:text-[13px]">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium">
                {errorMsg}
              </div>
            )}

            <div className="space-y-3.5">
              <div className="flex items-start gap-3">
                <CalendarIcon size={16} strokeWidth={1.75} className="text-[#6B7280] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-sm text-[#111827] capitalize">
                    {formatFrenchDate(appointment.date)}
                  </div>
                  <div className="text-[#6B7280] tabular-nums mt-0.5">
                    {appointment.startTime} – {appointment.endTime} ({appointment.totalDurationMinutes}{' '}
                    min)
                  </div>
                </div>
              </div>

              {appointment.staffName && (
                <div className="flex items-center gap-3">
                  <Scissors size={16} strokeWidth={1.75} className="text-[#6B7280] shrink-0" />
                  <div className="text-[#111827]">
                    Praticien : <span className="font-semibold">{appointment.staffName}</span>
                  </div>
                </div>
              )}

              {salon.address && (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <MapPin size={16} strokeWidth={1.75} className="text-[#6B7280] shrink-0 mt-0.5" />
                    <div className="text-[#4B5563]">{formatSalonLabel(salon.address)}</div>
                  </div>
                  {mapsUrl && (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#111827] underline underline-offset-4 shrink-0"
                    >
                      <Navigation size={11} />
                      <span>Carte</span>
                    </a>
                  )}
                </div>
              )}

              {salon.phone && (
                <div className="flex items-center gap-3">
                  <Phone size={16} strokeWidth={1.75} className="text-[#6B7280] shrink-0" />
                  <a href={`tel:${salon.phone}`} className="font-semibold text-[#111827] underline underline-offset-4">
                    {salon.phone}
                  </a>
                </div>
              )}
            </div>

            <div className="bg-[#F6F5F2] rounded-xl p-4 space-y-2.5">
              {(appointment.items || []).map((it: any, idx: number) => (
                <div key={idx} className="flex justify-between gap-3 font-medium text-[#111827]">
                  <span>{formatSalonLabel(it.name)}</span>
                  <span className="tabular-nums shrink-0">{formatPrice(Number(it.price || 0))}</span>
                </div>
              ))}
              <div className="pt-2.5 border-t border-[#111827]/[0.08] flex justify-between items-baseline font-bold text-sm text-[#111827]">
                <span>À régler sur place</span>
                <span className="tabular-nums text-base">
                  {formatPrice(Number(appointment.totalPrice || 0))}
                </span>
              </div>
            </div>

            {!isCancelled && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadBeautyAppointmentIcs({
                      bookingNumber: appointment.bookingNumber,
                      salonName: salon.name,
                      salonAddress: salon.address,
                      salonPhone: salon.phone,
                      date: appointment.date,
                      startTime: appointment.startTime,
                      totalDurationMinutes: appointment.totalDurationMinutes,
                      staffName: appointment.staffName,
                      serviceNames: (appointment.items || []).map((i: any) => formatSalonLabel(i.name)),
                      totalPrice: appointment.totalPrice,
                    })
                  }
                  className="w-full h-11 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Download size={15} strokeWidth={1.75} />
                  <span>Ajouter à mon calendrier (.ics)</span>
                </button>

                {appointment.canCancel &&
                  (showCancelConfirm ? (
                    <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
                      <div className="font-semibold text-red-950">
                        Souhaitez-vous vraiment annuler ce rendez-vous ?
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCancelConfirm(false)}
                          className="flex-1 py-2.5 rounded-xl bg-white border border-[#111827]/[0.12] font-semibold text-[#111827] cursor-pointer"
                        >
                          Conserver
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmCancel}
                          disabled={isCancelling}
                          className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
                        >
                          {isCancelling ? 'Annulation...' : 'Confirmer l’annulation'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(true)}
                      className="w-full h-10 rounded-xl border border-red-200 hover:bg-red-50 text-red-600 font-semibold transition cursor-pointer"
                    >
                      Annuler mon rendez-vous
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
