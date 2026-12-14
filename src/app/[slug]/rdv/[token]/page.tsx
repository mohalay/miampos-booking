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
} from 'lucide-react';
import { getApiBaseUrl, getSalonBasePath } from '@/lib/api';
import { downloadBeautyAppointmentIcs } from '@/lib/beautyIcs';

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
        throw new Error(json?.error || 'Impossible d\'annuler ce rendez-vous.');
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
      setErrorMsg(err?.message || 'Erreur lors de l\'annulation.');
      setShowCancelConfirm(false);
    } finally {
      setIsCancelling(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAF9F8] flex items-center justify-center">
        <div className="w-7 h-7 border-2 border-gray-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#FAF9F8] flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center border border-gray-100">
          <AlertCircle size={24} className="text-red-500 mx-auto mb-3" />
          <h1 className="font-black text-lg">Rendez-vous introuvable</h1>
          <p className="text-xs text-gray-500 mt-1">{errorMsg}</p>
          <Link
            href={salonHomeHref}
            className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-full bg-gray-900 text-white text-xs font-bold"
          >
            <ArrowLeft size={14} />
            <span>Retour au salon</span>
          </Link>
        </div>
      </div>
    );
  }

  const { salon, appointment } = data;
  const themeColor = salon.themeColor || '#111827';
  const isCancelled = appointment.status === 'CANCELLED';

  return (
    <div className="min-h-screen bg-[#FAF9F8] py-8 px-4">
      <div className="max-w-lg mx-auto space-y-5">
        <Link
          href={salonHomeHref}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft size={14} />
          <span>Retour à {salon.name}</span>
        </Link>

        <div className="bg-white rounded-3xl border border-black/[0.07] overflow-hidden">
          <div
            className={`p-6 text-center border-b ${
              isCancelled
                ? 'bg-gray-100 border-gray-200 text-gray-700'
                : 'bg-emerald-50 border-emerald-100 text-emerald-900'
            }`}
          >
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center mx-auto mb-2.5 text-white ${
                isCancelled ? 'bg-gray-500' : 'bg-emerald-600'
              }`}
            >
              {isCancelled ? <X size={20} /> : <Check size={20} />}
            </div>
            <h1 className="font-black text-lg">
              {isCancelled ? 'Rendez-vous annulé' : 'Rendez-vous confirmé'}
            </h1>
            <p className="text-xs font-bold mt-1">
              Réf {appointment.bookingNumber} • {salon.name}
            </p>
          </div>

          <div className="p-6 space-y-5 text-xs">
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <CalendarIcon size={16} className="text-gray-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-sm text-gray-900 capitalize">
                    {formatFrenchDate(appointment.date)}
                  </div>
                  <div className="text-gray-500">
                    {appointment.startTime} – {appointment.endTime} (
                    {appointment.totalDurationMinutes} min)
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Scissors size={16} className="text-gray-400 shrink-0 mt-0.5" />
                <div className="font-bold text-gray-900">Praticien : {appointment.staffName}</div>
              </div>
              {salon.address && (
                <div className="flex items-start gap-3">
                  <MapPin size={16} className="text-gray-400 shrink-0 mt-0.5" />
                  <div className="text-gray-600">{salon.address}</div>
                </div>
              )}
              {salon.phone && (
                <div className="flex items-center gap-3">
                  <Phone size={16} className="text-gray-400 shrink-0" />
                  <a href={`tel:${salon.phone}`} className="font-bold underline">
                    {salon.phone}
                  </a>
                </div>
              )}
            </div>

            <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 space-y-2">
              {(appointment.items || []).map((it: any, idx: number) => (
                <div key={idx} className="flex justify-between font-bold">
                  <span>{it.name}</span>
                  <span>{Number(it.price || 0).toFixed(2)} €</span>
                </div>
              ))}
              <div className="pt-2 border-t border-gray-200 flex justify-between font-black text-sm">
                <span>Total sur place</span>
                <span>{Number(appointment.totalPrice || 0).toFixed(2)} €</span>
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
                      serviceNames: (appointment.items || []).map((i: any) => i.name),
                      totalPrice: appointment.totalPrice,
                    })
                  }
                  style={{ backgroundColor: themeColor }}
                  className="w-full py-3 rounded-xl text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Ajouter à mon calendrier (.ics)</span>
                </button>

                {appointment.canCancel &&
                  (showCancelConfirm ? (
                    <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-2.5">
                      <div className="font-bold text-red-900">
                        Confirmer l&apos;annulation de ce rendez-vous ?
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCancelConfirm(false)}
                          className="flex-1 py-2 rounded-xl bg-white border border-gray-200 font-bold cursor-pointer"
                        >
                          Conserver
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmCancel}
                          disabled={isCancelling}
                          className="flex-1 py-2 rounded-xl bg-red-600 text-white font-bold cursor-pointer"
                        >
                          {isCancelling ? 'Annulation...' : 'Oui, annuler'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(true)}
                      className="w-full py-2.5 rounded-xl border border-red-200 text-red-600 font-bold cursor-pointer"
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
