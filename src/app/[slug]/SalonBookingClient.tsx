'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  MapPin,
  Phone,
  Clock,
  ChevronLeft,
  ChevronRight,
  Search,
  Check,
  Plus,
  X,
  ArrowRight,
  ArrowLeft,
  Download,
  Scissors,
  Users,
  Calendar as CalendarIcon,
  ExternalLink,
  Copy,
  Trash2,
  AlertCircle,
  Navigation,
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
const DAY_SHORT_LABELS: Record<DayKey, string> = {
  mon: 'lun.',
  tue: 'mar.',
  wed: 'mer.',
  thu: 'jeu.',
  fri: 'ven.',
  sat: 'sam.',
  sun: 'dim.',
};

interface TimeRange {
  start: string;
  end: string;
}
type WeeklySchedule = Record<DayKey, { isOpen: boolean; ranges: TimeRange[] }>;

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
  minChoices?: number;
  maxChoices?: number | null;
  freeChoicesCount?: number;
  options: ServiceModifierOption[];
}
interface BookingService {
  id: string;
  categoryId: string;
  categoryName?: string;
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

type FunnelStep = 'services' | 'schedule' | 'details' | 'confirmed';

const DEFAULT_FASTFOOD_REDS = new Set(['#ef4444', '#ff4949', '#dc2626', '#f43f5e']);

function resolveSalonAccent(rawColor?: string | null): string {
  const clean = (rawColor || '').trim().toLowerCase();
  if (!clean || DEFAULT_FASTFOOD_REDS.has(clean)) {
    return '#111827';
  }
  return rawColor!.trim();
}

function formatSalonLabel(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const letters = trimmed.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase()) {
    const lower = trimmed.toLowerCase();
    const cased = lower
      .replace(/^([^a-zà-ÿ]*)([a-zà-ÿ])/, (_, pre: string, ch: string) => `${pre}${ch.toUpperCase()}`)
      .replace(/([+\-/•(,]\s*)([a-zà-ÿ])/g, (_, pre: string, ch: string) => `${pre}${ch.toUpperCase()}`);
    return cased.replace(/\b(uv|vip|spa|led|lpg|ems|ipl)\b/gi, (m) => m.toUpperCase());
  }
  return trimmed;
}

const LOWERCASE_ADDR_WORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'au', 'aux', 'sur', 'sous', 'en']);

function formatSalonAddress(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const letters = trimmed.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase()) {
    return trimmed
      .toLowerCase()
      .split(' ')
      .map((word, idx) => {
        if (/^\d/.test(word)) return word;
        if (idx > 0 && LOWERCASE_ADDR_WORDS.has(word)) return word;
        if (word.startsWith("l'") || word.startsWith("d'")) {
          return word.slice(0, 2) + (word[2] ? word[2].toUpperCase() : '') + word.slice(3);
        }
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }
  return trimmed;
}

function formatPrice(amount: number): string {
  const n = Math.round(Number(amount || 0) * 100) / 100;
  if (Number.isInteger(n)) {
    return `${n} €`;
  }
  return `${n.toFixed(2).replace('.', ',')} €`;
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

function formatDayPillParts(
  dateStr: string,
  todayStr: string
): { dow: string; dayNum: string; monthShort: string; relativeTag: string | null } {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  let relativeTag: string | null = null;
  if (dateStr === todayStr) relativeTag = 'Auj.';
  else if (dateStr === addDaysStr(todayStr, 1)) relativeTag = 'Dem.';
  return {
    dow: dt.toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }).replace('.', ''),
    dayNum: String(d),
    monthShort: dt.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' }).replace('.', ''),
    relativeTag,
  };
}

