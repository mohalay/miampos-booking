'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  MapPin,
  Phone,
  Clock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Check,
  Plus,
  X,
  ArrowRight,
  Download,
  Scissors,
  Users,
  Calendar as CalendarIcon,
  ExternalLink,
  Copy,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  fetchSalonBookingPayload,
  getApiBaseUrl,
  getSalonBasePath,
} from '@/lib/api';
import { downloadBeautyAppointmentIcs } from '@/lib/beautyIcs';

type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
const DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABELS: Record<DayKey, string> = {
  mon: 'Lundi',
  tue: 'Mardi',
  wed: 'Mercredi',
  thu: 'Jeudi',
  fri: 'Vendredi',
  sat: 'Samedi',
  sun: 'Dimanche',
};

interface TimeRange {
  start: string;
  end: string;
}
interface DaySchedule {
  isOpen: boolean;
  ranges: TimeRange[];
}
type WeeklySchedule = Record<DayKey, DaySchedule>;

interface ServiceModifierOption {
  id: string;
  name: string;
  price: number;
  durationMinutes?: number;
}
interface ServiceModifierGroup {
  id: string;
  name: string;
  isRequired: boolean;
  isMultiple: boolean;
  maxChoices?: number | null;
  freeChoicesCount?: number;
  options: ServiceModifierOption[];
}
interface BookingService {
  id: string;
  categoryId: string;
  subCategoryId?: string | null;
  additionalCategoryIds?: string[];
  name: string;
  description?: string;
  price: number;
  image?: string | null;
  badge?: string | null;
  badgeColor?: string | null;
  durationMinutes: number;
  modifiers?: ServiceModifierGroup[];
}
interface BookingStaff {
  id: string;
  name: string;
  role: string;
  initials: string;
  color: string;
  serviceCategoryIds?: string[];
  serviceProductIds?: string[];
}
interface SelectedBookedEntry {
  uid: string;
  service: BookingService;
  selectedOptions: Array<
    ServiceModifierOption & { groupId: string; groupName: string; effectivePrice: number }
  >;
  unitPrice: number;
  unitDurationMinutes: number;
}
interface SavedLocalAppointment {
  bookingNumber: string;
  cancelToken: string;
  date: string;
  startTime: string;
  endTime: string;
  totalDurationMinutes: number;
  totalPrice: number;
  staffName: string;
  serviceNames: string[];
}

function getParisNow(): { date: string; minutes: number; dayKey: DayKey } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const m: Record<string, string> = {};
  for (const p of parts) if (p.type !== 'literal') m[p.type] = p.value;
  const dateStr = `${m.year}-${m.month}-${m.day}`;
  const hh = parseInt(m.hour === '24' ? '0' : m.hour || '0', 10);
  const mm = parseInt(m.minute || '0', 10);
  return { date: dateStr, minutes: hh * 60 + mm, dayKey: getDayKeyForDate(dateStr) };
}

function getDayKeyForDate(dateStr: string): DayKey {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const keys: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return keys[dt.getUTCDay()];
}

function addDaysStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d + days, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function timeToMinutes(t: string): number {
  const [h, m] = (t || '00:00').split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatDurationLabel(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${h}h` : `${h}h${String(rem).padStart(2, '0')}`;
}

function formatDayPillParts(dateStr: string): { dow: string; dayNum: string; monthShort: string } {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return {
    dow: dt.toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }).replace('.', ''),
    dayNum: String(d),
    monthShort: dt.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' }).replace('.', ''),
  };
}

function formatFullFrenchDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function evaluateOpenStatus(schedule: WeeklySchedule | null) {
  if (!schedule) return { isOpen: false, label: 'Horaires' };
  const now = getParisNow();
  const day = schedule[now.dayKey];
  if (!day?.isOpen || !day.ranges?.length) return { isOpen: false, label: 'Fermé' };
  for (const r of day.ranges) {
    const s = timeToMinutes(r.start);
    const e = timeToMinutes(r.end);
    if (now.minutes >= s && now.minutes < e) return { isOpen: true, label: 'Ouvert' };
  }
  return { isOpen: false, label: 'Fermé' };
}

function generateDemoSlots(
  schedule: WeeklySchedule,
  dateStr: string,
  duration: number
): Array<{ time: string; endTime: string; availableCount: number }> {
  const day = schedule[getDayKeyForDate(dateStr)];
  if (!day?.isOpen) return [];
  const now = getParisNow();
  const minToday = dateStr === now.date ? now.minutes + 30 : 0;
  const out: Array<{ time: string; endTime: string; availableCount: number }> = [];
  for (const r of day.ranges) {
    const s = timeToMinutes(r.start);
    const e = timeToMinutes(r.end);
    for (let cur = s; cur + duration <= e; cur += 15) {
      if (cur >= minToday) {
        out.push({
          time: minutesToTime(cur),
          endTime: minutesToTime(cur + duration),
          availableCount: 2,
        });
      }
    }
  }
  return out;
}

function isStaffQualified(staff: BookingStaff, entries: SelectedBookedEntry[]): boolean {
  const pIds = staff.serviceProductIds || [];
  const cIds = staff.serviceCategoryIds || [];
  if (pIds.length === 0 && cIds.length === 0) return true;
  const pSet = new Set(pIds);
  const cSet = new Set(cIds);
  return entries.every(({ service }) => {
    if (pSet.size > 0 && pSet.has(service.id)) return true;
    if (cSet.size > 0) {
      if (cSet.has(service.categoryId)) return true;
      if (service.subCategoryId && cSet.has(service.subCategoryId)) return true;
      if ((service.additionalCategoryIds || []).some((cid) => cSet.has(cid))) return true;
    }
    return false;
  });
}

export function SalonBookingClient({
  slug,
  initialPayload,
}: {
  slug: string;
  initialPayload?: any | null;
}) {
  const [bookingData, setBookingData] = useState<any | null>(initialPayload || null);
  const [isLoading, setIsLoading] = useState<boolean>(!initialPayload);
  const [notFound, setNotFound] = useState<boolean>(false);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showHoursModal, setShowHoursModal] = useState<boolean>(false);

  const [selectedEntries, setSelectedEntries] = useState<SelectedBookedEntry[]>([]);
  const [optionModalService, setOptionModalService] = useState<BookingService | null>(null);
  const [draftOptionsByGroup, setDraftOptionsByGroup] = useState<Record<string, string[]>>({});
  const [optionModalError, setOptionModalError] = useState<string | null>(null);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [step, setStep] = useState<'staff' | 'datetime' | 'details' | 'confirmed'>('staff');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('any');
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState<string>(() => getParisNow().date);
  const [liveSlots, setLiveSlots] = useState<Array<{ time: string; endTime: string }>>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const [confirmedAppt, setConfirmedAppt] = useState<SavedLocalAppointment | null>(null);
  const [savedAppointments, setSavedAppointments] = useState<SavedLocalAppointment[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  const storageKey = `miampos_beauty_rdv_${slug}`;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const list: SavedLocalAppointment[] = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      const today = getParisNow().date;
      setSavedAppointments(list.filter((a) => a && a.cancelToken && a.date >= today));
    } catch {
      // ignore
    }
  }, [storageKey]);

  useEffect(() => {
    if (initialPayload) return;
    let active = true;
    async function load() {
      setIsLoading(true);
      const data = await fetchSalonBookingPayload(slug);
      if (!active) return;
      if (!data) {
        setNotFound(true);
      } else {
        setBookingData(data);
      }
      setIsLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [slug, initialPayload]);

  const totalDuration = useMemo(
    () => selectedEntries.reduce((acc, e) => acc + e.unitDurationMinutes, 0),
    [selectedEntries]
  );
  const totalPrice = useMemo(
    () => Math.round(selectedEntries.reduce((acc, e) => acc + e.unitPrice, 0) * 100) / 100,
    [selectedEntries]
  );

  const all60Days = useMemo(() => {
    const today = getParisNow().date;
    return Array.from({ length: 61 }, (_, i) => addDaysStr(today, i));
  }, []);

  const visible7Days = useMemo(() => {
    const startIdx = Math.min(Math.max(0, weekOffset * 7), Math.max(0, all60Days.length - 7));
    return all60Days.slice(startIdx, startIdx + 7);
  }, [all60Days, weekOffset]);

  useEffect(() => {
    if (!bookingData?.weeklySchedule) return;
    const sched: WeeklySchedule = bookingData.weeklySchedule;
    if (!sched[getDayKeyForDate(selectedDate)]?.isOpen) {
      const firstOpen = all60Days.find((d) => sched[getDayKeyForDate(d)]?.isOpen);
      if (firstOpen) setSelectedDate(firstOpen);
    }
  }, [bookingData?.weeklySchedule, all60Days, selectedDate]);

  const serviceIdsCsv = useMemo(
    () => selectedEntries.map((e) => e.service.id).join(','),
    [selectedEntries]
  );

  const fetchSlotsForDate = useCallback(
    async (targetDate: string) => {
      if (!bookingData || selectedEntries.length === 0) return;
      if (bookingData.isDemo) {
        const demoSlots = generateDemoSlots(
          bookingData.weeklySchedule,
          targetDate,
          Math.max(15, totalDuration)
        );
        setLiveSlots(demoSlots);
        setSelectedSlot((prev) =>
          prev && demoSlots.some((s) => s.time === prev) ? prev : ''
        );
        return;
      }

      setIsLoadingSlots(true);
      try {
        const base = getApiBaseUrl();
        const qs = new URLSearchParams({
          slug: bookingData.slug || slug,
          date: targetDate,
          duration: String(Math.max(5, totalDuration)),
          staffId: selectedStaffId || 'any',
          serviceIds: serviceIdsCsv,
        });
        const res = await fetch(`${base}/api/store/booking/slots?${qs.toString()}`, {
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        const nextSlots = Array.isArray(data?.slots) ? data.slots : [];
        setLiveSlots(nextSlots);
        setSelectedSlot((prev) =>
          prev && nextSlots.some((s: any) => s.time === prev) ? prev : ''
        );
      } catch {
        setLiveSlots([]);
      } finally {
        setIsLoadingSlots(false);
      }
    },
    [bookingData, slug, totalDuration, selectedStaffId, serviceIdsCsv, selectedEntries.length]
  );

  useEffect(() => {
    if (isDrawerOpen && (step === 'datetime' || step === 'details')) {
      fetchSlotsForDate(selectedDate);
    }
  }, [isDrawerOpen, step, selectedDate, fetchSlotsForDate]);

  const handleServiceToggle = (service: BookingService) => {
    if (selectedEntries.some((e) => e.service.id === service.id)) {
      setSelectedEntries((prev) => prev.filter((e) => e.service.id !== service.id));
      setSelectedSlot('');
      return;
    }
    const activeMods = (service.modifiers || []).filter(
      (g) => Array.isArray(g.options) && g.options.length > 0
    );
    if (activeMods.length > 0) {
      const init: Record<string, string[]> = {};
      for (const grp of activeMods) {
        init[grp.id] = grp.isRequired && !grp.isMultiple && grp.options[0] ? [grp.options[0].id] : [];
      }
      setDraftOptionsByGroup(init);
      setOptionModalError(null);
      setOptionModalService(service);
      return;
    }
    setSelectedEntries((prev) => [
      ...prev,
      {
        uid: `${service.id}_${Date.now()}`,
        service,
        selectedOptions: [],
        unitPrice: Number(service.price || 0),
        unitDurationMinutes: service.durationMinutes || 30,
      },
    ]);
    setSelectedSlot('');
  };

  const confirmOptionModalSelection = () => {
    if (!optionModalService) return;
    const groups = (optionModalService.modifiers || []).filter(
      (g) => Array.isArray(g.options) && g.options.length > 0
    );
    const chosenFlat: SelectedBookedEntry['selectedOptions'] = [];
    let extraPrice = 0;
    let extraDuration = 0;

    for (const grp of groups) {
      const chosenIds = draftOptionsByGroup[grp.id] || [];
      if (grp.isRequired && chosenIds.length === 0) {
        setOptionModalError(`Veuillez effectuer un choix dans "${grp.name}".`);
        return;
      }
      const freeCount = Math.max(0, Number(grp.freeChoicesCount || 0));
      chosenIds.forEach((oid, idx) => {
        const opt = grp.options.find((o) => o.id === oid);
        if (!opt) return;
        const effPrice = idx < freeCount ? 0 : Number(opt.price || 0);
        const effDur = Math.max(0, Number(opt.durationMinutes || 0));
        extraPrice += effPrice;
        extraDuration += effDur;
        chosenFlat.push({ ...opt, groupId: grp.id, groupName: grp.name, effectivePrice: effPrice });
      });
    }

    setSelectedEntries((prev) => [
      ...prev.filter((e) => e.service.id !== optionModalService.id),
      {
        uid: `${optionModalService.id}_${Date.now()}`,
        service: optionModalService,
        selectedOptions: chosenFlat,
        unitPrice: Math.round((Number(optionModalService.price || 0) + extraPrice) * 100) / 100,
        unitDurationMinutes: (optionModalService.durationMinutes || 30) + extraDuration,
      },
    ]);
    setSelectedSlot('');
    setOptionModalService(null);
  };

  const handleConfirmBooking = async () => {
    if (!bookingData) return;
    setDrawerError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setDrawerError('Veuillez renseigner votre prénom et votre nom.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setDrawerError('Veuillez renseigner un numéro de téléphone mobile valide.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setDrawerError('Adresse email invalide.');
      return;
    }

    if (bookingData.isDemo) {
      const endTime = minutesToTime(timeToMinutes(selectedSlot) + totalDuration);
      const demoStaff =
        bookingData.staff.find((s: any) => s.id === selectedStaffId)?.name || 'Sarah';
      setConfirmedAppt({
        bookingNumber: 'DEMO-1024',
        cancelToken: '',
        date: selectedDate,
        startTime: selectedSlot,
        endTime,
        totalDurationMinutes: totalDuration,
        totalPrice,
        staffName: demoStaff,
        serviceNames: selectedEntries.map((e) => e.service.name),
      });
      setStep('confirmed');
      return;
    }

    setIsSubmitting(true);
    try {
      const base = getApiBaseUrl();
      const res = await fetch(`${base}/api/store/booking/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: bookingData.slug || slug,
          merchantId: bookingData.merchantId,
          date: selectedDate,
          startTime: selectedSlot,
          staffId: selectedStaffId || 'any',
          customerName: `${firstName.trim()} ${lastName.trim()}`.trim(),
          customerPhone: phone.trim(),
          customerEmail: email.trim() || null,
          notes: notes.trim() || null,
          items: selectedEntries.map((entry) => ({
            productId: entry.service.id,
            selectedOptionIds: entry.selectedOptions.map((o) => o.id),
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 409 || data?.code === 'SLOT_UNAVAILABLE') {
        setSelectedSlot('');
        setStep('datetime');
        setDrawerError(
          data?.error || 'Ce créneau vient d\'être réservé. Sélectionnez un autre horaire.'
        );
        await fetchSlotsForDate(selectedDate);
        return;
      }
      if (!res.ok || !data?.success || !data?.appointment) {
        throw new Error(data?.error || 'Impossible d\'enregistrer votre rendez-vous.');
      }

      const appt = data.appointment;
      const savedEntry: SavedLocalAppointment = {
        bookingNumber: appt.bookingNumber,
        cancelToken: appt.cancelToken,
        date: appt.date,
        startTime: appt.startTime,
        endTime: appt.endTime,
        totalDurationMinutes: appt.totalDurationMinutes,
        totalPrice: appt.totalPrice,
        staffName: appt.staffName || 'Équipe du Salon',
        serviceNames: selectedEntries.map((e) => e.service.name),
      };
      setConfirmedAppt(savedEntry);
      setStep('confirmed');

      if (typeof window !== 'undefined' && savedEntry.cancelToken) {
        try {
          const next = [
            savedEntry,
            ...savedAppointments.filter((x) => x.cancelToken !== savedEntry.cancelToken),
          ].slice(0, 5);
          setSavedAppointments(next);
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      setDrawerError(err?.message || 'Erreur lors de la validation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F8]">
        <div className="w-7 h-7 border-2 border-gray-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (notFound || !bookingData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F8] px-4">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center border border-gray-100 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-800 flex items-center justify-center mx-auto mb-4">
            <Scissors size={22} />
          </div>
          <h1 className="text-xl font-black text-gray-900">Salon introuvable</h1>
          <p className="text-sm text-gray-500 mt-2">
            Ce lien ne correspond à aucun salon enregistré sur MiamPOS.
          </p>
        </div>
      </div>
    );
  }

  const s = bookingData.settings || {};
  const legal = s.legal_info || {};
  const salonAddress =
    s.storeAddress ||
    [legal.address, [legal.zipCode, legal.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') ||
    '';
  const salonPhone = s.storePhone || legal.phone || '';
  const salonBasePath = getSalonBasePath(slug);
  const themeColor = s.themeColor || '#111827';
  const bannerUrl = s.clickCollectBanner || s.banner || '';
  const openStatus = evaluateOpenStatus(bookingData.weeklySchedule);
  const showStaffStep = bookingData.hasConfiguredStaff && (bookingData.staff || []).length > 0;
  const visibleCategories = (bookingData.categories || []).filter(
    (c: any) => selectedCategoryId === 'all' || c.id === selectedCategoryId
  );

  return (
    <div className="min-h-screen bg-[#FAF9F8] text-gray-900 pb-36">
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {s.logo ? (
              <img
                src={s.logo}
                alt={s.name}
                className="w-10 h-10 object-contain rounded-xl bg-gray-50 border border-black/[0.06] p-1 shrink-0"
              />
            ) : (
              <div
                className="w-10 h-10 rounded-xl text-white font-black text-xs flex items-center justify-center shrink-0"
                style={{ backgroundColor: themeColor }}
              >
                {(s.name || 'SA').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-black text-sm sm:text-base truncate">{s.name}</div>
              {salonAddress && (
                <div className="text-[11px] text-gray-500 flex items-center gap-1 truncate">
                  <MapPin size={11} className="shrink-0" />
                  <span className="truncate">{salonAddress}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowHoursModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gray-100 hover:bg-gray-200/70 text-xs font-bold cursor-pointer"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  openStatus.isOpen ? 'bg-emerald-500' : 'bg-gray-400'
                }`}
              />
              <span>{openStatus.label}</span>
              <ChevronDown size={12} className="text-gray-500" />
            </button>
            {salonPhone && (
              <a
                href={`tel:${salonPhone}`}
                style={{ backgroundColor: themeColor }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-white text-xs font-bold"
              >
                <Phone size={12} />
                <span>{salonPhone}</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {!bookingData.bookingEnabled && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-3 text-center text-xs font-semibold">
          Les réservations en ligne sont momentanément fermées pour cet établissement.
        </div>
      )}

      {bannerUrl && (
        <div className="w-full h-44 sm:h-56 relative overflow-hidden bg-gray-900">
          <img src={bannerUrl} alt={s.name} className="w-full h-full object-cover" />
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6">
        {savedAppointments.length > 0 && savedAppointments[0].cancelToken && (
          <div className="mb-6 bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0"
                style={{ backgroundColor: themeColor }}
              >
                <CalendarIcon size={18} />
              </div>
              <div>
                <div className="text-xs font-extrabold uppercase text-gray-400">
                  Mon prochain rendez-vous ({savedAppointments[0].bookingNumber})
                </div>
                <div className="text-sm font-bold text-gray-900 capitalize">
                  {formatFullFrenchDate(savedAppointments[0].date)} à{' '}
                  {savedAppointments[0].startTime}
                </div>
              </div>
            </div>
            <Link
              href={`${salonBasePath}/rdv/${savedAppointments[0].cancelToken}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gray-900 text-white text-xs font-bold"
            >
              <span>Gérer / Annuler</span>
              <ExternalLink size={13} />
            </Link>
          </div>
        )}

        <div className="mb-6">
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Prendre rendez-vous</h1>
          {(s.storeDescription || s.clickCollectMessage) && (
            <p className="text-xs sm:text-sm text-gray-500 mt-1 max-w-2xl">
              {s.storeDescription || s.clickCollectMessage}
            </p>
          )}
        </div>

        <div className="relative mb-5">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Rechercher une coupe, balayage, soin..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-black/[0.08] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-gray-900"
          />
        </div>

        <div className="sticky top-16 z-20 bg-[#FAF9F8]/95 backdrop-blur-md py-2.5 mb-6 -mx-4 px-4 sm:-mx-6 sm:px-6 overflow-x-auto flex items-center gap-2 hide-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            style={
              selectedCategoryId === 'all'
                ? { backgroundColor: themeColor, color: '#FFFFFF', borderColor: themeColor }
                : undefined
            }
            className={`px-4 py-2 rounded-full text-xs font-bold shrink-0 border cursor-pointer ${
              selectedCategoryId === 'all'
                ? ''
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
            }`}
          >
            Toutes les prestations
          </button>
          {(bookingData.categories || []).map((cat: any) => {
            const active = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                style={
                  active
                    ? { backgroundColor: themeColor, color: '#FFFFFF', borderColor: themeColor }
                    : undefined
                }
                className={`px-4 py-2 rounded-full text-xs font-bold shrink-0 border cursor-pointer ${
                  active ? '' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        <div className="space-y-8">
          {visibleCategories.map((cat: any) => {
            const catServices = (bookingData.services || []).filter((svc: BookingService) => {
              const inCat =
                svc.categoryId === cat.id ||
                svc.subCategoryId === cat.id ||
                (svc.additionalCategoryIds || []).includes(cat.id);
              if (!inCat) return false;
              if (!searchQuery.trim()) return true;
              const q = searchQuery.toLowerCase();
              return (
                svc.name.toLowerCase().includes(q) ||
                (svc.description && svc.description.toLowerCase().includes(q))
              );
            });
            if (catServices.length === 0) return null;

            return (
              <section key={cat.id} className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-gray-200/70 pb-2">
                  <h2 className="font-extrabold text-base text-gray-900">{cat.name}</h2>
                  <span className="text-xs text-gray-400">
                    {catServices.length} prestation{catServices.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                  {catServices.map((service: BookingService) => {
                    const selectedEntry = selectedEntries.find((e) => e.service.id === service.id);
                    const isSelected = Boolean(selectedEntry);
                    return (
                      <div
                        key={service.id}
                        style={isSelected ? { borderColor: themeColor } : undefined}
                        className={`bg-white rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-3 ${
                          isSelected ? 'shadow-md' : 'border-black/[0.07]'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <h3 className="font-bold text-sm sm:text-base text-gray-900">
                              {service.name}
                            </h3>
                            <span className="font-extrabold text-sm sm:text-base shrink-0">
                              {(selectedEntry ? selectedEntry.unitPrice : service.price).toFixed(2)}{' '}
                              €
                            </span>
                          </div>
                          {service.description && (
                            <p className="text-xs text-gray-500 mt-1.5 line-clamp-2">
                              {service.description}
                            </p>
                          )}
                          {selectedEntry && selectedEntry.selectedOptions.length > 0 && (
                            <div className="mt-1.5 text-[11px] font-semibold text-gray-700">
                              Options :{' '}
                              {selectedEntry.selectedOptions.map((o) => o.name).join(', ')}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-100">
                            <Clock size={12} className="text-gray-400" />
                            <span>
                              {formatDurationLabel(
                                selectedEntry
                                  ? selectedEntry.unitDurationMinutes
                                  : service.durationMinutes
                              )}
                            </span>
                          </span>
                          <button
                            type="button"
                            disabled={!bookingData.bookingEnabled}
                            onClick={() => handleServiceToggle(service)}
                            style={
                              isSelected
                                ? { backgroundColor: themeColor, color: '#FFFFFF' }
                                : undefined
                            }
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                              isSelected ? '' : 'bg-gray-100 hover:bg-gray-900 hover:text-white'
                            }`}
                          >
                            {isSelected ? (
                              <>
                                <Check size={13} />
                                <span>Sélectionné</span>
                              </>
                            ) : (
                              <>
                                <Plus size={13} />
                                <span>Choisir</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </main>

      {/* Bottom Booking Bar */}
      {selectedEntries.length > 0 && bookingData.bookingEnabled && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-2xl bg-gray-900/95 backdrop-blur-xl text-white rounded-full p-2.5 pl-5 pr-2.5 shadow-2xl flex items-center justify-between gap-4 z-40">
          <div className="flex flex-col">
            <span className="text-[11px] text-gray-300">
              {selectedEntries.length} prestation{selectedEntries.length > 1 ? 's' : ''} •{' '}
              {formatDurationLabel(totalDuration)}
            </span>
            <span className="text-base font-extrabold">{totalPrice.toFixed(2)} € sur place</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setDrawerError(null);
              setStep(showStaffStep ? 'staff' : 'datetime');
              setIsDrawerOpen(true);
            }}
            style={{ backgroundColor: themeColor }}
            className="inline-flex items-center gap-2 text-white px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold cursor-pointer"
          >
            <span>Choisir mon créneau</span>
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* Options Modal */}
      {optionModalService && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setOptionModalService(null)}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start pb-3 border-b border-gray-100">
              <h3 className="font-extrabold text-base">{optionModalService.name}</h3>
              <button type="button" onClick={() => setOptionModalService(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {optionModalError && (
                <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-semibold">
                  {optionModalError}
                </div>
              )}
              {(optionModalService.modifiers || []).map((grp) => {
                const chosen = draftOptionsByGroup[grp.id] || [];
                return (
                  <div key={grp.id} className="space-y-2">
                    <div className="flex justify-between text-xs font-bold uppercase text-gray-600">
                      <span>{grp.name}</span>
                      <span>{grp.isRequired ? 'Obligatoire' : 'Facultatif'}</span>
                    </div>
                    {(grp.options || []).map((opt) => {
                      const checked = chosen.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setDraftOptionsByGroup((prev) => {
                              const cur = prev[grp.id] || [];
                              if (!grp.isMultiple) {
                                return {
                                  ...prev,
                                  [grp.id]: cur.includes(opt.id) && !grp.isRequired ? [] : [opt.id],
                                };
                              }
                              return {
                                ...prev,
                                [grp.id]: cur.includes(opt.id)
                                  ? cur.filter((x) => x !== opt.id)
                                  : [...cur, opt.id],
                              };
                            });
                          }}
                          className={`w-full p-3 rounded-xl border flex justify-between text-xs font-semibold cursor-pointer ${
                            checked ? 'border-gray-900 bg-gray-50' : 'border-gray-200'
                          }`}
                        >
                          <span>{opt.name}</span>
                          <span>
                            {opt.durationMinutes ? `+${opt.durationMinutes} min ` : ''}
                            {opt.price > 0 ? `+${opt.price.toFixed(2)} €` : 'Inclus'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={confirmOptionModalSelection}
              style={{ backgroundColor: themeColor }}
              className="w-full py-3 rounded-full text-white text-xs font-bold cursor-pointer"
            >
              Valider
            </button>
          </div>
        </div>
      )}

      {/* Hours Modal */}
      {showHoursModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowHoursModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 font-bold text-sm">
              <span>Horaires d&apos;ouverture</span>
              <button type="button" onClick={() => setShowHoursModal(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="py-3 space-y-2 text-xs">
              {DAY_KEYS.map((day) => {
                const conf = bookingData.weeklySchedule?.[day];
                const open = conf?.isOpen && conf.ranges?.length > 0;
                return (
                  <div key={day} className="flex justify-between py-1">
                    <span className="font-semibold text-gray-700">{DAY_LABELS[day]}</span>
                    <span className={open ? 'font-semibold text-gray-900' : 'text-gray-400'}>
                      {open
                        ? conf.ranges.map((r: TimeRange) => `${r.start} – ${r.end}`).join(' / ')
                        : 'Fermé'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Booking Drawer */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex justify-end"
          onClick={() => {
            if (isSubmitting) return;
            if (step === 'confirmed') setSelectedEntries([]);
            setIsDrawerOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg bg-white h-full flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {step !== 'confirmed' &&
                  ((step === 'datetime' && showStaffStep) || step === 'details') && (
                    <button
                      type="button"
                      onClick={() => {
                        if (step === 'details') setStep('datetime');
                        else if (step === 'datetime' && showStaffStep) setStep('staff');
                      }}
                    >
                      <ChevronLeft size={20} />
                    </button>
                  )}
                <div>
                  <h2 className="font-extrabold text-base">
                    {step === 'staff' && 'Choix du praticien'}
                    {step === 'datetime' && 'Date & créneau horaire'}
                    {step === 'details' && 'Vos coordonnées'}
                    {step === 'confirmed' && 'Rendez-vous confirmé'}
                  </h2>
                  {step !== 'confirmed' && (
                    <p className="text-xs text-gray-500">
                      {formatDurationLabel(totalDuration)} • {totalPrice.toFixed(2)} € sur place
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (step === 'confirmed') setSelectedEntries([]);
                  setIsDrawerOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {drawerError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{drawerError}</span>
                </div>
              )}

              {step !== 'confirmed' && (
                <div className="bg-gray-50 rounded-2xl p-3 border border-gray-100 space-y-2">
                  {selectedEntries.map((e) => (
                    <div key={e.uid} className="flex justify-between items-center text-xs">
                      <span className="font-bold truncate">{e.service.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold">{e.unitPrice.toFixed(2)} €</span>
                        {selectedEntries.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEntries((prev) => prev.filter((x) => x.uid !== e.uid));
                              setSelectedSlot('');
                            }}
                            className="text-gray-400 hover:text-red-500"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {step === 'staff' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStaffId('any');
                      setSelectedSlot('');
                      setStep('datetime');
                    }}
                    className="w-full text-left p-4 rounded-2xl border border-gray-200 hover:border-gray-900 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-xl text-white flex items-center justify-center"
                        style={{ backgroundColor: themeColor }}
                      >
                        <Users size={17} />
                      </div>
                      <div>
                        <div className="font-bold text-sm">Sans préférence</div>
                        <div className="text-xs text-gray-500">Premier créneau disponible</div>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-gray-400" />
                  </button>

                  {(bookingData.staff || []).map((m: BookingStaff) => {
                    const qualified = isStaffQualified(m, selectedEntries);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!qualified}
                        onClick={() => {
                          setSelectedStaffId(m.id);
                          setSelectedSlot('');
                          setStep('datetime');
                        }}
                        className={`w-full text-left p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                          qualified
                            ? 'border-gray-200 hover:border-gray-900 cursor-pointer'
                            : 'border-gray-100 opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-xl text-white font-extrabold text-xs flex items-center justify-center"
                            style={{ backgroundColor: m.color || themeColor }}
                          >
                            {m.initials}
                          </div>
                          <div>
                            <div className="font-bold text-sm">{m.name}</div>
                            <div className="text-xs text-gray-500">{m.role}</div>
                          </div>
                        </div>
                        <ChevronRight size={16} className="text-gray-400" />
                      </button>
                    );
                  })}
                </div>
              )}

              {step === 'datetime' && (
                <div className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase text-gray-600">
                        Calendrier (60 jours)
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={weekOffset <= 0}
                          onClick={() => setWeekOffset((w) => Math.max(0, w - 1))}
                          className="p-1.5 rounded-lg border border-gray-200 disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronLeft size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={(weekOffset + 1) * 7 >= all60Days.length}
                          onClick={() => setWeekOffset((w) => w + 1)}
                          className="p-1.5 rounded-lg border border-gray-200 disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {visible7Days.map((dStr) => {
                        const active = dStr === selectedDate;
                        const isOpen = Boolean(
                          bookingData.weeklySchedule?.[getDayKeyForDate(dStr)]?.isOpen
                        );
                        const parts = formatDayPillParts(dStr);
                        return (
                          <button
                            key={dStr}
                            type="button"
                            disabled={!isOpen}
                            onClick={() => {
                              setSelectedDate(dStr);
                              setSelectedSlot('');
                            }}
                            style={
                              active
                                ? { backgroundColor: themeColor, borderColor: themeColor, color: '#FFF' }
                                : undefined
                            }
                            className={`flex flex-col items-center py-2 px-1 rounded-xl border text-center ${
                              active
                                ? 'font-bold cursor-pointer'
                                : isOpen
                                  ? 'bg-white border-gray-200 hover:border-gray-900 cursor-pointer'
                                  : 'bg-gray-50 text-gray-300 border-gray-100 cursor-not-allowed'
                            }`}
                          >
                            <span className="text-[10px] uppercase font-semibold">{parts.dow}</span>
                            <span className="text-sm font-extrabold">{parts.dayNum}</span>
                            <span className="text-[9px] opacity-80">{parts.monthShort}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold uppercase text-gray-600 mb-2 capitalize">
                      Créneaux libres — {formatFullFrenchDate(selectedDate)}
                    </div>
                    {isLoadingSlots ? (
                      <div className="grid grid-cols-4 gap-2">
                        {Array.from({ length: 8 }).map((_, i) => (
                          <div key={i} className="h-9 rounded-xl bg-gray-100 animate-pulse" />
                        ))}
                      </div>
                    ) : liveSlots.length === 0 ? (
                      <div className="p-6 text-center bg-gray-50 rounded-2xl text-xs text-gray-500">
                        Aucun créneau libre ce jour. Essayez une autre date.
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-2">
                        {liveSlots.map((sl) => {
                          const active = selectedSlot === sl.time;
                          return (
                            <button
                              key={sl.time}
                              type="button"
                              onClick={() => setSelectedSlot(sl.time)}
                              style={
                                active
                                  ? { backgroundColor: themeColor, borderColor: themeColor, color: '#FFF' }
                                  : undefined
                              }
                              className={`py-2 px-1 rounded-xl text-xs font-bold border cursor-pointer ${
                                active ? '' : 'bg-white border-gray-200 hover:border-gray-900'
                              }`}
                            >
                              {sl.time}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {step === 'details' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Prénom *</label>
                      <input
                        type="text"
                        placeholder="Camille"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Nom *</label>
                      <input
                        type="text"
                        placeholder="Laurent"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Téléphone mobile *
                    </label>
                    <input
                      type="tel"
                      placeholder="06 12 34 56 78"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Email (facultatif)
                    </label>
                    <input
                      type="email"
                      placeholder="camille@exemple.fr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Précisions pour le salon (facultatif)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
                    Règlement sur place au salon ({totalPrice.toFixed(2)} €).
                  </div>
                </div>
              )}

              {step === 'confirmed' && confirmedAppt && (
                <div className="space-y-4">
                  <div className="bg-emerald-50 text-emerald-900 p-5 rounded-2xl border border-emerald-200 text-center">
                    <div className="w-10 h-10 bg-emerald-600 text-white rounded-full flex items-center justify-center mx-auto mb-2">
                      <Check size={20} />
                    </div>
                    <h3 className="font-black text-base">Rendez-vous enregistré</h3>
                    <p className="text-xs font-bold mt-1">Réf : {confirmedAppt.bookingNumber}</p>
                  </div>

                  <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-gray-200">
                      <span className="text-gray-500">Date</span>
                      <span className="font-bold capitalize">
                        {formatFullFrenchDate(confirmedAppt.date)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200">
                      <span className="text-gray-500">Horaire</span>
                      <span className="font-bold">
                        {confirmedAppt.startTime} – {confirmedAppt.endTime}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200">
                      <span className="text-gray-500">Praticien</span>
                      <span className="font-bold">{confirmedAppt.staffName}</span>
                    </div>
                    <div className="flex justify-between pt-1">
                      <span className="text-gray-500">Total sur place</span>
                      <span className="font-black text-sm">
                        {confirmedAppt.totalPrice.toFixed(2)} €
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      downloadBeautyAppointmentIcs({
                        bookingNumber: confirmedAppt.bookingNumber,
                        salonName: s.name || slug,
                        salonAddress,
                        salonPhone,
                        date: confirmedAppt.date,
                        startTime: confirmedAppt.startTime,
                        totalDurationMinutes: confirmedAppt.totalDurationMinutes,
                        staffName: confirmedAppt.staffName,
                        serviceNames: confirmedAppt.serviceNames,
                        totalPrice: confirmedAppt.totalPrice,
                        cancelUrl:
                          confirmedAppt.cancelToken && typeof window !== 'undefined'
                            ? `${window.location.origin}${salonBasePath}/rdv/${confirmedAppt.cancelToken}`
                            : undefined,
                      })
                    }
                    style={{ backgroundColor: themeColor }}
                    className="w-full py-3 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Ajouter à mon calendrier (.ics)</span>
                  </button>

                  {confirmedAppt.cancelToken && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window === 'undefined') return;
                          navigator.clipboard.writeText(
                            `${window.location.origin}${salonBasePath}/rdv/${confirmedAppt.cancelToken}`
                          );
                          setCopiedLink(true);
                          setTimeout(() => setCopiedLink(false), 2500);
                        }}
                        className="py-2.5 rounded-xl border border-gray-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Copy size={13} />
                        <span>{copiedLink ? 'Lien copié !' : 'Copier mon lien'}</span>
                      </button>
                      <Link
                        href={`${salonBasePath}/rdv/${confirmedAppt.cancelToken}`}
                        className="py-2.5 rounded-xl border border-gray-200 text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <span>Suivi / Annulation</span>
                        <ExternalLink size={13} />
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>

            {step !== 'confirmed' && (
              <div className="p-4 border-t border-gray-100 bg-white">
                {step === 'datetime' && (
                  <button
                    type="button"
                    disabled={!selectedSlot}
                    onClick={() => setStep('details')}
                    style={selectedSlot ? { backgroundColor: themeColor } : undefined}
                    className={`w-full py-3 rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-2 ${
                      selectedSlot
                        ? 'text-white cursor-pointer'
                        : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    <span>Continuer vers mes coordonnées</span>
                    <ArrowRight size={14} />
                  </button>
                )}
                {step === 'details' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleConfirmBooking}
                    style={{ backgroundColor: themeColor }}
                    className="w-full py-3 rounded-full text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>{isSubmitting ? 'Validation...' : 'Confirmer mon rendez-vous'}</span>
                    <Check size={14} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