function formatMonthRangeTitle(days: string[]): string {
  if (!days.length) return '';
  const parse = (s: string) => {
    const [y, m, d] = s.split('-').map((n) => parseInt(n, 10));
    return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  };
  const first = parse(days[0]);
  const last = parse(days[days.length - 1]);
  const m1 = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const m2 = last.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return m1 === m2
    ? m1
    : `${first.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' })} – ${m2}`;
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

function formatShortFrenchDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function evaluateDetailedOpenStatus(schedule: WeeklySchedule | null): {
  isOpen: boolean;
  shortLabel: string;
  detailLabel: string;
} {
  if (!schedule) return { isOpen: false, shortLabel: 'Horaires', detailLabel: 'Horaires du salon' };
  const now = getParisNow();
  const todayConf = schedule[now.dayKey];

  if (todayConf?.isOpen && todayConf.ranges?.length) {
    for (const r of todayConf.ranges) {
      const s = timeToMinutes(r.start);
      const e = timeToMinutes(r.end);
      if (now.minutes >= s && now.minutes < e) {
        return {
          isOpen: true,
          shortLabel: 'Ouvert',
          detailLabel: `Ouvert · Ferme à ${r.end}`,
        };
      }
    }
    const laterToday = todayConf.ranges
      .map((r) => r.start)
      .find((st) => timeToMinutes(st) > now.minutes);
    if (laterToday) {
      return {
        isOpen: false,
        shortLabel: 'Fermé',
        detailLabel: `Fermé · Ouvre à ${laterToday}`,
      };
    }
  }

  for (let offset = 1; offset <= 7; offset++) {
    const nextDate = addDaysStr(now.date, offset);
    const nextKey = getDayKeyForDate(nextDate);
    const conf = schedule[nextKey];
    if (conf?.isOpen && conf.ranges?.length > 0) {
      const firstStart = conf.ranges[0].start;
      const dayWord = offset === 1 ? 'demain' : DAY_SHORT_LABELS[nextKey];
      return {
        isOpen: false,
        shortLabel: 'Fermé',
        detailLabel: `Fermé · Ouvre ${dayWord} à ${firstStart}`,
      };
    }
  }

  return { isOpen: false, shortLabel: 'Fermé', detailLabel: 'Actuellement fermé' };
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

  const [funnelStep, setFunnelStep] = useState<FunnelStep>('services');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showHoursModal, setShowHoursModal] = useState<boolean>(false);

  const [selectedEntries, setSelectedEntries] = useState<SelectedBookedEntry[]>([]);
  const [optionModalService, setOptionModalService] = useState<BookingService | null>(null);
  const [draftOptionsByGroup, setDraftOptionsByGroup] = useState<Record<string, string[]>>({});
  const [optionModalError, setOptionModalError] = useState<string | null>(null);

  const [selectedStaffId, setSelectedStaffId] = useState<string>('any');
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState<string>(() => getParisNow().date);
  const [liveSlots, setLiveSlots] = useState<Array<{ time: string; endTime: string }>>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [hasAutoCheckedInitialDay, setHasAutoCheckedInitialDay] = useState(false);
  const [isFindingNextDay, setIsFindingNextDay] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmedAppt, setConfirmedAppt] = useState<SavedLocalAppointment | null>(null);
  const [savedAppointments, setSavedAppointments] = useState<SavedLocalAppointment[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  const storageKey = `miampos_beauty_rdv_${slug}`;
  const clientProfileKey = 'miampos_beauty_client_profile_v1';
  const todayStr = useMemo(() => getParisNow().date, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!showHoursModal && !optionModalService) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setShowHoursModal(false);
        setOptionModalService(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showHoursModal, optionModalService]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const list: SavedLocalAppointment[] = JSON.parse(raw);
        if (Array.isArray(list)) {
          const today = getParisNow().date;
          setSavedAppointments(list.filter((a) => a && a.cancelToken && a.date >= today));
        }
      }
    } catch {
      // ignore
    }
    try {
      const rawProfile = localStorage.getItem(clientProfileKey);
      if (rawProfile) {
        const prof = JSON.parse(rawProfile);
        if (prof?.firstName) setFirstName(prof.firstName);
        if (prof?.lastName) setLastName(prof.lastName);
        if (prof?.phone) setPhone(prof.phone);
        if (prof?.email) setEmail(prof.email);
      }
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

  const all60Days = useMemo(
    () => Array.from({ length: 61 }, (_, i) => addDaysStr(todayStr, i)),
    [todayStr]
  );

  const visible7Days = useMemo(() => {
    const startIdx = Math.min(Math.max(0, weekOffset * 7), Math.max(0, all60Days.length - 7));
    return all60Days.slice(startIdx, startIdx + 7);
  }, [all60Days, weekOffset]);

  useEffect(() => {
    if (!bookingData?.weeklySchedule) return;
    const sched: WeeklySchedule = bookingData.weeklySchedule;
    if (!sched[getDayKeyForDate(selectedDate)]?.isOpen) {
      const firstOpenIdx = all60Days.findIndex((d) => sched[getDayKeyForDate(d)]?.isOpen);
      if (firstOpenIdx >= 0) {
        setSelectedDate(all60Days[firstOpenIdx]);
        setWeekOffset(Math.floor(firstOpenIdx / 7));
      }
    }
  }, [bookingData?.weeklySchedule, all60Days, selectedDate]);

  const serviceIdsCsv = useMemo(
    () => selectedEntries.map((e) => e.service.id).join(','),
    [selectedEntries]
  );

  const querySlotsApi = useCallback(
    async (targetDate: string): Promise<Array<{ time: string; endTime: string }>> => {
      if (!bookingData || selectedEntries.length === 0) return [];
      if (bookingData.isDemo) {
        return generateDemoSlots(
          bookingData.weeklySchedule,
          targetDate,
          Math.max(15, totalDuration)
        );
      }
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
      return Array.isArray(data?.slots) ? data.slots : [];
    },
    [bookingData, slug, totalDuration, selectedStaffId, serviceIdsCsv, selectedEntries.length]
  );

  const jumpToNextAvailableDay = useCallback(
    async (fromDateStr: string) => {
      if (!bookingData?.weeklySchedule) return;
      setIsFindingNextDay(true);
      try {
        const sched: WeeklySchedule = bookingData.weeklySchedule;
        const startIndex = Math.max(0, all60Days.indexOf(fromDateStr) + 1);
        for (let idx = startIndex; idx < Math.min(all60Days.length, startIndex + 21); idx++) {
          const candidate = all60Days[idx];
          if (!sched[getDayKeyForDate(candidate)]?.isOpen) continue;
          const slots = await querySlotsApi(candidate);
          if (slots.length > 0) {
            setSelectedDate(candidate);
            setWeekOffset(Math.floor(idx / 7));
            setLiveSlots(slots);
            return;
          }
        }
      } finally {
        setIsFindingNextDay(false);
      }
    },
    [bookingData?.weeklySchedule, all60Days, querySlotsApi]
  );

  const fetchSlotsForDate = useCallback(
    async (targetDate: string, allowAutoAdvance = false) => {
      if (!bookingData || selectedEntries.length === 0) return;
      setIsLoadingSlots(true);
      try {
        const nextSlots = await querySlotsApi(targetDate);
        setLiveSlots(nextSlots);
        setSelectedSlot((prev) =>
          prev && nextSlots.some((s: any) => s.time === prev) ? prev : ''
        );
        if (allowAutoAdvance && nextSlots.length === 0) {
          await jumpToNextAvailableDay(targetDate);
        }
      } catch {
        setLiveSlots([]);
      } finally {
        setIsLoadingSlots(false);
      }
    },
    [bookingData, selectedEntries.length, querySlotsApi, jumpToNextAvailableDay]
  );

  useEffect(() => {
    if (funnelStep === 'schedule' || funnelStep === 'details') {
      const shouldAutoAdvance = !hasAutoCheckedInitialDay && funnelStep === 'schedule';
      if (shouldAutoAdvance) setHasAutoCheckedInitialDay(true);
      fetchSlotsForDate(selectedDate, shouldAutoAdvance);
    }
  }, [funnelStep, selectedDate, fetchSlotsForDate, hasAutoCheckedInitialDay]);

  const goToStep = (next: FunnelStep) => {
    setFormError(null);
    setFunnelStep(next);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleServiceToggle = (service: BookingService) => {
    if (!bookingData?.bookingEnabled) return;
    if (selectedEntries.some((e) => e.service.id === service.id)) {
      const next = selectedEntries.filter((e) => e.service.id !== service.id);
      setSelectedEntries(next);
      setSelectedSlot('');
      if (next.length === 0 && funnelStep !== 'services') {
        setFunnelStep('services');
      }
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
        setOptionModalError(`Veuillez effectuer un choix dans « ${grp.name} ».`);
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

  const groupedSlots = useMemo(() => {
    const morning: Array<{ time: string; endTime: string }> = [];
    const afternoon: Array<{ time: string; endTime: string }> = [];
    const evening: Array<{ time: string; endTime: string }> = [];
    for (const sl of liveSlots) {
      const mins = timeToMinutes(sl.time);
      if (mins < 12 * 60) morning.push(sl);
      else if (mins < 17 * 60) afternoon.push(sl);
      else evening.push(sl);
    }
    return [
      { key: 'morning', label: 'Matin', slots: morning },
      { key: 'afternoon', label: 'Après-midi', slots: afternoon },
      { key: 'evening', label: 'Fin de journée', slots: evening },
    ].filter((g) => g.slots.length > 0);
  }, [liveSlots]);

  const handleSelectTimeSlot = (slotTime: string) => {
    setSelectedSlot(slotTime);
    goToStep('details');
  };

  const handleConfirmBooking = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!bookingData) return;
    setFormError(null);

    if (!selectedSlot) {
      goToStep('schedule');
      return;
    }
    if (!firstName.trim() || !lastName.trim()) {
      setFormError('Veuillez renseigner votre prénom et votre nom.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setFormError('Veuillez renseigner un numéro de téléphone mobile valide.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Veuillez vérifier le format de votre adresse email.');
      return;
    }

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          clientProfileKey,
          JSON.stringify({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            phone: phone.trim(),
            email: email.trim(),
          })
        );
      } catch {
        // ignore
      }
    }

    if (bookingData.isDemo) {
      const endTime = minutesToTime(timeToMinutes(selectedSlot) + totalDuration);
      const demoStaff =
        bookingData.staff.find((st: any) => st.id === selectedStaffId)?.name || 'Sarah';
      setConfirmedAppt({
        bookingNumber: 'DEMO-1024',
        cancelToken: '',
        date: selectedDate,
        startTime: selectedSlot,
        endTime,
        totalDurationMinutes: totalDuration,
        totalPrice,
        staffName: demoStaff,
        serviceNames: selectedEntries.map((ent) => formatSalonLabel(ent.service.name)),
      });
      goToStep('confirmed');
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
        setFunnelStep('schedule');
        setFormError(
          data?.error || 'Ce créneau vient tout juste d’être réservé. Choisissez un autre horaire.'
        );
        await fetchSlotsForDate(selectedDate, false);
        return;
      }
      if (!res.ok || !data?.success || !data?.appointment) {
        throw new Error(data?.error || 'Impossible d’enregistrer votre rendez-vous.');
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
        staffName: appt.staffName || 'Équipe du salon',
        serviceNames: selectedEntries.map((ent) => formatSalonLabel(ent.service.name)),
      };
      setConfirmedAppt(savedEntry);
      goToStep('confirmed');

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
      setFormError(err?.message || 'Erreur lors de la validation du rendez-vous.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#111827] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (notFound || !bookingData) {
    return (
      <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center px-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center border border-[#111827]/[0.08]">
          <div className="w-11 h-11 rounded-xl bg-[#F6F5F2] text-[#111827] flex items-center justify-center mx-auto mb-4">
            <Scissors size={20} strokeWidth={1.75} />
          </div>
          <h1 className="text-lg font-bold text-[#111827] tracking-tight">Établissement introuvable</h1>
          <p className="text-sm text-[#6B7280] mt-1.5">
            Ce lien ne correspond à aucun salon ou institut actif.
          </p>
        </div>
      </div>
    );
  }

  const s = bookingData.settings || {};
  const legal = s.legal_info || {};
  const salonName = (s.name || slug || 'Salon').trim();
  const salonAddress =
    s.storeAddress ||
    [legal.address, [legal.zipCode, legal.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') ||
    '';
  const salonPhone = s.storePhone || legal.phone || '';
  const mapsUrl = salonAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${salonName} ${salonAddress}`)}`
    : '';
  const salonBasePath = getSalonBasePath(slug);
  const accentColor = resolveSalonAccent(s.themeColor);
  const bannerUrl = s.clickCollectBanner || s.banner || '';
  const openStatus = evaluateDetailedOpenStatus(bookingData.weeklySchedule);
  const showStaffStep = Boolean(
    bookingData.hasConfiguredStaff && Array.isArray(bookingData.staff) && bookingData.staff.length > 0
  );

  const allCategories: Array<{ id: string; name: string }> = Array.isArray(bookingData.categories)
    ? bookingData.categories
    : [];
  const allServices: BookingService[] = Array.isArray(bookingData.services)
    ? bookingData.services
    : [];
  const hasMultipleCategories = allCategories.length > 1;
  const showSearchBar = allServices.length >= 7;

  const visibleCategories = allCategories.filter(
    (c) => !hasMultipleCategories || selectedCategoryId === 'all' || c.id === selectedCategoryId
  );

  const selectedStaffObj: BookingStaff | null =
    showStaffStep && selectedStaffId !== 'any'
      ? (bookingData.staff || []).find((st: BookingStaff) => st.id === selectedStaffId) || null
      : null;

  const selectedSlotEndTime = selectedSlot
    ? minutesToTime(timeToMinutes(selectedSlot) + totalDuration)
    : '';

  const totalMatchingServices = visibleCategories.reduce((count, cat) => {
    const matches = allServices.filter((svc) => {
      const inCat =
        svc.categoryId === cat.id ||
        svc.subCategoryId === cat.id ||
        (svc.additionalCategoryIds || []).includes(cat.id);
      if (!inCat) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        svc.name.toLowerCase().includes(q) ||
        formatSalonLabel(svc.name).toLowerCase().includes(q) ||
        (svc.description && svc.description.toLowerCase().includes(q))
      );
    });
    return count + matches.length;
  }, 0);

  return (
    <div className="min-h-screen bg-[#F6F5F2] text-[#111827] pb-28 lg:pb-16 selection:bg-[#111827] selection:text-white">
      {/* Top Minimal Architectural Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#111827]/[0.08]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              if (funnelStep !== 'services' && funnelStep !== 'confirmed') {
                goToStep('services');
              }
            }}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
          >
            {s.logo ? (
              <img
                src={s.logo}
                alt={salonName}
                className="w-9 h-9 object-contain rounded-lg bg-[#F6F5F2] border border-[#111827]/[0.08] p-0.5 shrink-0"
              />
            ) : (
              <div
                className="w-9 h-9 rounded-lg text-white font-bold text-xs tracking-wider flex items-center justify-center shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                {salonName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-[15px] tracking-tight text-[#111827] truncate">
                {salonName}
              </div>
              <div className="text-[11px] text-[#6B7280] flex items-center gap-1.5 truncate">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    openStatus.isOpen ? 'bg-emerald-600' : 'bg-stone-400'
                  }`}
                />
                <span className="truncate">{openStatus.detailLabel}</span>
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowHoursModal(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#111827]/[0.12] bg-white text-xs font-semibold text-[#111827] hover:bg-[#F6F5F2] transition cursor-pointer"
            >
              <Clock size={13} strokeWidth={1.75} className="shrink-0" />
              <span className="sm:hidden">Horaires</span>
              <span className="hidden sm:inline">Infos & Horaires</span>
            </button>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#111827]/[0.1] bg-white text-xs font-semibold text-[#111827] hover:bg-[#F6F5F2] transition"
              >
                <Navigation size={12} strokeWidth={1.75} />
                <span>Itinéraire</span>
              </a>
            )}
            {salonPhone && (
              <a
                href={`tel:${salonPhone}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] transition"
              >
                <Phone size={12} strokeWidth={1.75} />
                <span className="hidden sm:inline">{salonPhone}</span>
                <span className="sm:hidden">Appeler</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {!bookingData.bookingEnabled && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-950 px-4 py-2.5 text-center text-xs font-medium">
          La prise de rendez-vous en ligne est momentanément suspendue pour cet établissement.
        </div>
      )}

      {/* Editorial Venue Hero */}
      {funnelStep === 'services' && (
        <div className="bg-white border-b border-[#111827]/[0.08]">
          {bannerUrl && (
            <div className="max-w-6xl mx-auto sm:px-6 sm:pt-5">
              <div className="w-full h-44 sm:h-60 sm:rounded-2xl overflow-hidden bg-stone-900">
                <img src={bannerUrl} alt={salonName} className="w-full h-full object-cover" />
              </div>
            </div>
          )}
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
                  Réservation en ligne
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#111827]">
                  {salonName}
                </h1>
                {salonAddress && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] text-[#4B5563]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin size={13} strokeWidth={1.75} className="text-[#6B7280] shrink-0" />
                      <span>{formatSalonAddress(salonAddress)}</span>
                    </span>
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#111827] underline underline-offset-4 hover:text-black"
                      >
                        Voir sur la carte
                      </a>
                    )}
                  </div>
                )}
                {(s.storeDescription || s.clickCollectMessage) && (
                  <p className="text-xs sm:text-sm text-[#6B7280] max-w-2xl pt-1 leading-relaxed">
                    {s.storeDescription || s.clickCollectMessage}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6F5F2] font-medium text-[#111827]">
                  <Check size={13} strokeWidth={2} className="text-emerald-700" />
                  <span>Confirmation immédiate</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6F5F2] font-medium text-[#111827]">
                  <span>Paiement sur place</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Funnel Progress Bar (visible on steps 1–3) */}
      {funnelStep !== 'confirmed' && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5">
          <nav
            aria-label="Étapes de réservation"
            className="flex items-center gap-1.5 sm:gap-2.5 text-xs font-semibold overflow-x-auto hide-scrollbar"
          >
            <button
              type="button"
              onClick={() => goToStep('services')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg transition cursor-pointer shrink-0 ${
                funnelStep === 'services'
                  ? 'bg-[#111827] text-white'
                  : 'bg-white text-[#111827] border border-[#111827]/[0.08] hover:bg-stone-100'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                  funnelStep === 'services'
                    ? 'bg-white text-[#111827]'
                    : 'bg-[#111827] text-white'
                }`}
              >
                {funnelStep !== 'services' ? <Check size={10} strokeWidth={2.5} /> : '1'}
              </span>
              <span>Choix des prestations</span>
            </button>

            <ChevronRight size={13} className="text-stone-400 shrink-0" />

            <button
              type="button"
              disabled={selectedEntries.length === 0}
              onClick={() => {
                if (selectedEntries.length > 0) goToStep('schedule');
              }}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg transition shrink-0 ${
                funnelStep === 'schedule'
                  ? 'bg-[#111827] text-white cursor-pointer'
                  : selectedEntries.length > 0
                    ? 'bg-white text-[#111827] border border-[#111827]/[0.08] hover:bg-stone-100 cursor-pointer'
                    : 'text-stone-400 cursor-not-allowed'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                  funnelStep === 'schedule'
                    ? 'bg-white text-[#111827]'
                    : funnelStep === 'details'
                      ? 'bg-[#111827] text-white'
                      : 'bg-stone-200 text-stone-500'
                }`}
              >
                {funnelStep === 'details' ? <Check size={10} strokeWidth={2.5} /> : '2'}
              </span>
              <span>Date & heure</span>
            </button>

            <ChevronRight size={13} className="text-stone-400 shrink-0" />

            <button
              type="button"
              disabled={!selectedSlot || selectedEntries.length === 0}
              onClick={() => {
                if (selectedSlot && selectedEntries.length > 0) goToStep('details');
              }}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg transition shrink-0 ${
                funnelStep === 'details'
                  ? 'bg-[#111827] text-white cursor-pointer'
                  : selectedSlot && selectedEntries.length > 0
                    ? 'bg-white text-[#111827] border border-[#111827]/[0.08] hover:bg-stone-100 cursor-pointer'
                    : 'text-stone-400 cursor-not-allowed'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                  funnelStep === 'details'
                    ? 'bg-white text-[#111827]'
                    : 'bg-stone-200 text-stone-500'
                }`}
              >
                3
              </span>
              <span>Validation</span>
            </button>
          </nav>
        </div>
      )}

      {/* Main Content Grid */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5">
        {/* Returning Client Active Appointment Strip */}
        {funnelStep === 'services' &&
          savedAppointments.length > 0 &&
          savedAppointments[0].cancelToken && (
            <div className="mb-6 bg-white rounded-2xl border border-[#111827]/[0.1] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#111827] text-white flex items-center justify-center shrink-0">
                  <CalendarIcon size={17} strokeWidth={1.75} />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Votre prochain rendez-vous · {savedAppointments[0].bookingNumber}
                  </div>
                  <div className="text-sm font-bold text-[#111827] capitalize mt-0.5">
                    {formatFullFrenchDate(savedAppointments[0].date)} à{' '}
                    {savedAppointments[0].startTime}
                  </div>
                </div>
              </div>
              <Link
                href={`${salonBasePath}/rdv/${savedAppointments[0].cancelToken}`}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-[#111827]/[0.14] bg-white hover:bg-[#F6F5F2] text-[#111827] text-xs font-semibold transition shrink-0"
              >
                <span>Consulter ou annuler</span>
                <ExternalLink size={12} />
              </Link>
            </div>
          )}

        {funnelStep === 'confirmed' && confirmedAppt ? (
          /* ================= STEP 4 : CONFIRMED PASS ================= */
          <div className="max-w-xl mx-auto py-4">
            <div className="bg-white rounded-2xl border border-[#111827]/[0.1] overflow-hidden shadow-xs">
              <div className="p-6 sm:p-8 border-b border-[#111827]/[0.08] text-center">
                <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto mb-3.5">
                  <Check size={22} strokeWidth={2.25} />
                </div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-700">
                  Réservation confirmée
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-[#111827] tracking-tight mt-1">
                  À bientôt chez {salonName}
                </h2>
                <p className="text-xs text-[#6B7280] mt-1">
                  Référence : <span className="font-semibold text-[#111827]">{confirmedAppt.bookingNumber}</span>
                </p>
              </div>

              <div className="p-6 sm:p-8 space-y-5">
                <div className="bg-[#F6F5F2] rounded-xl p-4 space-y-3 text-xs sm:text-[13px]">
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6B7280]">Date</span>
                    <span className="font-semibold text-[#111827] capitalize text-right">
                      {formatFullFrenchDate(confirmedAppt.date)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6B7280]">Horaire</span>
                    <span className="font-semibold text-[#111827] tabular-nums">
                      {confirmedAppt.startTime} – {confirmedAppt.endTime} (
                      {formatDurationLabel(confirmedAppt.totalDurationMinutes)})
                    </span>
                  </div>
                  {showStaffStep && (
                    <div className="flex justify-between gap-4">
                      <span className="text-[#6B7280]">Praticien</span>
                      <span className="font-semibold text-[#111827]">{confirmedAppt.staffName}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6B7280]">Prestations</span>
                    <span className="font-semibold text-[#111827] text-right">
                      {confirmedAppt.serviceNames.join(', ')}
                    </span>
                  </div>
                  {salonAddress && (
                    <div className="flex justify-between gap-4 pt-2 border-t border-[#111827]/[0.08]">
                      <span className="text-[#6B7280]">Adresse</span>
                      <span className="font-medium text-[#111827] text-right">
                        {formatSalonAddress(salonAddress)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline gap-4 pt-2.5 border-t border-[#111827]/[0.08]">
                    <span className="font-semibold text-[#111827]">À régler sur place</span>
                    <span className="font-bold text-base text-[#111827] tabular-nums">
                      {formatPrice(confirmedAppt.totalPrice)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      downloadBeautyAppointmentIcs({
                        bookingNumber: confirmedAppt.bookingNumber,
                        salonName,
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
                    className="w-full py-3 px-4 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Download size={15} strokeWidth={1.75} />
                    <span>Ajouter à mon calendrier (Apple / Google / Outlook)</span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2.5 px-3 rounded-xl border border-[#111827]/[0.12] hover:bg-[#F6F5F2] text-xs font-semibold text-[#111827] flex items-center justify-center gap-1.5 transition"
                      >
                        <Navigation size={13} strokeWidth={1.75} />
                        <span>Itinéraire Google Maps</span>
                      </a>
                    )}
                    {confirmedAppt.cancelToken && (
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
                        className="py-2.5 px-3 rounded-xl border border-[#111827]/[0.12] hover:bg-[#F6F5F2] text-xs font-semibold text-[#111827] flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Copy size={13} strokeWidth={1.75} />
                        <span>{copiedLink ? 'Lien copié' : 'Copier le lien du RDV'}</span>
                      </button>
                    )}
                  </div>

                  {confirmedAppt.cancelToken && (
                    <Link
                      href={`${salonBasePath}/rdv/${confirmedAppt.cancelToken}`}
                      className="w-full py-2.5 px-3 rounded-xl border border-[#111827]/[0.12] hover:bg-[#F6F5F2] text-xs font-semibold text-[#111827] flex items-center justify-center gap-1.5 transition"
                    >
                      <span>Gérer ou annuler ce rendez-vous</span>
                      <ExternalLink size={13} />
                    </Link>
                  )}
                </div>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEntries([]);
                      setSelectedSlot('');
                      setNotes('');
                      setConfirmedAppt(null);
                      goToStep('services');
                    }}
                    className="text-xs font-semibold text-[#6B7280] hover:text-[#111827] underline underline-offset-4 cursor-pointer"
                  >
                    Effectuer une nouvelle réservation
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ================= 2-COLUMN DESKTOP SPLIT LAYOUT ================= */
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_350px] gap-6 items-start">
            {/* LEFT MAIN STAGE */}
            <div className="min-w-0 space-y-5">
              {funnelStep === 'services' && (
                /* ---------- STEP 1 : EDITORIAL SERVICE SELECTION ---------- */
                <>
                  {(hasMultipleCategories || showSearchBar) && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {hasMultipleCategories && (
                        <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar py-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedCategoryId('all')}
                            className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 border transition cursor-pointer ${
                              selectedCategoryId === 'all'
                                ? 'bg-[#111827] text-white border-[#111827]'
                                : 'bg-white text-[#4B5563] border-[#111827]/[0.1] hover:text-[#111827]'
                            }`}
                          >
                            Tout voir
                          </button>
                          {allCategories.map((cat) => {
                            const active = selectedCategoryId === cat.id;
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setSelectedCategoryId(cat.id)}
                                className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 border transition cursor-pointer ${
                                  active
                                    ? 'bg-[#111827] text-white border-[#111827]'
                                    : 'bg-white text-[#4B5563] border-[#111827]/[0.1] hover:text-[#111827]'
                                }`}
                              >
                                {formatSalonLabel(cat.name)}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {showSearchBar && (
                        <div className={`relative ${hasMultipleCategories ? 'sm:w-64 shrink-0' : 'w-full'}`}>
                          <Search
                            size={15}
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
                          />
                          <input
                            type="text"
                            placeholder="Rechercher une prestation..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-8 py-2 bg-white border border-[#111827]/[0.1] rounded-xl text-xs sm:text-[13px] focus:outline-none focus:border-[#111827] transition"
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              aria-label="Effacer la recherche"
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#111827] cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {totalMatchingServices === 0 ? (
                    <div className="bg-white rounded-2xl border border-[#111827]/[0.08] p-10 text-center">
                      <p className="text-sm font-semibold text-[#111827]">
                        Aucune prestation ne correspond à votre recherche.
                      </p>
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="mt-3 text-xs font-semibold text-[#111827] underline underline-offset-4 cursor-pointer"
                        >
                          Réinitialiser la recherche
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {visibleCategories.map((cat) => {
                        const catServices = allServices.filter((svc) => {
                          const inCat =
                            svc.categoryId === cat.id ||
                            svc.subCategoryId === cat.id ||
                            (svc.additionalCategoryIds || []).includes(cat.id);
                          if (!inCat) return false;
                          if (!searchQuery.trim()) return true;
                          const q = searchQuery.toLowerCase();
                          return (
                            svc.name.toLowerCase().includes(q) ||
                            formatSalonLabel(svc.name).toLowerCase().includes(q) ||
                            (svc.description && svc.description.toLowerCase().includes(q))
                          );
                        });
                        if (catServices.length === 0) return null;

                        return (
                          <section
                            key={cat.id}
                            className="bg-white rounded-2xl border border-[#111827]/[0.08] overflow-hidden"
                          >
                            <div className="px-5 py-4 border-b border-[#111827]/[0.06] flex items-center justify-between bg-[#FAF9F7]">
                              <h2 className="font-bold text-sm sm:text-[15px] tracking-tight text-[#111827]">
                                {formatSalonLabel(cat.name)}
                              </h2>
                              <span className="text-[11px] font-medium text-[#6B7280]">
                                {catServices.length} prestation{catServices.length > 1 ? 's' : ''}
                              </span>
                            </div>

                            <div className="divide-y divide-[#111827]/[0.06]">
                              {catServices.map((service) => {
                                const selectedEntry = selectedEntries.find(
                                  (e) => e.service.id === service.id
                                );
                                const isSelected = Boolean(selectedEntry);
                                const displayDuration = selectedEntry
                                  ? selectedEntry.unitDurationMinutes
                                  : service.durationMinutes || 30;
                                const displayPrice = selectedEntry
                                  ? selectedEntry.unitPrice
                                  : service.price;

                                return (
                                  <div
                                    key={service.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => handleServiceToggle(service)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        handleServiceToggle(service);
                                      }
                                    }}
                                    className={`group relative px-5 py-4 flex items-center justify-between gap-4 transition select-none ${
                                      bookingData.bookingEnabled
                                        ? 'cursor-pointer'
                                        : 'opacity-60 cursor-not-allowed'
                                    } ${
                                      isSelected
                                        ? 'bg-[#F6F5F2]/80'
                                        : 'hover:bg-[#FAF9F7]'
                                    }`}
                                  >
                                    {isSelected && (
                                      <span
                                        className="absolute left-0 top-0 bottom-0 w-1"
                                        style={{ backgroundColor: accentColor }}
                                      />
                                    )}

                                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                      {service.image && s.ccShowImages !== false && (
                                        <img
                                          src={service.image}
                                          alt={formatSalonLabel(service.name)}
                                          className="w-12 h-12 rounded-xl object-cover bg-[#F6F5F2] border border-[#111827]/[0.06] shrink-0"
                                        />
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <h3 className="font-semibold text-sm sm:text-[15px] text-[#111827] leading-snug">
                                            {formatSalonLabel(service.name)}
                                          </h3>
                                          {service.badge && (
                                            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#F6F5F2] text-[#4B5563]">
                                              {service.badge}
                                            </span>
                                          )}
                                        </div>

                                        {service.description && s.ccShowDescriptions !== false && (
                                          <p className="text-xs text-[#6B7280] mt-0.5 line-clamp-2 leading-relaxed">
                                            {service.description}
                                          </p>
                                        )}

                                        <div className="flex items-center gap-2 mt-1 text-xs text-[#6B7280]">
                                          <span>{formatDurationLabel(displayDuration)}</span>
                                          {selectedEntry && selectedEntry.selectedOptions.length > 0 && (
                                            <>
                                              <span>·</span>
                                              <span className="font-medium text-[#111827] truncate">
                                                {selectedEntry.selectedOptions
                                                  .map((o) => formatSalonLabel(o.name))
                                                  .join(', ')}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                                      <span className="font-bold text-sm sm:text-[15px] text-[#111827] tabular-nums">
                                        {formatPrice(displayPrice)}
                                      </span>

                                      <span
                                        className={`inline-flex items-center justify-center gap-1.5 min-w-[88px] px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                                          isSelected
                                            ? 'bg-[#111827] text-white'
                                            : 'bg-white text-[#111827] border border-[#111827]/[0.15] group-hover:bg-[#111827] group-hover:text-white group-hover:border-[#111827]'
                                        }`}
                                      >
                                        {isSelected ? (
                                          <>
                                            <Check size={13} strokeWidth={2.25} />
                                            <span>Choisi</span>
                                          </>
                                        ) : (
                                          <span>Choisir</span>
                                        )}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </section>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {funnelStep === 'schedule' && (
                /* ---------- STEP 2 : PRACTITIONER + DATE & TIME SLOTS ---------- */
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep('services')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
                    >
                      <ArrowLeft size={14} />
                      <span>Modifier ou ajouter une prestation</span>
                    </button>
                  </div>

                  {formError && (
                    <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs font-medium flex items-start gap-2.5">
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      <span>{formError}</span>
                    </div>
                  )}

                  {/* Inline Practitioner Selector (only if salon configured staff) */}
                  {showStaffStep && (
                    <section className="bg-white rounded-2xl border border-[#111827]/[0.08] p-5 space-y-3.5">
                      <div>
                        <h2 className="font-bold text-sm sm:text-[15px] text-[#111827]">
                          Avec qui souhaitez-vous réserver ?
                        </h2>
                      </div>
                      <div className="flex items-center gap-2.5 overflow-x-auto hide-scrollbar pb-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStaffId('any');
                            setSelectedSlot('');
                          }}
                          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left shrink-0 transition cursor-pointer ${
                            selectedStaffId === 'any'
                              ? 'border-[#111827] bg-[#111827] text-white'
                              : 'border-[#111827]/[0.1] bg-white hover:bg-[#FAF9F7] text-[#111827]'
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                              selectedStaffId === 'any'
                                ? 'bg-white/15 text-white'
                                : 'bg-[#F6F5F2] text-[#111827]'
                            }`}
                          >
                            <Users size={15} strokeWidth={1.75} />
                          </div>
                          <div>
                            <div className="text-xs font-semibold">Sans préférence</div>
                            <div
                              className={`text-[11px] ${
                                selectedStaffId === 'any' ? 'text-white/75' : 'text-[#6B7280]'
                              }`}
                            >
                              Maximum de disponibilités
                            </div>
                          </div>
                        </button>

                        {(bookingData.staff || []).map((m: BookingStaff) => {
                          const qualified = isStaffQualified(m, selectedEntries);
                          const active = selectedStaffId === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={!qualified}
                              onClick={() => {
                                setSelectedStaffId(m.id);
                                setSelectedSlot('');
                              }}
                              className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left shrink-0 transition ${
                                !qualified
                                  ? 'border-gray-100 opacity-40 cursor-not-allowed'
                                  : active
                                    ? 'border-[#111827] bg-[#111827] text-white cursor-pointer'
                                    : 'border-[#111827]/[0.1] bg-white hover:bg-[#FAF9F7] text-[#111827] cursor-pointer'
                              }`}
                            >
                              <div
                                className="w-8 h-8 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0"
                                style={{ backgroundColor: m.color || '#374151' }}
                              >
                                {m.initials}
                              </div>
                              <div>
                                <div className="text-xs font-semibold">{m.name}</div>
                                {m.role && (
                                  <div
                                    className={`text-[11px] ${
                                      active ? 'text-white/75' : 'text-[#6B7280]'
                                    }`}
                                  >
                                    {m.role}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Calendar & Grouped Slots */}
                  <section className="bg-white rounded-2xl border border-[#111827]/[0.08] p-3.5 sm:p-6 space-y-5 sm:space-y-6">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3.5">
                        <div className="min-w-0">
                          <h2 className="font-bold text-sm sm:text-base text-[#111827] capitalize truncate">
                            {formatMonthRangeTitle(visible7Days)}
                          </h2>
                          <p className="text-xs text-[#6B7280] mt-0.5">
                            Choisissez un jour puis un horaire
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={weekOffset <= 0}
                            onClick={() => setWeekOffset((w) => Math.max(0, w - 1))}
                            aria-label="Semaine précédente"
                            className="w-8 h-8 rounded-lg border border-[#111827]/[0.12] flex items-center justify-center hover:bg-[#F6F5F2] disabled:opacity-30 transition cursor-pointer"
                          >
                            <ChevronLeft size={15} />
                          </button>
                          <button
                            type="button"
                            disabled={(weekOffset + 1) * 7 >= all60Days.length}
                            onClick={() => setWeekOffset((w) => w + 1)}
                            aria-label="Semaine suivante"
                            className="w-8 h-8 rounded-lg border border-[#111827]/[0.12] flex items-center justify-center hover:bg-[#F6F5F2] disabled:opacity-30 transition cursor-pointer"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-7 gap-1 sm:gap-2">
                        {visible7Days.map((dStr) => {
                          const active = dStr === selectedDate;
                          const isOpen = Boolean(
                            bookingData.weeklySchedule?.[getDayKeyForDate(dStr)]?.isOpen
                          );
                          const parts = formatDayPillParts(dStr, todayStr);
                          return (
                            <button
                              key={dStr}
                              type="button"
                              disabled={!isOpen}
                              onClick={() => {
                                setSelectedDate(dStr);
                                setSelectedSlot('');
                              }}
                              className={`flex flex-col items-center py-2 sm:py-2.5 px-0.5 sm:px-1 rounded-xl border text-center min-w-0 transition ${
                                active
                                  ? 'bg-[#111827] border-[#111827] text-white cursor-pointer'
                                  : isOpen
                                    ? 'bg-white border-[#111827]/[0.1] hover:border-[#111827] text-[#111827] cursor-pointer'
                                    : 'bg-[#FAF9F7] text-stone-300 border-transparent cursor-not-allowed'
                              }`}
                            >
                              <span
                                className={`text-[10px] uppercase font-semibold truncate max-w-full ${
                                  active ? 'text-white/80' : isOpen ? 'text-[#6B7280]' : 'text-stone-300'
                                }`}
                              >
                                {parts.relativeTag || parts.dow}
                              </span>
                              <span className="text-sm sm:text-base font-bold tabular-nums leading-tight my-0.5">
                                {parts.dayNum}
                              </span>
                              <span
                                className={`text-[10px] truncate max-w-full ${
                                  active ? 'text-white/75' : isOpen ? 'text-[#6B7280]' : 'text-stone-300'
                                }`}
                              >
                                {isOpen ? (
                                  parts.monthShort
                                ) : (
                                  <>
                                    <span className="sm:hidden">—</span>
                                    <span className="hidden sm:inline">Fermé</span>
                                  </>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#111827]/[0.06]">
                      <div className="flex items-center justify-between mb-4">
                        <span className="text-xs font-semibold text-[#111827] capitalize">
                          {formatFullFrenchDate(selectedDate)}
                        </span>
                        {!isLoadingSlots && liveSlots.length > 0 && (
                          <span className="text-[11px] font-medium text-[#6B7280]">
                            {liveSlots.length} créneau{liveSlots.length > 1 ? 'x' : ''} disponible
                            {liveSlots.length > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>

                      {isLoadingSlots || isFindingNextDay ? (
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                          {Array.from({ length: 10 }).map((_, i) => (
                            <div
                              key={i}
                              className="h-11 rounded-xl bg-[#F6F5F2] animate-pulse"
                            />
                          ))}
                        </div>
                      ) : liveSlots.length === 0 ? (
                        <div className="p-8 text-center bg-[#FAF9F7] rounded-xl border border-[#111827]/[0.06] space-y-3">
                          <p className="text-sm font-semibold text-[#111827]">
                            Aucun créneau disponible à cette date
                          </p>
                          <p className="text-xs text-[#6B7280]">
                            Tous les horaires de cette journée sont complets ou passés.
                          </p>
                          <button
                            type="button"
                            onClick={() => jumpToNextAvailableDay(selectedDate)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] transition cursor-pointer"
                          >
                            <span>Aller au prochain jour disponible</span>
                            <ArrowRight size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-5">
                          {groupedSlots.map((group) => (
                            <div key={group.key} className="space-y-2.5">
                              <div className="flex items-center justify-between">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                                  {group.label}
                                </h3>
                              </div>
                              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                                {group.slots.map((sl) => {
                                  const active = selectedSlot === sl.time;
                                  return (
                                    <button
                                      key={sl.time}
                                      type="button"
                                      onClick={() => handleSelectTimeSlot(sl.time)}
                                      className={`h-11 rounded-xl text-[13px] font-semibold tabular-nums border transition cursor-pointer ${
                                        active
                                          ? 'bg-[#111827] border-[#111827] text-white'
                                          : 'bg-white border-[#111827]/[0.12] text-[#111827] hover:border-[#111827] hover:bg-[#111827] hover:text-white'
                                      }`}
                                    >
                                      {sl.time}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {funnelStep === 'details' && (
                /* ---------- STEP 3 : CLIENT DETAILS & 1-TAP VALIDATION ---------- */
                <div className="space-y-5">
                  <button
                    type="button"
                    onClick={() => goToStep('schedule')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
                  >
                    <ArrowLeft size={14} />
                    <span>Changer de date ou d’horaire</span>
                  </button>

                  {/* Selected Date/Time Strip */}
                  <div className="bg-white rounded-2xl border border-[#111827]/[0.1] p-4 sm:p-5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-[#111827] text-white flex items-center justify-center shrink-0">
                        <CalendarIcon size={17} strokeWidth={1.75} />
                      </div>
                      <div>
                        <div className="text-xs sm:text-sm font-bold text-[#111827] capitalize">
                          {formatFullFrenchDate(selectedDate)}
                        </div>
                        <div className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                          {selectedSlot} – {selectedSlotEndTime} ({formatDurationLabel(totalDuration)})
                          {selectedStaffObj ? ` · avec ${selectedStaffObj.name}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => goToStep('schedule')}
                      className="px-3 py-1.5 rounded-lg border border-[#111827]/[0.12] text-xs font-semibold text-[#111827] hover:bg-[#F6F5F2] transition shrink-0 cursor-pointer"
                    >
                      Modifier
                    </button>
                  </div>

                  <form
                    onSubmit={handleConfirmBooking}
                    className="bg-white rounded-2xl border border-[#111827]/[0.08] p-5 sm:p-6 space-y-4"
                  >
                    <div>
                      <h2 className="font-bold text-base text-[#111827]">Vos coordonnées</h2>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Ces informations permettent au salon d’enregistrer votre venue.
                      </p>
                    </div>

                    {formError && (
                      <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs font-medium flex items-start gap-2.5">
                        <AlertCircle size={15} className="shrink-0 mt-0.5" />
                        <span>{formError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                          Prénom *
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="given-name"
                          placeholder="Votre prénom"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl border border-[#111827]/[0.14] text-sm focus:outline-none focus:border-[#111827] transition"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                          Nom *
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="family-name"
                          placeholder="Votre nom"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl border border-[#111827]/[0.14] text-sm focus:outline-none focus:border-[#111827] transition"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                          Téléphone mobile *
                        </label>
                        <input
                          type="tel"
                          required
                          inputMode="tel"
                          autoComplete="tel"
                          placeholder="06 12 34 56 78"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl border border-[#111827]/[0.14] text-sm focus:outline-none focus:border-[#111827] transition"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                          Email <span className="font-normal text-[#9CA3AF]">(facultatif)</span>
                        </label>
                        <input
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          placeholder="nom@exemple.fr"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl border border-[#111827]/[0.14] text-sm focus:outline-none focus:border-[#111827] transition"
                        />
                      </div>
                    </div>

                    {s.ccOrderNotesEnabled !== false && (
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                          Note pour le salon{' '}
                          <span className="font-normal text-[#9CA3AF]">(facultatif)</span>
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Précision utile pour votre prestation..."
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          className="w-full p-3.5 rounded-xl border border-[#111827]/[0.14] text-sm focus:outline-none focus:border-[#111827] transition"
                        />
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-[#F6F5F2] flex items-center justify-between gap-3 text-xs">
                      <span className="text-[#4B5563]">
                        Règlement sur place au salon · Aucun paiement en ligne
                      </span>
                      <span className="font-bold text-sm text-[#111827] tabular-nums shrink-0">
                        {formatPrice(totalPrice)}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full h-12 rounded-xl bg-[#111827] hover:bg-[#1F2937] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <span>
                        {isSubmitting
                          ? 'Confirmation en cours...'
                          : 'Confirmer mon rendez-vous'}
                      </span>
                      {!isSubmitting && <Check size={16} strokeWidth={2.25} />}
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* RIGHT STICKY SIDEBAR (Desktop Recap + Salon Practical Info) */}
            <aside className="hidden lg:block sticky top-20 space-y-4">
              {/* Live Booking Summary Card */}
              <div className="bg-white rounded-2xl border border-[#111827]/[0.08] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111827]/[0.06] flex items-center justify-between">
                  <h2 className="font-bold text-sm text-[#111827]">Votre rendez-vous</h2>
                  {selectedEntries.length > 0 && (
                    <span className="text-xs font-medium text-[#6B7280] tabular-nums">
                      {formatDurationLabel(totalDuration)}
                    </span>
                  )}
                </div>

                {selectedEntries.length === 0 ? (
                  <div className="p-6 text-center space-y-2">
                    <div className="w-10 h-10 rounded-xl bg-[#F6F5F2] text-[#6B7280] flex items-center justify-center mx-auto">
                      <Scissors size={17} strokeWidth={1.75} />
                    </div>
                    <p className="text-xs text-[#6B7280] leading-relaxed">
                      Sélectionnez une ou plusieurs prestations pour consulter les horaires
                      disponibles.
                    </p>
                  </div>
                ) : (
                  <div className="p-5 space-y-4">
                    <div className="space-y-3">
                      {selectedEntries.map((entry) => (
                        <div
                          key={entry.uid}
                          className="flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#111827] leading-snug">
                              {formatSalonLabel(entry.service.name)}
                            </div>
                            <div className="text-[11px] text-[#6B7280] mt-0.5">
                              {formatDurationLabel(entry.unitDurationMinutes)}
                              {entry.selectedOptions.length > 0 &&
                                ` · ${entry.selectedOptions
                                  .map((o) => formatSalonLabel(o.name))
                                  .join(', ')}`}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold text-[#111827] tabular-nums">
                              {formatPrice(entry.unitPrice)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = selectedEntries.filter((x) => x.uid !== entry.uid);
                                setSelectedEntries(next);
                                setSelectedSlot('');
                                if (next.length === 0) setFunnelStep('services');
                              }}
                              aria-label="Retirer cette prestation"
                              className="text-stone-400 hover:text-red-600 transition cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {funnelStep !== 'services' && (
                      <button
                        type="button"
                        onClick={() => goToStep('services')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
                      >
                        <Plus size={13} />
                        <span>Ajouter une autre prestation</span>
                      </button>
                    )}

                    {selectedSlot && (funnelStep === 'schedule' || funnelStep === 'details') && (
                      <div className="pt-3 border-t border-[#111827]/[0.06] text-xs space-y-1">
                        <div className="text-[#6B7280]">Créneau sélectionné</div>
                        <div className="font-semibold text-[#111827] capitalize">
                          {formatShortFrenchDate(selectedDate)} · {selectedSlot} –{' '}
                          {selectedSlotEndTime}
                        </div>
                      </div>
                    )}

                    <div className="pt-3 border-t border-[#111827]/[0.08] flex items-baseline justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[#111827]">Total sur place</div>
                        <div className="text-[11px] text-[#6B7280]">Règlement au salon</div>
                      </div>
                      <span className="font-bold text-lg text-[#111827] tabular-nums">
                        {formatPrice(totalPrice)}
                      </span>
                    </div>

                    {funnelStep === 'services' && bookingData.bookingEnabled && (
                      <button
                        type="button"
                        onClick={() => goToStep('schedule')}
                        className="w-full h-11 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <span>Choisir la date & l’heure</span>
                        <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Practical Salon Information & Full Weekly Hours */}
              <div className="bg-white rounded-2xl border border-[#111827]/[0.08] p-5 space-y-4">
                <h3 className="font-bold text-xs uppercase tracking-wider text-[#6B7280]">
                  Informations & horaires
                </h3>

                {salonAddress && (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-medium text-[#111827] leading-relaxed">
                      {formatSalonAddress(salonAddress)}
                    </div>
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#111827] underline underline-offset-4"
                      >
                        <span>Ouvrir l’itinéraire</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-[#111827]/[0.06] space-y-1.5 text-xs">
                  {DAY_KEYS.map((day) => {
                    const conf = bookingData.weeklySchedule?.[day];
                    const open = conf?.isOpen && conf.ranges?.length > 0;
                    const isToday = getParisNow().dayKey === day;
                    return (
                      <div
                        key={day}
                        className={`flex justify-between gap-2 py-0.5 ${
                          isToday ? 'font-bold text-[#111827]' : 'text-[#6B7280]'
                        }`}
                      >
                        <span>{DAY_LABELS[day]}</span>
                        <span className="tabular-nums text-right">
                          {open
                            ? conf.ranges.map((r: TimeRange) => `${r.start} – ${r.end}`).join(' / ')
                            : 'Fermé'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Sticky Bottom Dock (Step 1) */}
      {funnelStep === 'services' &&
        selectedEntries.length > 0 &&
        bookingData.bookingEnabled && (
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#111827]/[0.1] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.06)]">
            <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-[#6B7280]">
                  {selectedEntries.length} prestation{selectedEntries.length > 1 ? 's' : ''} ·{' '}
                  {formatDurationLabel(totalDuration)}
                </div>
                <div className="text-base font-bold text-[#111827] tabular-nums">
                  {formatPrice(totalPrice)}{' '}
                  <span className="text-[11px] font-normal text-[#6B7280]">sur place</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => goToStep('schedule')}
                className="inline-flex items-center gap-2 px-5 h-11 rounded-xl bg-[#111827] text-white text-xs sm:text-sm font-semibold active:scale-[0.98] transition cursor-pointer"
              >
                <span>Choisir l’horaire</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        )}

      {/* Service Options Modal */}
      {optionModalService && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setOptionModalService(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl max-h-[82dvh] flex flex-col border border-[#111827]/[0.1] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 flex justify-between items-start gap-3 border-b border-[#111827]/[0.08] shrink-0">
              <div className="min-w-0">
                <h3 className="font-bold text-base text-[#111827] truncate">
                  {formatSalonLabel(optionModalService.name)}
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Personnalisez votre prestation
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setOptionModalService(null)}
                className="w-8 h-8 rounded-lg bg-[#F6F5F2] text-[#4B5563] hover:text-[#111827] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
              {optionModalError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                  {optionModalError}
                </div>
              )}
              {(optionModalService.modifiers || []).map((grp) => {
                const chosen = draftOptionsByGroup[grp.id] || [];
                return (
                  <div key={grp.id} className="space-y-2">
                    <div className="flex justify-between gap-2 text-xs font-semibold text-[#4B5563]">
                      <span>{formatSalonLabel(grp.name)}</span>
                      <span className="shrink-0">{grp.isRequired ? 'Requis' : 'Optionnel'}</span>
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
                                  [grp.id]:
                                    cur.includes(opt.id) && !grp.isRequired ? [] : [opt.id],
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
                          className={`w-full p-3.5 rounded-xl border flex justify-between items-center gap-3 text-left text-xs font-semibold transition cursor-pointer ${
                            checked
                              ? 'border-[#111827] bg-[#F6F5F2] text-[#111827]'
                              : 'border-[#111827]/[0.1] text-[#374151] hover:border-[#111827]/[0.3]'
                          }`}
                        >
                          <span className="min-w-0">{formatSalonLabel(opt.name)}</span>
                          <span className="tabular-nums text-[#6B7280] shrink-0">
                            {opt.durationMinutes ? `+${opt.durationMinutes} min · ` : ''}
                            {opt.price > 0 ? `+${formatPrice(opt.price)}` : 'Inclus'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            <div className="px-5 py-3.5 border-t border-[#111827]/[0.08] bg-white shrink-0">
              <button
                type="button"
                onClick={confirmOptionModalSelection}
                className="w-full h-11 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs sm:text-sm font-semibold cursor-pointer transition"
              >
                Valider la sélection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Viewport-Safe Infos & Hours Modal */}
      {showHoursModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Horaires d'ouverture"
          className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowHoursModal(false)}
        >
          <div
            className="bg-white w-full max-w-[390px] sm:max-w-md rounded-2xl max-h-[82dvh] flex flex-col border border-[#111827]/[0.1] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 flex justify-between items-start gap-3 border-b border-[#111827]/[0.08] shrink-0">
              <div className="min-w-0">
                <h3 className="font-bold text-base text-[#111827] truncate">
                  Horaires & informations
                </h3>
                <div className="flex items-center gap-1.5 text-xs text-[#6B7280] mt-0.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      openStatus.isOpen ? 'bg-emerald-600' : 'bg-stone-400'
                    }`}
                  />
                  <span className="truncate">{openStatus.detailLabel}</span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setShowHoursModal(false)}
                className="w-8 h-8 rounded-lg bg-[#F6F5F2] text-[#4B5563] hover:text-[#111827] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
              {(salonAddress || salonPhone) && (
                <div className="p-3.5 rounded-xl bg-[#F6F5F2] space-y-2.5 text-xs">
                  {salonAddress && (
                    <div className="flex items-start gap-2 text-[#111827]">
                      <MapPin size={14} strokeWidth={1.75} className="text-[#6B7280] shrink-0 mt-0.5" />
                      <span className="font-medium leading-relaxed">
                        {formatSalonAddress(salonAddress)}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#111827]/[0.1] font-semibold text-[#111827]"
                      >
                        <Navigation size={12} strokeWidth={1.75} />
                        <span>Itinéraire</span>
                      </a>
                    )}
                    {salonPhone && (
                      <a
                        href={`tel:${salonPhone}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#111827]/[0.1] font-semibold text-[#111827]"
                      >
                        <Phone size={12} strokeWidth={1.75} />
                        <span>{salonPhone}</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1 text-xs sm:text-[13px]">
                {DAY_KEYS.map((day) => {
                  const conf = bookingData.weeklySchedule?.[day];
                  const open = Boolean(conf?.isOpen && conf.ranges?.length > 0);
                  const isToday = getParisNow().dayKey === day;
                  return (
                    <div
                      key={day}
                      className={`flex items-start justify-between gap-3 px-3 py-2 rounded-xl ${
                        isToday
                          ? 'bg-[#F6F5F2] font-bold text-[#111827]'
                          : 'text-[#4B5563]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span>{DAY_LABELS[day]}</span>
                        {isToday && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#111827] text-white">
                            Auj.
                          </span>
                        )}
                      </span>
                      <div className="tabular-nums text-right flex flex-col items-end">
                        {open ? (
                          conf.ranges.map((r: TimeRange, idx: number) => (
                            <span key={idx}>
                              {r.start} – {r.end}
                            </span>
                          ))
                        ) : (
                          <span className="text-[#9CA3AF]">Fermé</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#111827]/[0.08] bg-white shrink-0">
              <button
                type="button"
                onClick={() => setShowHoursModal(false)}
                className="w-full h-10 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
