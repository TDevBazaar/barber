/**
 * 3N1K Barber — Frontend público conectado a la API Multi-Tenant (.NET 10)
 * Soporta citas sin cuenta (invitado) y cuentas opcionales de clientes para
 * autocompletar datos, participar en campañas (rankings Top 3 / misiones) y referidos.
 */

(() => {
  'use strict';

  const CONFIG = window.APP_CONFIG;
  const API = window.PlatformAPI;
  const TENANT_KEY_PART = CONFIG.TENANT_SLUG || 'default';
  const CUSTOMER_TOKEN_KEY = `bp_customer_jwt_${TENANT_KEY_PART}`;
  const CUSTOMER_CACHE_KEY = `bp_customer_cache_${TENANT_KEY_PART}`;
  const CUSTOMER_COOKIE_NAME = `bp_cj_${TENANT_KEY_PART.replace(/[^a-z0-9_]/gi, '_')}`;
  const CUSTOMER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 365 días (renovación deslizante automática)
  const ACTIVE_BOOKING_KEY = `bp_active_booking_${TENANT_KEY_PART}`;
  const PUSH_SUB_KEY = `bp_push_sub_${TENANT_KEY_PART}`;

  function readCookieValue(name) {
    try {
      const pairs = document.cookie ? document.cookie.split('; ') : [];
      const prefix = `${name}=`;
      for (const pair of pairs) {
        if (pair.startsWith(prefix)) {
          return decodeURIComponent(pair.slice(prefix.length));
        }
      }
    } catch {}
    return '';
  }

  function writePersistentCookie(name, value, maxAgeSec) {
    try {
      const secure = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSec}; SameSite=Lax${secure}`;
    } catch {}
  }

  function readStoredCustomerToken() {
    let token = '';
    try {
      token = localStorage.getItem(CUSTOMER_TOKEN_KEY) || '';
    } catch {}
    if (!token) {
      token = readCookieValue(CUSTOMER_COOKIE_NAME);
      if (token) {
        try { localStorage.setItem(CUSTOMER_TOKEN_KEY, token); } catch {}
      }
    }
    return token;
  }

  function persistCustomerToken(token) {
    if (!token) return;
    try { localStorage.setItem(CUSTOMER_TOKEN_KEY, token); } catch {}
    writePersistentCookie(CUSTOMER_COOKIE_NAME, token, CUSTOMER_COOKIE_MAX_AGE);
    try { navigator.storage?.persist?.().catch(() => {}); } catch {}
  }

  function saveCachedCustomerSnapshot(customer, bookings, coupons) {
    if (!customer) return;
    try {
      localStorage.setItem(CUSTOMER_CACHE_KEY, JSON.stringify({
        customer,
        bookings: bookings || [],
        coupons: coupons || [],
        savedAt: Date.now(),
      }));
    } catch {}
  }

  function loadCachedCustomerSnapshot() {
    try {
      const raw = localStorage.getItem(CUSTOMER_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.customer ? parsed : null;
    } catch {
      return null;
    }
  }

  function clearStoredCustomerSession() {
    try { localStorage.removeItem(CUSTOMER_TOKEN_KEY); } catch {}
    try { localStorage.removeItem(CUSTOMER_CACHE_KEY); } catch {}
    writePersistentCookie(CUSTOMER_COOKIE_NAME, '', 0);
  }

  const MONTHS_ES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  const DAYS_LONG_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const MONTHS_SHORT_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const STATUS_LABELS = {
    pending: 'Pendiente',
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
  };

  const today = stripTime(new Date());

  const state = {
    business: null,
    services: [],
    staff: [],
    campaigns: [],
    busyByStaffAndDate: {},
    closedDates: new Set(),
    closedDatesByStaff: {},

    customerToken: readStoredCustomerToken(),
    customer: null,
    customerBookings: [],
    customerCoupons: [],
    lastSessionSyncAt: 0,
    couponPromo: null,
    activeQrCoupon: null,
    pendingEnrollCampaignId: null,
    activeBooking: null,
    toastTimer: null,

    isLoading: true,
    isSubmitting: false,

    selectedServiceId: null,
    selectedExtraIds: new Set(),
    selectedStaffId: null,
    selectedDate: null,
    viewYear: today.getFullYear(),
    viewMonth: today.getMonth(),
    selectedTime: '',
    clientName: '',
    clientPhone: '',
    clientNotes: '',
    pendingReferralCode: '',
    handledUrlRef: false,

    wizardStepKey: 'service',
    wizardAdvanceTimer: null,
    summaryHighlightTimer: null,
    quickEditField: null,
    quickViewYear: today.getFullYear(),
    quickViewMonth: today.getMonth(),

    swRegistration: null,
    pushBusy: false,
    pushSubscribedCode: '',
    pushEndpoint: '',
    lastModalBooking: null,
  };

  const el = {
    header: document.getElementById('siteHeader'),
    menuToggle: document.getElementById('menuToggle'),
    mobileDrawer: document.getElementById('mobileDrawer'),
    navCampaignsLink: document.getElementById('navCampaignsLink'),
    mobileCampaignsLink: document.getElementById('mobileCampaignsLink'),
    customerAccountBtn: document.getElementById('customerAccountBtn'),
    customerAccountDot: document.getElementById('customerAccountDot'),
    customerAccountLabel: document.getElementById('customerAccountLabel'),
    mobileCustomerBtn: document.getElementById('mobileCustomerBtn'),
    mobileCustomerLabel: document.getElementById('mobileCustomerLabel'),
    headerBookCtaLabel: document.getElementById('headerBookCtaLabel'),
    heroBookCtaLabel: document.getElementById('heroBookCtaLabel'),
    activeBookingPanel: document.getElementById('activeBookingPanel'),
    activeBookingCode: document.getElementById('activeBookingCode'),
    activeBookingStatus: document.getElementById('activeBookingStatus'),
    activeBookingLockNote: document.getElementById('activeBookingLockNote'),
    activeBookingDetails: document.getElementById('activeBookingDetails'),
    activeBookingWaBtn: document.getElementById('activeBookingWaBtn'),
    activeBookingReceiptBtn: document.getElementById('activeBookingReceiptBtn'),
    activeCancelBookingBtn: document.getElementById('activeCancelBookingBtn'),
    cancelBookingModal: document.getElementById('cancelBookingModal'),
    closeCancelModalBtn: document.getElementById('closeCancelModalBtn'),
    cancelBookingSummary: document.getElementById('cancelBookingSummary'),
    cancelSameDayBanner: document.getElementById('cancelSameDayBanner'),
    cancelBookingForm: document.getElementById('cancelBookingForm'),
    cancelPhoneField: document.getElementById('cancelPhoneField'),
    cancelPhoneInput: document.getElementById('cancelPhoneInput'),
    cancelReasonInput: document.getElementById('cancelReasonInput'),
    cancelBookingError: document.getElementById('cancelBookingError'),
    cancelKeepBtn: document.getElementById('cancelKeepBtn'),
    confirmCancelBookingBtn: document.getElementById('confirmCancelBookingBtn'),
    activePushBox: document.getElementById('activePushBox'),
    activePushStatus: document.getElementById('activePushStatus'),
    activePushHint: document.getElementById('activePushHint'),
    activePushEnableBtn: document.getElementById('activePushEnableBtn'),
    activePushTestBtn: document.getElementById('activePushTestBtn'),
    activePushDisableBtn: document.getElementById('activePushDisableBtn'),
    activeCalendarBtn: document.getElementById('activeCalendarBtn'),
    modalPushBox: document.getElementById('modalPushBox'),
    modalPushStatus: document.getElementById('modalPushStatus'),
    modalPushEnableBtn: document.getElementById('modalPushEnableBtn'),
    modalCalendarBtn: document.getElementById('modalCalendarBtn'),
    bookingLayout: document.getElementById('bookingLayout'),
    siteToast: document.getElementById('siteToast'),

    servicesGrid: document.getElementById('servicesGrid'),
    extraServicesContainer: document.getElementById('extraServicesContainer'),
    campaignsSection: document.getElementById('campanas'),
    campaignsGrid: document.getElementById('campaignsGrid'),
    campaignsAuthCta: document.getElementById('campaignsAuthCta'),

    bookingServiceGrid: document.getElementById('bookingServiceGrid'),
    addonExtrasList: document.getElementById('addonExtrasList'),
    staffBookingBlock: document.getElementById('staffBookingBlock'),
    staffStepTitle: document.getElementById('staffStepTitle'),
    bookingStaffGrid: document.getElementById('bookingStaffGrid'),
    stepNumStaff: document.getElementById('stepNumStaff'),
    stepNumDate: document.getElementById('stepNumDate'),
    stepNumTime: document.getElementById('stepNumTime'),
    stepNumClient: document.getElementById('stepNumClient'),
    wizardStepper: document.getElementById('wizardStepper'),
    wizardProgressFill: document.getElementById('wizardProgressFill'),
    wizardStage: document.getElementById('wizardStage'),
    wizardTimeHint: document.getElementById('wizardTimeHint'),
    wizardReadyDesc: document.getElementById('wizardReadyDesc'),
    wizardReadyChecklist: document.getElementById('wizardReadyChecklist'),
    wizardScrollSummaryBtn: document.getElementById('wizardScrollSummaryBtn'),
    wizardNav: document.getElementById('wizardNav'),
    wizardPrevBtn: document.getElementById('wizardPrevBtn'),
    wizardNavStatus: document.getElementById('wizardNavStatus'),
    wizardNextBtn: document.getElementById('wizardNextBtn'),
    wizardNextLabel: document.getElementById('wizardNextLabel'),
    quickDates: document.getElementById('quickDates'),
    calPrevBtn: document.getElementById('calPrevBtn'),
    calNextBtn: document.getElementById('calNextBtn'),
    calMonthLabel: document.getElementById('calMonthLabel'),
    calendarDays: document.getElementById('calendarDays'),
    timeSlotsContainer: document.getElementById('timeSlotsContainer'),
    bookingForm: document.getElementById('bookingForm'),
    bookingAlert: document.getElementById('bookingAlert'),
    bookingAccountBar: document.getElementById('bookingAccountBar'),
    bookingAccountCopy: document.getElementById('bookingAccountCopy'),
    bookingAccountActionBtn: document.getElementById('bookingAccountActionBtn'),
    confirmBookingBtn: document.getElementById('confirmBookingBtn'),
    clientName: document.getElementById('clientName'),
    clientPhone: document.getElementById('clientPhone'),
    clientNotes: document.getElementById('clientNotes'),
    clientNameError: document.getElementById('clientNameError'),
    clientPhoneError: document.getElementById('clientPhoneError'),
    summaryColumn: document.getElementById('summaryColumn'),
    summaryTicket: document.getElementById('summaryTicket'),
    ticketProgressBadge: document.getElementById('ticketProgressBadge'),
    summaryServiceCell: document.getElementById('summaryServiceCell'),
    summaryServiceNoteRow: document.getElementById('summaryServiceNoteRow'),
    summaryServiceNote: document.getElementById('summaryServiceNote'),
    summaryExtrasRow: document.getElementById('summaryExtrasRow'),
    summaryExtrasCell: document.getElementById('summaryExtrasCell'),
    summaryStaffRow: document.getElementById('summaryStaffRow'),
    summaryStaffLabel: document.getElementById('summaryStaffLabel'),
    summaryStaffCell: document.getElementById('summaryStaffCell'),
    summaryDateCell: document.getElementById('summaryDateCell'),
    summaryTimeCell: document.getElementById('summaryTimeCell'),
    summaryDurationRow: document.getElementById('summaryDurationRow'),
    summaryDuration: document.getElementById('summaryDuration'),
    summaryClientCell: document.getElementById('summaryClientCell'),
    summaryNotesRow: document.getElementById('summaryNotesRow'),
    summaryNotesCell: document.getElementById('summaryNotesCell'),
    summaryTotal: document.getElementById('summaryTotal'),
    copyAddressBtn: document.getElementById('copyAddressBtn'),
    copyAddressLabel: document.getElementById('copyAddressLabel'),

    quickEditModal: document.getElementById('quickEditModal'),
    closeQuickEditBtn: document.getElementById('closeQuickEditBtn'),
    quickEditEyebrow: document.getElementById('quickEditEyebrow'),
    quickEditTitle: document.getElementById('quickEditTitle'),
    quickEditDesc: document.getElementById('quickEditDesc'),
    quickEditBody: document.getElementById('quickEditBody'),

    bookingModal: document.getElementById('bookingModal'),
    modalBookingCode: document.getElementById('modalBookingCode'),
    modalSummaryContent: document.getElementById('modalSummaryContent'),
    modalWhatsappBtn: document.getElementById('modalWhatsappBtn'),
    closeModalBtn: document.getElementById('closeModalBtn'),
    modalOkBtn: document.getElementById('modalOkBtn'),

    customerAuthModal: document.getElementById('customerAuthModal'),
    closeAuthModalBtn: document.getElementById('closeAuthModalBtn'),
    customerLoginForm: document.getElementById('customerLoginForm'),
    custLoginEmail: document.getElementById('custLoginEmail'),
    custLoginPassword: document.getElementById('custLoginPassword'),
    custLoginError: document.getElementById('custLoginError'),
    custLoginSubmitBtn: document.getElementById('custLoginSubmitBtn'),
    customerRegisterForm: document.getElementById('customerRegisterForm'),
    custRegName: document.getElementById('custRegName'),
    custRegEmail: document.getElementById('custRegEmail'),
    custRegPhone: document.getElementById('custRegPhone'),
    custRegPassword: document.getElementById('custRegPassword'),
    custRegReferralCode: document.getElementById('custRegReferralCode'),
    custRegReferralHint: document.getElementById('custRegReferralHint'),
    custRegReferralAppliedBanner: document.getElementById('custRegReferralAppliedBanner'),
    custRegReferralAppliedText: document.getElementById('custRegReferralAppliedText'),
    custRegError: document.getElementById('custRegError'),
    custRegSubmitBtn: document.getElementById('custRegSubmitBtn'),

    customerProfileModal: document.getElementById('customerProfileModal'),
    closeProfileModalBtn: document.getElementById('closeProfileModalBtn'),
    profileModalTitle: document.getElementById('profileModalTitle'),
    profileContactLine: document.getElementById('profileContactLine'),
    customerLogoutBtn: document.getElementById('customerLogoutBtn'),
    profileLoyaltySection: document.getElementById('profileLoyaltySection'),
    profileLoyaltySlot: document.getElementById('profileLoyaltySlot'),
    profileReferralCode: document.getElementById('profileReferralCode'),
    profileReferralHint: document.getElementById('profileReferralHint'),
    copyRefCodeBtn: document.getElementById('copyRefCodeBtn'),
    shareRefWaBtn: document.getElementById('shareRefWaBtn'),
    profileCouponsCount: document.getElementById('profileCouponsCount'),
    profileCouponsList: document.getElementById('profileCouponsList'),
    profileCampaignsSection: document.getElementById('profileCampaignsSection'),
    profileCampaignsList: document.getElementById('profileCampaignsList'),
    profileBookingsList: document.getElementById('profileBookingsList'),

    couponQrModal: document.getElementById('couponQrModal'),
    closeCouponQrBtn: document.getElementById('closeCouponQrBtn'),
    couponQrDiscount: document.getElementById('couponQrDiscount'),
    couponQrTitle: document.getElementById('couponQrTitle'),
    couponQrDesc: document.getElementById('couponQrDesc'),
    couponQrCanvasWrap: document.getElementById('couponQrCanvasWrap'),
    couponQrCode: document.getElementById('couponQrCode'),
    copyCouponCodeBtn: document.getElementById('copyCouponCodeBtn'),
    couponQrMeta: document.getElementById('couponQrMeta'),
    couponQrDoneBtn: document.getElementById('couponQrDoneBtn'),

    footerYear: document.getElementById('footerYear'),
  };

  /* =========================================================================
     UTILIDADES
  ========================================================================= */
  function stripTime(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function isSameDay(a, b) {
    if (!a || !b) return false;
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function addDays(base, days) {
    const next = new Date(base);
    next.setDate(next.getDate() + days);
    return next;
  }

  function formatDateDisplay(date) {
    return `${DAYS_LONG_ES[date.getDay()]}, ${String(date.getDate()).padStart(2, '0')} ${MONTHS_SHORT_ES[date.getMonth()]}`;
  }

  function formatIsoShort(iso) {
    const d = API.parseIsoDate(iso);
    return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT_ES[d.getMonth()]}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openModalEl(modalEl) {
    if (!modalEl) return;
    modalEl.classList.add('is-open');
    modalEl.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModalEl(modalEl) {
    if (!modalEl) return;
    modalEl.classList.remove('is-open');
    modalEl.setAttribute('aria-hidden', 'true');
    const anyStillOpen = Boolean(document.querySelector('.modal-backdrop.is-open'));
    if (!anyStillOpen) {
      document.body.style.overflow = '';
    }
  }

  function showBookingAlert(message) {
    if (!el.bookingAlert) return;
    if (!message) {
      el.bookingAlert.hidden = true;
      el.bookingAlert.textContent = '';
      return;
    }
    el.bookingAlert.textContent = message;
    el.bookingAlert.hidden = false;
  }

  function getSelectedService() {
    if (!state.selectedServiceId) return null;
    return state.services.find((s) => s.id === state.selectedServiceId) || null;
  }

  function getSelectedExtras() {
    const service = getSelectedService();
    if (!service || !service.allowExtraAddons) return [];
    return state.services.filter((s) => s.isExtra && s.id !== service.id && state.selectedExtraIds.has(s.id));
  }

  function getActiveCandidateStaff() {
    if (state.staff.length === 0) return [];
    if (state.staff.length === 1) return [state.staff[0]];
    if (!state.selectedStaffId || state.selectedStaffId === 'ANY') return state.staff;
    const found = state.staff.find((s) => s.id === state.selectedStaffId);
    return found ? [found] : state.staff;
  }

  function getMaxDate() {
    return addDays(today, (state.business && state.business.maxDaysAhead) || 30);
  }

  function getAllPossibleSlotsForDate(dateObj) {
    if (!dateObj || !state.business) return [];
    const dow = dateObj.getDay();
    const slotSet = new Set();
    getActiveCandidateStaff().forEach((st) => {
      if (!(st.workDays || []).includes(dow)) return;
      API.generateSlots(st, state.business.slotIntervalMinutes).forEach((t) => slotSet.add(t));
    });
    return Array.from(slotSet).sort();
  }

  function isSlotAvailableForStaff(staffMember, isoDate, time24) {
    if (!state.business) return false;
    const dateObj = API.parseIsoDate(isoDate);
    if (!(staffMember.workDays || []).includes(dateObj.getDay())) return false;
    if (state.closedDates.has(isoDate)) return false;
    if ((state.closedDatesByStaff[staffMember.id] || []).includes(isoDate)) return false;
    if (!API.generateSlots(staffMember, state.business.slotIntervalMinutes).includes(time24)) return false;
    if (API.isSlotTooSoonToday(isoDate, time24, state.business.minNoticeMinutes)) return false;
    const busy = (state.busyByStaffAndDate[staffMember.id] && state.busyByStaffAndDate[staffMember.id][isoDate]) || [];
    return !busy.includes(time24);
  }

  function isSlotAvailable(isoDate, time24) {
    return getActiveCandidateStaff().some((st) => isSlotAvailableForStaff(st, isoDate, time24));
  }

  function isDateSelectable(dateObj) {
    if (!dateObj || !state.business) return false;
    const clean = stripTime(dateObj);
    if (clean < today || clean > getMaxDate()) return false;
    const iso = API.toIsoDate(clean);
    if (state.closedDates.has(iso)) return false;
    const dow = clean.getDay();
    return getActiveCandidateStaff().some((st) => {
      const closed = state.closedDatesByStaff[st.id] || [];
      return (st.workDays || []).includes(dow) && !closed.includes(iso);
    });
  }

  function getAvailableSlotsForDate(dateObj) {
    if (!dateObj || !isDateSelectable(dateObj)) return [];
    const iso = API.toIsoDate(dateObj);
    return getAllPossibleSlotsForDate(dateObj).filter((t) => isSlotAvailable(iso, t));
  }

  function findFirstAvailableDate(startFrom = today) {
    const maxDays = (state.business && state.business.maxDaysAhead) || 30;
    for (let i = 0; i <= maxDays; i++) {
      const candidate = addDays(startFrom, i);
      if (getAvailableSlotsForDate(candidate).length > 0) return candidate;
    }
    return startFrom;
  }

  /* =========================================================================
     SESIÓN DE CLIENTE PERSISTENTE EN MÓVIL (RENOVACIÓN DESLIZANTE 365 DÍAS)
     Solo se cierra cuando el cliente toca "Cerrar sesión" (o si el servidor
     devuelve explícitamente 401). Nunca se borra por fallos de red/offline.
  ========================================================================= */
  function hydrateCustomerFromCacheIfNeeded() {
    if (!state.customerToken || state.customer) return;
    const cached = loadCachedCustomerSnapshot();
    if (!cached) return;
    state.customer = cached.customer;
    state.customerBookings = cached.bookings || [];
    state.customerCoupons = cached.coupons || [];
    applyCustomerAutofill();
  }

  function applyCustomerMePayload(me) {
    if (!me || !me.customer) return;
    state.customer = me.customer;
    state.customerBookings = me.bookings || [];
    state.customerCoupons = me.coupons || [];
    if (me.campaigns) state.campaigns = me.campaigns;
    if (me.refreshedToken) {
      state.customerToken = me.refreshedToken;
      persistCustomerToken(me.refreshedToken);
    }
    state.lastSessionSyncAt = Date.now();
    saveCachedCustomerSnapshot(state.customer, state.customerBookings, state.customerCoupons);
  }

  async function syncCustomerSession() {
    if (!state.customerToken) {
      state.customer = null;
      state.customerBookings = [];
      state.customerCoupons = [];
      updateCustomerUi();
      return;
    }

    // Mostrar al instante la sesión guardada en el celular mientras sincroniza en segundo plano
    hydrateCustomerFromCacheIfNeeded();

    try {
      const me = await API.customerMe(state.customerToken);
      applyCustomerMePayload(me);
      applyCustomerAutofill();

      // Si el cliente tiene cuenta con una cita vigente (aunque haya reservado en otro dispositivo), bloquear aquí también
      const todayIso = API.toIsoDate(new Date());
      const activeFromAccount = state.customerBookings.find(
        (b) => b.status !== 'cancelled' && b.date >= todayIso
      );
      if (activeFromAccount) {
        saveActiveBooking({
          ...activeFromAccount,
          clientName: state.customer.fullName,
          clientPhone: state.customer.phone,
        });
      }
    } catch (err) {
      // SOLO cerrar sesión si el servidor rechaza explícitamente el token (401).
      // Si es fallo de red, sin señal, timeout o reinicio temporal del servidor, mantener la sesión intacta en el celular.
      if (err && err.status === 401) {
        state.customerToken = '';
        state.customer = null;
        state.customerBookings = [];
        state.customerCoupons = [];
        clearStoredCustomerSession();
      }
    }

    updateCustomerUi();
    renderActiveBookingState();
    renderCampaignsSection();
  }

  /* =========================================================================
     GESTIÓN DE CITA ACTIVA EN EL CLIENTE (BLOQUEO HASTA QUE PASE EL DÍA)
  ========================================================================= */
  function showSiteToast(message) {
    if (!el.siteToast) return;
    el.siteToast.textContent = message;
    el.siteToast.classList.add('is-visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.siteToast.classList.remove('is-visible');
    }, 4200);
  }

  function isBookingStillLocked(booking) {
    if (!booking || !booking.date || booking.status === 'cancelled') return false;
    const todayIso = API.toIsoDate(new Date());
    return booking.date >= todayIso;
  }

  function loadSavedActiveBooking() {
    try {
      const raw = localStorage.getItem(ACTIVE_BOOKING_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!isBookingStillLocked(parsed)) {
        localStorage.removeItem(ACTIVE_BOOKING_KEY);
        return null;
      }
      return parsed;
    } catch {
      localStorage.removeItem(ACTIVE_BOOKING_KEY);
      return null;
    }
  }

  function saveActiveBooking(booking) {
    if (!isBookingStillLocked(booking)) {
      clearActiveBooking();
      return;
    }
    state.activeBooking = booking;
    try {
      localStorage.setItem(ACTIVE_BOOKING_KEY, JSON.stringify(booking));
    } catch {}
    renderActiveBookingState();
  }

  function clearActiveBooking() {
    state.activeBooking = null;
    try {
      localStorage.removeItem(ACTIVE_BOOKING_KEY);
    } catch {}
    renderActiveBookingState();
    el.bookingLayout?.querySelectorAll('.reveal').forEach((n) => n.classList.add('is-visible'));
  }

  async function verifySavedActiveBookingWithApi() {
    if (!state.activeBooking || !state.activeBooking.code) return;
    if (!isBookingStillLocked(state.activeBooking)) {
      clearActiveBooking();
      return;
    }
    try {
      const live = await API.getPublicBookingStatus(CONFIG.TENANT_SLUG, state.activeBooking.code);
      if (!live || !live.exists || live.status === 'cancelled' || live.date < API.toIsoDate(new Date())) {
        clearActiveBooking();
        return;
      }
      saveActiveBooking({
        ...state.activeBooking,
        status: live.status,
        date: live.date,
        startTime: live.startTime,
        serviceName: live.serviceName || state.activeBooking.serviceName,
        staffName: live.staffName || state.activeBooking.staffName,
        totalPrice: live.totalPrice ?? state.activeBooking.totalPrice,
        currency: live.currency || state.activeBooking.currency,
      });
    } catch (err) {
      if (err && err.status === 404) {
        clearActiveBooking();
      }
    }
  }

  function buildBookingWhatsAppUrl(booking) {
    const datePretty = formatDateDisplay(API.parseIsoDate(booking.date));
    const timePretty = API.formatTime12h(booking.startTime);
    const bizName = (state.business && state.business.name) || '3N1K Barber';
    const staffLabel = (state.business && state.business.staffLabelSingular) || 'Barbero';
    const waNum = API.cleanPhoneForWhatsApp(
      (state.business && (state.business.whatsappNumber || state.business.phone)) || '5358883314'
    );
    const waText = [
      `Hola ${bizName}, acabo de reservar mi cita:`,
      `• Código: #${booking.code}`,
      `• Servicio: ${booking.serviceName} (${API.formatMoney(booking.totalPrice, booking.currency || 'CUP')})`,
      state.staff.length >= 2 && booking.staffName ? `• ${staffLabel}: ${booking.staffName}` : null,
      `• Día: ${datePretty}`,
      `• Hora: ${timePretty}`,
      booking.clientName ? `• Nombre: ${booking.clientName}` : null,
      booking.notes ? `• Notas: ${booking.notes}` : null,
    ].filter(Boolean).join('\n');
    return `https://wa.me/${waNum}?text=${encodeURIComponent(waText)}`;
  }

  function renderActiveBookingState() {
    const active = isBookingStillLocked(state.activeBooking) ? state.activeBooking : null;
    if (!active && state.activeBooking) {
      state.activeBooking = null;
      try { localStorage.removeItem(ACTIVE_BOOKING_KEY); } catch {}
    }

    const locked = Boolean(active);
    if (el.activeBookingPanel) el.activeBookingPanel.hidden = !locked;
    if (el.bookingLayout) el.bookingLayout.hidden = locked;
    if (el.headerBookCtaLabel) el.headerBookCtaLabel.textContent = locked ? 'Ver mi cita' : 'Pedir cita';
    if (el.heroBookCtaLabel) el.heroBookCtaLabel.textContent = locked ? 'Ver mi cita agendada' : 'Reservar mi cita';

    if (!locked) return;

    const datePretty = formatDateDisplay(API.parseIsoDate(active.date));
    const timePretty = API.formatTime12h(active.startTime);
    const statusText = (STATUS_LABELS[active.status] || active.status || 'Pendiente').toUpperCase();
    const staffLabel = (state.business && state.business.staffLabelSingular) || 'Barbero';

    if (el.activeBookingCode) el.activeBookingCode.textContent = `#${active.code}`;
    if (el.activeBookingStatus) {
      el.activeBookingStatus.textContent = statusText;
      el.activeBookingStatus.classList.toggle('is-confirmed', active.status === 'confirmed' || active.status === 'completed');
    }
    if (el.activeBookingLockNote) {
      el.activeBookingLockNote.innerHTML = `Tu cita está guardada para el <strong>${escapeHtml(datePretty)}</strong>. Podrás sacar una nueva cita una vez que pase ese día (o si el negocio la cancela).`;
    }

    const cells = [
      ['Servicio', active.serviceName],
      ['Día', datePretty],
      ['Hora', timePretty],
      ...(state.staff.length >= 2 && active.staffName ? [[staffLabel, active.staffName]] : []),
      ['Total estimado', API.formatMoney(active.totalPrice, active.currency || 'CUP'), true],
      ['Cliente', active.clientName || 'Registrado'],
    ];

    if (el.activeBookingDetails) {
      el.activeBookingDetails.innerHTML = cells.map(([label, val, isAccent]) => `
        <div class="active-detail-cell">
          <span class="active-detail-label">${escapeHtml(label)}</span>
          <span class="active-detail-value ${isAccent ? 'accent mono' : ''}">${escapeHtml(val)}</span>
        </div>
      `).join('');
    }

    if (el.activeBookingWaBtn) {
      el.activeBookingWaBtn.href = buildBookingWhatsAppUrl(active);
    }

    syncPushStatusUi();
  }

  /* =========================================================================
     NOTIFICACIONES PUSH MÓVIL (1 DÍA, 2H Y 30 MIN ANTES) + CALENDARIO (.ICS)
  ========================================================================= */
  function loadSavedPushMeta() {
    try {
      const raw = localStorage.getItem(PUSH_SUB_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      state.pushSubscribedCode = parsed.bookingCode || '';
      state.pushEndpoint = parsed.endpoint || '';
    } catch {}
  }

  function savePushMeta(bookingCode, endpoint) {
    state.pushSubscribedCode = bookingCode || '';
    state.pushEndpoint = endpoint || '';
    try {
      if (bookingCode && endpoint) {
        localStorage.setItem(PUSH_SUB_KEY, JSON.stringify({ bookingCode, endpoint }));
      } else {
        localStorage.removeItem(PUSH_SUB_KEY);
      }
    } catch {}
  }

  function isIosDevice() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isStandalonePwa() {
    return window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
  }

  function isPushSupported() {
    return Boolean(window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function registerPushServiceWorker() {
    if (!window.isSecureContext || !('serviceWorker' in navigator)) return null;
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      state.swRegistration = reg;
      if ('PushManager' in window && reg.pushManager) {
        const existingSub = await reg.pushManager.getSubscription();
        if (existingSub && state.pushSubscribedCode && existingSub.endpoint === state.pushEndpoint) {
          syncPushStatusUi();
        } else if (!existingSub && state.pushSubscribedCode) {
          savePushMeta('', '');
          syncPushStatusUi();
        }
      }
      return reg;
    } catch {
      return null;
    }
  }

  function isPushEnabledForBooking(booking) {
    if (!booking || !booking.code) return false;
    return Boolean(
      state.pushSubscribedCode &&
      state.pushEndpoint &&
      state.pushSubscribedCode.toUpperCase() === String(booking.code).toUpperCase() &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    );
  }

  function syncPushStatusUi() {
    const booking = state.activeBooking || state.lastModalBooking;
    const enabled = isPushEnabledForBooking(booking);
    const iosNeedInstall = isIosDevice() && !isStandalonePwa();
    const denied = typeof Notification !== 'undefined' && Notification.permission === 'denied';
    const supported = isPushSupported();

    // 1. Caja en tarjeta de cita activa (#activeBookingPanel)
    if (el.activePushBox) {
      el.activePushBox.classList.toggle('is-enabled', enabled);
      if (el.activePushStatus) {
        if (enabled) {
          el.activePushStatus.textContent = '✓ Recordatorios push activos en este móvil: te avisaremos 1 día, 2 horas y 30 minutos antes.';
        } else if (iosNeedInstall) {
          el.activePushStatus.textContent = 'En iPhone, instala la app en tu pantalla de inicio para recibir notificaciones push o guarda los avisos en tu Calendario.';
        } else if (denied) {
          el.activePushStatus.textContent = 'Las notificaciones están bloqueadas en este navegador. Habilítalas en Ajustes o usa Guardar en Calendario.';
        } else if (!supported) {
          el.activePushStatus.textContent = 'Este navegador no soporta Web Push directo. Usa Guardar en Calendario para tener los 3 avisos en tu móvil.';
        } else {
          el.activePushStatus.textContent = 'Activa las notificaciones push para que tu móvil te avise automáticamente 1 día, 2 horas y 30 min antes.';
        }
      }

      if (el.activePushHint) {
        if (iosNeedInstall && !enabled) {
          el.activePushHint.hidden = false;
          el.activePushHint.textContent = 'Cómo activar en iPhone: pulsa el botón Compartir (↑) → "Añadir a pantalla de inicio" → abre 3N1K Barber desde el ícono.';
        } else {
          el.activePushHint.hidden = true;
        }
      }

      if (el.activePushEnableBtn) {
        el.activePushEnableBtn.hidden = enabled || !supported || iosNeedInstall;
        el.activePushEnableBtn.disabled = state.pushBusy;
        const lbl = el.activePushEnableBtn.querySelector('span');
        if (lbl) lbl.textContent = state.pushBusy ? 'Activando…' : '🔔 Activar avisos en el móvil';
      }
      if (el.activePushTestBtn) {
        el.activePushTestBtn.hidden = !enabled;
        el.activePushTestBtn.disabled = state.pushBusy;
      }
      if (el.activePushDisableBtn) {
        el.activePushDisableBtn.hidden = !enabled;
        el.activePushDisableBtn.disabled = state.pushBusy;
      }
    }

    // 2. Caja rápida en el modal de confirmación (#bookingModal)
    if (el.modalPushBox) {
      el.modalPushBox.classList.toggle('is-enabled', enabled);
      if (el.modalPushStatus) {
        if (enabled) {
          el.modalPushStatus.textContent = '✓ ¡Avisos activados! Recibirás notificaciones en tu móvil 1 día, 2h y 30 min antes.';
        } else if (iosNeedInstall) {
          el.modalPushStatus.textContent = 'En iPhone: añade la web a tu pantalla de inicio para push, o descarga el evento con 3 alarmas para tu Calendario.';
        } else if (denied) {
          el.modalPushStatus.textContent = 'Notificaciones bloqueadas en el navegador. Puedes añadir las 3 alarmas directo a tu Calendario.';
        } else {
          el.modalPushStatus.textContent = 'Activa las notificaciones push para recibir avisos automáticos 1 día, 2 horas y 30 min antes.';
        }
      }
      if (el.modalPushEnableBtn) {
        el.modalPushEnableBtn.hidden = !supported || iosNeedInstall;
        el.modalPushEnableBtn.disabled = state.pushBusy || enabled;
        const lbl = el.modalPushEnableBtn.querySelector('span');
        if (lbl) {
          lbl.textContent = enabled
            ? '✓ Avisos push activos'
            : (state.pushBusy ? 'Activando…' : '🔔 Activar avisos push');
        }
      }
    }
  }

  async function enableMobilePushReminders(booking) {
    if (!booking || !booking.code || state.pushBusy) return;
    if (isIosDevice() && !isStandalonePwa()) {
      showSiteToast('En iPhone: pulsa Compartir → Añadir a pantalla de inicio para activar push.');
      syncPushStatusUi();
      return;
    }
    if (!isPushSupported()) {
      showSiteToast('Tu navegador no soporta Web Push; usa Guardar en Calendario (.ics).');
      syncPushStatusUi();
      return;
    }

    state.pushBusy = true;
    syncPushStatusUi();

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showSiteToast('Permiso de notificaciones denegado. Puedes usar el botón de Calendario.');
        return;
      }

      const reg = state.swRegistration || (await registerPushServiceWorker()) || (await navigator.serviceWorker.ready);
      if (!reg || !reg.pushManager) {
        throw new Error('El Service Worker aún no está listo. Recarga la página e inténtalo de nuevo.');
      }

      const { publicKey } = await API.getPushVapidKey(CONFIG.TENANT_SLUG);
      if (!publicKey) throw new Error('No se pudo obtener la clave VAPID del servidor.');

      const appServerKey = urlBase64ToUint8Array(publicKey);
      let sub = await reg.pushManager.getSubscription();
      try {
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey,
          });
        }
      } catch {
        // Si existía una suscripción previa con otra clave, renovarla limpiamente
        if (sub) await sub.unsubscribe().catch(() => {});
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
      }

      const jsonSub = sub.toJSON();
      const endpoint = sub.endpoint;
      const p256dh = jsonSub && jsonSub.keys ? jsonSub.keys.p256dh : '';
      const auth = jsonSub && jsonSub.keys ? jsonSub.keys.auth : '';
      if (!endpoint || !p256dh || !auth) {
        throw new Error('No se pudieron leer las credenciales de suscripción push del dispositivo.');
      }

      await API.subscribePush(CONFIG.TENANT_SLUG, {
        bookingCode: booking.code,
        endpoint,
        p256dh,
        auth,
        sendWelcome: true,
      });

      savePushMeta(booking.code, endpoint);
      showSiteToast('🔔 ¡Recordatorios activados! Te avisaremos 1 día, 2h y 30 min antes.');
    } catch (err) {
      showSiteToast(err.message || 'No se pudieron activar las notificaciones push.');
    } finally {
      state.pushBusy = false;
      syncPushStatusUi();
    }
  }

  async function sendTestPushReminder(booking) {
    if (!booking || !booking.code || !state.pushEndpoint || state.pushBusy) return;
    state.pushBusy = true;
    syncPushStatusUi();
    try {
      await API.sendTestPush(CONFIG.TENANT_SLUG, {
        bookingCode: booking.code,
        endpoint: state.pushEndpoint,
      });
      showSiteToast('✓ Notificación de prueba enviada a tu móvil.');
    } catch (err) {
      showSiteToast(err.message || 'No se pudo enviar el aviso de prueba.');
    } finally {
      state.pushBusy = false;
      syncPushStatusUi();
    }
  }

  async function disableMobilePushReminders(booking) {
    if (!booking || !booking.code || state.pushBusy) return;
    state.pushBusy = true;
    syncPushStatusUi();
    try {
      if (state.pushEndpoint) {
        await API.unsubscribePush(CONFIG.TENANT_SLUG, {
          bookingCode: booking.code,
          endpoint: state.pushEndpoint,
        }).catch(() => {});
      }
      savePushMeta('', '');
      showSiteToast('Recordatorios push desactivados en este dispositivo.');
    } finally {
      state.pushBusy = false;
      syncPushStatusUi();
    }
  }

  function downloadBookingCalendarIcs(booking) {
    if (!booking || !booking.date || !booking.startTime) return;
    const bizName = (state.business && state.business.name) || '3N1K Barber';
    const fullAddress = state.business
      ? [state.business.address, state.business.addressDetails].filter(Boolean).join(', ')
      : 'Rodríguez #73, Apartamento 5, Santo Suárez';

    const [y, m, d] = booking.date.split('-').map(Number);
    const [hh, mm] = booking.startTime.split(':').map(Number);
    const startDt = new Date(y, m - 1, d, hh, mm, 0);
    const duration = Number(booking.durationMinutes) || 45;
    const endDt = new Date(startDt.getTime() + duration * 60000);

    const fmtLocal = (dt) =>
      `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}${String(dt.getMinutes()).padStart(2, '0')}00`;
    const fmtUtc = (dt) =>
      `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}T${String(dt.getUTCHours()).padStart(2, '0')}${String(dt.getUTCMinutes()).padStart(2, '0')}${String(dt.getUTCSeconds()).padStart(2, '0')}Z`;
    const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

    const icsLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//3N1K Barber//Booking Reminder//ES',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${booking.code}@3n1kbarber`,
      `DTSTAMP:${fmtUtc(new Date())}`,
      `DTSTART:${fmtLocal(startDt)}`,
      `DTEND:${fmtLocal(endDt)}`,
      `SUMMARY:${escIcs(`Cita ${bizName}: ${booking.serviceName}`)}`,
      `LOCATION:${escIcs(fullAddress)}`,
      `DESCRIPTION:${escIcs(`Código: #${booking.code} · Servicio: ${booking.serviceName}`)}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escIcs(`Recordatorio: mañana tienes cita en ${bizName} (#${booking.code})`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER:-PT2H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escIcs(`Tu cita en ${bizName} es en 2 horas (#${booking.code})`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER:-PT30M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escIcs(`Tu cita en ${bizName} es en 30 minutos (#${booking.code})`)}`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cita-${booking.code}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showSiteToast('📅 Calendario descargado con alarmas 1 día, 2h y 30 min antes.');
  }

  function applyCustomerAutofill() {
    if (!state.customer) return;
    if (!state.clientName.trim()) {
      state.clientName = state.customer.fullName;
      el.clientName.value = state.customer.fullName;
    }
    if (!state.clientPhone.trim()) {
      state.clientPhone = state.customer.phone;
      el.clientPhone.value = state.customer.phone;
    }
    renderSummary();
    renderWizardUi();
  }

  function updateCustomerUi() {
    const loggedIn = Boolean(state.customer);
    const firstName = loggedIn ? state.customer.fullName.split(' ')[0] : '';
    const activeCoupons = (state.customerCoupons || []).filter((c) => c.status === 'active').length;

    if (el.customerAccountDot) el.customerAccountDot.hidden = !loggedIn;
    if (el.customerAccountLabel) {
      el.customerAccountLabel.textContent = loggedIn
        ? (activeCoupons > 0 ? `${firstName} · ${activeCoupons} 🎟` : firstName)
        : 'Mi cuenta';
    }
    if (el.mobileCustomerLabel) {
      el.mobileCustomerLabel.textContent = loggedIn
        ? (activeCoupons > 0 ? `Mi cuenta (${firstName} · ${activeCoupons} cupones)` : `Mi cuenta (${firstName})`)
        : 'Mi cuenta / Cupones';
    }
    if (el.campaignsAuthCta) el.campaignsAuthCta.hidden = loggedIn;

    if (el.custRegReferralHint) {
      const promo = state.couponPromo;
      if (promo && promo.referralCouponsEnabled) {
        el.custRegReferralHint.textContent = `Exclusivo al crear tu cuenta nueva (sin cuenta ni citas previas): tú recibes ${promo.referredDiscountPercent}% OFF al instante y tu amigo recibe ${promo.referrerDiscountPercent}% OFF cuando completes tu primera cita.`;
      } else {
        el.custRegReferralHint.textContent = 'Exclusivo para clientes nuevos al crear su cuenta (sin cuenta ni citas previas).';
      }
    }

    if (el.custRegReferralAppliedBanner) {
      const showRefBanner = Boolean(!loggedIn && state.pendingReferralCode);
      el.custRegReferralAppliedBanner.hidden = !showRefBanner;
      if (showRefBanner && el.custRegReferralAppliedText) {
        const promo = state.couponPromo;
        const pctCopy = promo && promo.referralCouponsEnabled
          ? `y recibe ${promo.referredDiscountPercent}% OFF automático en tu bolsa`
          : 'para activar tu invitación';
        el.custRegReferralAppliedText.textContent = `Código ${state.pendingReferralCode} aplicado. Crea tu cuenta nueva ${pctCopy}.`;
      }
    }

    if (el.bookingAccountBar) {
      el.bookingAccountBar.classList.toggle('is-logged-in', loggedIn);
      if (loggedIn) {
        el.bookingAccountCopy.innerHTML = `Sesión activa como <strong>${escapeHtml(state.customer.fullName)}</strong> · Esta cita sumará a tus campañas activas.`;
        el.bookingAccountActionBtn.textContent = 'Ver mi cuenta';
      } else {
        el.bookingAccountCopy.textContent = 'Puedes reservar sin cuenta. Inicia sesión si quieres autocompletar tus datos y participar en campañas.';
        el.bookingAccountActionBtn.textContent = 'Iniciar sesión →';
      }
    }
  }

  function buildReferralShareUrl(code) {
    return `${window.location.origin}${window.location.pathname}?ref=${encodeURIComponent(code)}`;
  }

  function clearUrlReferralParam() {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('ref')) {
        url.searchParams.delete('ref');
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
      }
    } catch {}
  }

  function renderProfileLoyaltyCard(c) {
    const bizName = (state.business && state.business.name) || '3N1K BARBER';
    const midPct = Math.max(1, Math.min(100, Number(c.midMilestonePercent) || 20));
    const midValidityDays = typeof c.midMilestoneValidityDays === 'number' ? c.midMilestoneValidityDays : 30;
    const midValidityTag = midValidityDays > 0 ? ` · ${midValidityDays}d` : '';
    const me = c.me || null;
    const totalScore = me ? Math.max(0, Math.floor(Number(me.score) || 0)) : 0;
    const stamps = me
      ? (typeof me.currentCardStamps === 'number'
          ? me.currentCardStamps
          : (totalScore === 0 ? 0 : (totalScore % 10 === 0 ? 10 : totalScore % 10)))
      : 0;
    const cycle = me && me.currentCycle ? me.currentCycle : 1;
    const midUnlocked = stamps >= 5;
    const finalUnlocked = stamps >= 10;
    const midCouponId = me && me.midRewardCouponId ? me.midRewardCouponId : null;
    const finalCouponId = me && me.finalRewardCouponId ? me.finalRewardCouponId : null;

    const checkSvg = `
      <svg class="loyalty-check-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 12.8L9.6 17.4L19 7.6" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    `;

    const dotsHtml = Array.from({ length: 10 }, (_, idx) => {
      const step = idx + 1;
      const isStamped = step <= stamps;
      const isMid = step === 5;
      const isFinal = step === 10;
      const classes = ['loyalty-stamp', isStamped ? 'is-stamped' : 'is-pending'];
      if (isMid) classes.push('is-milestone-mid');
      if (isFinal) classes.push('is-milestone-final');

      let caption = '';
      if (isMid) caption = `<span class="loyalty-stamp-tag mono">${midPct}%</span>`;
      else if (isFinal) caption = `<span class="loyalty-stamp-tag mono">GRATIS</span>`;

      const ariaText = isStamped
        ? `Corte ${step} completado`
        : (isMid ? `Corte 5: cupón ${midPct}% OFF` : (isFinal ? 'Corte 10: corte gratis' : `Corte ${step} pendiente`));

      return `
        <div class="${classes.join(' ')}" role="listitem" aria-label="${ariaText}">
          <div class="loyalty-dot">
            ${isStamped ? checkSvg : `<span class="loyalty-dot-num mono">${step}</span>`}
          </div>
          ${caption}
        </div>
      `;
    }).join('');

    const counterLabel = stamps === 10
      ? '10 / 10 · ¡COMPLETA!'
      : `${stamps} / 10 SELLOS${cycle > 1 ? ` · C${cycle}` : ''}`;

    const midActionHtml = midCouponId
      ? `<button type="button" class="btn btn-light btn-sm loyalty-qr-btn" data-open-coupon-qr="${escapeHtml(midCouponId)}">Ver QR ${midPct}% →</button>`
      : (midUnlocked
          ? `<span class="loyalty-milestone-status is-done">Desbloqueado ✓</span>`
          : `<span class="loyalty-milestone-status">Faltan <strong>${5 - stamps}</strong></span>`);

    const finalActionHtml = finalCouponId
      ? `<button type="button" class="btn btn-light btn-sm loyalty-qr-btn" data-open-coupon-qr="${escapeHtml(finalCouponId)}">Ver QR Gratis →</button>`
      : (finalUnlocked
          ? `<span class="loyalty-milestone-status is-done">Desbloqueado ✓</span>`
          : `<span class="loyalty-milestone-status">Faltan <strong>${10 - stamps}</strong></span>`);

    return `
      <div class="loyalty-stamp-card loyalty-stamp-card--profile" aria-label="${escapeHtml(c.title)}">
        <div class="loyalty-card-glow" aria-hidden="true"></div>
        <div class="loyalty-card-head">
          <div>
            <span class="loyalty-brand-eyebrow mono">${escapeHtml(bizName.toUpperCase())} · ★ TARJETA 10 CORTES</span>
            <h4 class="loyalty-card-title">Tu tarjeta de puntos</h4>
          </div>
          <span class="loyalty-counter-pill mono ${stamps >= 5 ? 'is-unlocked' : ''}">${escapeHtml(counterLabel)}</span>
        </div>

        <div class="loyalty-stamps-grid" role="list" aria-label="Progreso de 10 cortes">
          ${dotsHtml}
        </div>

        <div class="profile-loyalty-milestones">
          <div class="profile-loyalty-pill ${midUnlocked ? 'is-unlocked' : ''}">
            <div class="profile-loyalty-pill-top">
              <span class="mono">CORTE 5${escapeHtml(midValidityTag)}</span>
              <strong>${midPct}% OFF</strong>
            </div>
            ${midActionHtml}
          </div>
          <div class="profile-loyalty-pill ${finalUnlocked ? 'is-unlocked' : ''}">
            <div class="profile-loyalty-pill-top">
              <span class="mono">CORTE 10</span>
              <strong>1 Corte Gratis</strong>
            </div>
            ${finalActionHtml}
          </div>
        </div>

        <div class="loyalty-card-punchline">
          <span class="mono">1 SELLO POR CITA COMPLETADA · INFRACCIONES DESCUENTAN -1 PUNTO</span>
        </div>
      </div>
    `;
  }

  function renderProfileModal() {
    if (!state.customer) return;
    const currency = (state.business && state.business.currency) || 'CUP';
    const bizName = (state.business && state.business.name) || '3N1K Barber';

    el.profileModalTitle.textContent = state.customer.fullName;
    el.profileContactLine.textContent = `${state.customer.email} · ${state.customer.phone}`;
    el.profileReferralCode.textContent = state.customer.referralCode;

    const shareUrl = buildReferralShareUrl(state.customer.referralCode);
    const promo = state.couponPromo;
    const promoPhrase = promo && promo.referralCouponsEnabled
      ? `¡Recibe un cupón automático de ${promo.referredDiscountPercent}% OFF al crear tu cuenta!`
      : '';
    const shareText = `Te invito a ${bizName}. ${promoPhrase} Crea tu cuenta nueva con mi enlace (${state.customer.referralCode}) aquí: ${shareUrl}`.replace(/\s+/g, ' ').trim();
    el.shareRefWaBtn.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

    if (el.profileReferralHint) {
      el.profileReferralHint.textContent = promo && promo.referralCouponsEnabled
        ? `Comparte tu enlace con un amigo nuevo: al crear su cuenta él recibe ${promo.referredDiscountPercent}% OFF al instante, y tú recibes ${promo.referrerDiscountPercent}% OFF automáticamente cuando complete su primera cita.`
        : 'Compártelo con un amigo nuevo para que cree su cuenta con tu enlace (solo clientes nuevos).';
    }

    // 1. Tarjeta destacada de 10 Cortes en diseño visual propio (nunca como campaña plana)
    const loyaltyCampaign = (state.campaigns || []).find((c) => c.mode === 'loyalty_card' || c.isFeaturedPermanent);
    if (el.profileLoyaltySection && el.profileLoyaltySlot) {
      if (loyaltyCampaign) {
        el.profileLoyaltySection.hidden = false;
        el.profileLoyaltySlot.innerHTML = renderProfileLoyaltyCard(loyaltyCampaign);
      } else {
        el.profileLoyaltySection.hidden = true;
        el.profileLoyaltySlot.innerHTML = '';
      }
    }

    // 2. Bolsa de cupones del cliente (solo activos son canjeables; al escanear QR desaparecen de los activos)
    const activeCoupons = (state.customerCoupons || []).filter((c) => c.status === 'active');
    if (el.profileCouponsCount) {
      el.profileCouponsCount.textContent = `${activeCoupons.length} ${activeCoupons.length === 1 ? 'disponible' : 'disponibles'}`;
    }
    if (el.profileCouponsList) {
      if (activeCoupons.length === 0) {
        el.profileCouponsList.innerHTML = `
          <div class="profile-item">
            <span>Tu bolsa de cupones está vacía por ahora. Invita a un amigo nuevo con tu enlace de referido o completa tus cortes para ganar cupones automáticos.</span>
          </div>
        `;
      } else {
        el.profileCouponsList.innerHTML = activeCoupons.map((c) => {
          const expLabel = c.expiresAtUtc
            ? `Válido hasta ${new Date(c.expiresAtUtc).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}`
            : 'Sin fecha de vencimiento';
          return `
            <div class="coupon-ticket-card">
              <div class="coupon-ticket-left">
                <div class="coupon-discount-pill">${Number(c.discountValue)}%<br/><small>OFF</small></div>
                <div class="coupon-ticket-info">
                  <strong>${escapeHtml(c.title)}</strong>
                  <span>${escapeHtml(c.code)} · ${escapeHtml(expLabel)}</span>
                </div>
              </div>
              <button type="button" class="btn btn-light btn-sm" data-open-coupon-qr="${c.id}">
                Ver QR
              </button>
            </div>
          `;
        }).join('');
      }
    }

    // 3. Otras campañas activas (excluyendo la Tarjeta de 10 Cortes que ya tiene su diseño destacado arriba)
    const otherCampaigns = (state.campaigns || []).filter((c) => !(c.mode === 'loyalty_card' || c.isFeaturedPermanent));
    if (el.profileCampaignsSection) {
      el.profileCampaignsSection.hidden = otherCampaigns.length === 0;
    }
    if (el.profileCampaignsList) {
      el.profileCampaignsList.innerHTML = otherCampaigns.map((c) => {
        const me = c.me;
        const scoreStr = API.formatMetricScore(me ? me.score : 0, c.metricType, currency);
        let right = 'No inscrito';
        if (me && me.isEnrolled) {
          if (me.rewardClaimed) right = 'Premio entregado ✓';
          else if (me.goalReached) right = c.mode === 'ranking' ? `Top #${me.rank} · ¡Ganando!` : '¡Meta cumplida!';
          else right = c.mode === 'ranking' && me.rank ? `#${me.rank} · ${scoreStr}` : scoreStr;
        }
        return `
          <div class="profile-item">
            <div>
              <strong>${escapeHtml(c.title)}</strong>
              <span class="profile-item-sub">Premio: ${escapeHtml(c.rewardTitle || 'Recompensa')}</span>
            </div>
            <strong class="mono">${escapeHtml(right)}</strong>
          </div>
        `;
      }).join('');
    }

    // 4. Mis citas recientes
    if (state.customerBookings.length === 0) {
      el.profileBookingsList.innerHTML = '<div class="profile-item"><span>Aún no tienes citas registradas con tu cuenta.</span></div>';
    } else {
      el.profileBookingsList.innerHTML = state.customerBookings.slice(0, 8).map((b) => `
        <div class="profile-item">
          <div>
            <strong>${escapeHtml(b.serviceName)}</strong>
            <span class="profile-item-sub mono">${formatIsoShort(b.date)} · ${API.formatTime12h(b.startTime)} · #${escapeHtml(b.code)}</span>
          </div>
          <span class="mono">${STATUS_LABELS[b.status] || b.status}</span>
        </div>
      `).join('');
    }
  }

  /* =========================================================================
     CARGA INICIAL DESDE LA API .NET 10
  ========================================================================= */
  async function loadBootstrap(preserveSelection = false) {
    state.isLoading = true;
    renderTimeSlots();

    try {
      const data = await API.getPublicBootstrap(CONFIG.TENANT_SLUG, state.customerToken || null);
      state.business = data.business;
      state.services = data.services || [];
      state.staff = data.staff || [];
      state.campaigns = data.campaigns || [];
      state.couponPromo = data.couponPromo || null;
      state.busyByStaffAndDate = data.busyByStaffAndDate || {};
      state.closedDates = new Set(data.closedDates || []);
      state.closedDatesByStaff = data.closedDatesByStaff || {};

      if (state.selectedServiceId && !state.services.some((s) => s.id === state.selectedServiceId)) {
        state.selectedServiceId = null;
        state.selectedExtraIds.clear();
      }

      if (state.staff.length === 1) {
        state.selectedStaffId = state.staff[0].id;
      } else if (state.selectedStaffId && state.selectedStaffId !== 'ANY' && !state.staff.some((s) => s.id === state.selectedStaffId)) {
        state.selectedStaffId = null;
      }

      const firstAvail = findFirstAvailableDate(today);
      if (!preserveSelection) {
        state.viewYear = firstAvail.getFullYear();
        state.viewMonth = firstAvail.getMonth();
        state.quickViewYear = firstAvail.getFullYear();
        state.quickViewMonth = firstAvail.getMonth();
      }
      if (state.selectedDate && !isDateSelectable(state.selectedDate)) {
        state.selectedDate = null;
        state.selectedTime = '';
      }

      if (state.selectedDate && state.selectedTime) {
        const available = getAvailableSlotsForDate(state.selectedDate);
        if (!available.includes(state.selectedTime)) {
          state.selectedTime = '';
        }
      }

      hydrateBusinessInfo();
      renderPublicServiceCatalog();
      renderCampaignsSection();
      updateCustomerUi();
      renderBookingServices();
      renderStaffSelector();
      showBookingAlert('');
    } catch (err) {
      showBookingAlert(err.message || 'No se pudo cargar la agenda desde la API.');
    } finally {
      state.isLoading = false;
      renderQuickDates();
      renderCalendar();
      renderTimeSlots();
      renderSummary();
      renderWizardUi();
    }
  }

  function hydrateBusinessInfo() {
    const b = state.business;
    if (!b) return;

    const currency = b.currency || 'CUP';
    const waNum = API.cleanPhoneForWhatsApp(b.whatsappNumber || b.phone);
    const fullAddr = [b.address, b.addressDetails].filter(Boolean).join(', ');

    const nonZeroPrices = state.services.map((s) => Number(s.price)).filter((p) => p > 0);
    if (nonZeroPrices.length) {
      const heroPriceEl = document.querySelector('.hero-meta .meta-value.mono');
      if (heroPriceEl) heroPriceEl.textContent = API.formatMoney(Math.min(...nonZeroPrices), currency);
    }

    if (b.phone) {
      document.querySelectorAll('.header-phone .mono').forEach((node) => { node.textContent = b.phone; });
      if (waNum) {
        document.querySelectorAll('.header-phone').forEach((a) => { a.setAttribute('href', `https://wa.me/${waNum}`); });
      }
      document.querySelectorAll('a[href^="tel:"]').forEach((a) => {
        a.setAttribute('href', `tel:${b.phone.replace(/\s+/g, '')}`);
        if (a.classList.contains('mono') || a.classList.contains('link-subtle')) a.textContent = b.phone;
      });
    }

    const ticketFooterSpan = document.querySelector('.ticket-footer-info span');
    if (ticketFooterSpan && fullAddr) ticketFooterSpan.textContent = fullAddr;
  }

  /* =========================================================================
     RENDER: CAMPAÑA DESTACADA (TARJETA 10 CORTES) + CAMPAÑAS Y PODIO TOP 3
  ========================================================================= */
  function renderFeaturedLoyaltyCard(c) {
    const bizName = (state.business && state.business.name) || '3N1K BARBER';
    const midPct = Math.max(1, Math.min(100, Number(c.midMilestonePercent) || 20));
    const midValidityDays = typeof c.midMilestoneValidityDays === 'number' ? c.midMilestoneValidityDays : 30;
    const midValidityLabel = midValidityDays > 0 ? ` · Vigencia ${midValidityDays} días` : ' · Sin vencimiento';
    const loggedIn = Boolean(state.customer);
    const me = c.me || null;
    const totalScore = loggedIn && me ? Math.max(0, Math.floor(Number(me.score) || 0)) : 0;
    const stamps = loggedIn && me
      ? (typeof me.currentCardStamps === 'number'
          ? me.currentCardStamps
          : (totalScore === 0 ? 0 : (totalScore % 10 === 0 ? 10 : totalScore % 10)))
      : 0;
    const cycle = loggedIn && me && me.currentCycle ? me.currentCycle : 1;
    const midUnlocked = loggedIn && stamps >= 5;
    const finalUnlocked = loggedIn && stamps >= 10;
    const midCouponId = me && me.midRewardCouponId ? me.midRewardCouponId : null;
    const finalCouponId = me && me.finalRewardCouponId ? me.finalRewardCouponId : null;

    const checkSvg = `
      <svg class="loyalty-check-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 12.8L9.6 17.4L19 7.6" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    `;

    const dotsHtml = Array.from({ length: 10 }, (_, idx) => {
      const step = idx + 1;
      const isStamped = loggedIn && step <= stamps;
      const isMid = step === 5;
      const isFinal = step === 10;
      const classes = ['loyalty-stamp'];
      if (isStamped) classes.push('is-stamped');
      else classes.push('is-pending');
      if (isMid) classes.push('is-milestone-mid');
      if (isFinal) classes.push('is-milestone-final');

      let caption = '';
      if (isMid) caption = `<span class="loyalty-stamp-tag mono">${midPct}%</span>`;
      else if (isFinal) caption = `<span class="loyalty-stamp-tag mono">GRATIS</span>`;

      const ariaText = isStamped
        ? `Corte ${step} completado`
        : (isMid ? `Corte 5: cupón ${midPct}% OFF` : (isFinal ? 'Corte 10: corte gratis' : `Corte ${step} pendiente`));

      return `
        <div class="${classes.join(' ')}" role="listitem" aria-label="${ariaText}">
          <div class="loyalty-dot">
            ${isStamped ? checkSvg : `<span class="loyalty-dot-num mono">${step}</span>`}
          </div>
          ${caption}
        </div>
      `;
    }).join('');

    const midStatusHtml = !loggedIn
      ? `<span class="loyalty-milestone-status">Cupón QR automático en tu bolsa</span>`
      : (midCouponId
          ? `<button type="button" class="btn btn-light btn-sm loyalty-qr-btn" data-open-coupon-qr="${escapeHtml(midCouponId)}">Ver QR ${midPct}% OFF →</button>`
          : (midUnlocked
              ? `<span class="loyalty-milestone-status is-done">Desbloqueado ✓ · En tu bolsa / canjeado</span>`
              : `<span class="loyalty-milestone-status">Te faltan <strong>${5 - stamps}</strong> ${5 - stamps === 1 ? 'corte' : 'cortes'}</span>`));

    const finalStatusHtml = !loggedIn
      ? `<span class="loyalty-milestone-status">Cupón QR 100% gratis en tu bolsa</span>`
      : (finalCouponId
          ? `<button type="button" class="btn btn-light btn-sm loyalty-qr-btn" data-open-coupon-qr="${escapeHtml(finalCouponId)}">Ver QR Corte Gratis →</button>`
          : (finalUnlocked
              ? `<span class="loyalty-milestone-status is-done">¡Corte Gratis desbloqueado! ✓</span>`
              : `<span class="loyalty-milestone-status">Te faltan <strong>${10 - stamps}</strong> ${10 - stamps === 1 ? 'corte' : 'cortes'}</span>`));

    const footerActionsHtml = !loggedIn
      ? `
        <button type="button" class="btn btn-primary btn-sm" data-open-loyalty-auth="register">
          <span>Activar mi tarjeta (Crear cuenta)</span>
        </button>
        <button type="button" class="btn btn-ghost btn-sm" data-open-loyalty-auth="login">
          <span>Ya tengo cuenta</span>
        </button>
      `
      : `
        <a href="#reservar" class="btn btn-primary btn-sm">
          <span>Reservar próximo corte</span>
        </a>
        <button type="button" class="btn btn-ghost btn-sm" data-open-my-wallet="1">
          <span>Ver mi bolsa QR</span>
        </button>
      `;

    const counterLabel = !loggedIn
      ? '0 / 10 SELLOS'
      : (stamps === 10
          ? '10 / 10 · ¡COMPLETA!'
          : `${stamps} / 10 SELLOS${cycle > 1 ? ` · CICLO ${cycle}` : ''}`);

    return `
      <article class="loyalty-featured-banner" aria-label="${escapeHtml(c.title)}">
        <!-- Tarjeta física/digital con las 10 bolitas -->
        <div class="loyalty-stamp-card">
          <div class="loyalty-card-glow" aria-hidden="true"></div>
          <div class="loyalty-card-head">
            <div>
              <span class="loyalty-brand-eyebrow mono">${escapeHtml(bizName.toUpperCase())} · ★ DESTACADA</span>
              <h3 class="loyalty-card-title">Tarjeta de puntos</h3>
            </div>
            <span class="loyalty-counter-pill mono ${stamps >= 5 ? 'is-unlocked' : ''}">${escapeHtml(counterLabel)}</span>
          </div>

          <div class="loyalty-stamps-grid" role="list" aria-label="Progreso de 10 cortes">
            ${dotsHtml}
          </div>

          <div class="loyalty-card-punchline">
            <strong>Corte 5: <span class="loyalty-accent">${midPct}% OFF</span> · Corte 10: <span class="loyalty-accent">1 Corte Gratis</span></strong>
            <span class="mono">SIEMPRE ACTIVA · 1 SELLO POR CITA COMPLETADA</span>
          </div>
        </div>

        <!-- Columna de recompensas, estado QR y acción -->
        <div class="loyalty-aside">
          <div class="loyalty-aside-head">
            <span class="service-badge service-badge-accent mono">CAMPAÑA PRINCIPAL · SIEMPRE ACTIVA</span>
            <p class="loyalty-aside-desc">${escapeHtml(c.description || 'Completa 10 cortes y desbloquea premios automáticos con código QR único en tu bolsa.')}</p>
          </div>

          <div class="loyalty-milestones-list">
            <div class="loyalty-milestone-item ${midUnlocked ? 'is-unlocked' : ''}">
              <div class="loyalty-milestone-num mono">05</div>
              <div class="loyalty-milestone-body">
                <strong>Cupón regalo · ${midPct}% OFF<span class="mono" style="font-size:0.72em; color:var(--ink-muted); font-weight:500;">${escapeHtml(midValidityLabel)}</span></strong>
                ${midStatusHtml}
              </div>
            </div>

            <div class="loyalty-milestone-item ${finalUnlocked ? 'is-unlocked' : ''}">
              <div class="loyalty-milestone-num mono">10</div>
              <div class="loyalty-milestone-body">
                <strong>1 Corte Gratis (100% OFF)</strong>
                ${finalStatusHtml}
              </div>
            </div>
          </div>

          <p class="loyalty-policy-hint">
            Cada cita completada marca una bolita automáticamente. Las infracciones (cancelar el mismo día o llegar 10 min tarde) pueden descontar -1 punto.
          </p>

          <div class="loyalty-aside-actions">
            ${footerActionsHtml}
          </div>
        </div>
      </article>
    `;
  }

  function renderCampaignsSection() {
    const hasCampaigns = state.campaigns.length > 0;
    if (el.campaignsSection) el.campaignsSection.hidden = !hasCampaigns;
    if (el.navCampaignsLink) el.navCampaignsLink.hidden = !hasCampaigns;
    if (el.mobileCampaignsLink) el.mobileCampaignsLink.hidden = !hasCampaigns;
    if (!hasCampaigns || !el.campaignsGrid) return;

    const currency = (state.business && state.business.currency) || 'CUP';
    const metricLabels = { visits: 'Visitas', spend: 'Mayor gasto', referrals: 'Acompañantes' };

    const ordered = [...state.campaigns].sort((a, b) => {
      const af = a.isFeaturedPermanent || a.mode === 'loyalty_card' ? 1 : 0;
      const bf = b.isFeaturedPermanent || b.mode === 'loyalty_card' ? 1 : 0;
      return bf - af;
    });

    el.campaignsGrid.innerHTML = ordered.map((c) => {
      if (c.mode === 'loyalty_card' || c.isFeaturedPermanent) {
        return renderFeaturedLoyaltyCard(c);
      }

      const modeBadge = c.mode === 'ranking' ? `RANKING TOP ${c.topCount}` : 'MISIÓN';
      const metricBadge = metricLabels[c.metricType] || c.metricType;
      const daysLabel = c.status === 'upcoming'
        ? `Inicia ${formatIsoShort(c.startDate)}`
        : (c.daysLeft === 0 ? 'Último día' : `Quedan ${c.daysLeft} ${c.daysLeft === 1 ? 'día' : 'días'}`);

      let bodyHtml = '';
      if (c.mode === 'ranking') {
        const rows = (c.leaderboard || []).length
          ? c.leaderboard.map((row) => `
              <div class="podium-row">
                <span class="podium-left">
                  <span class="podium-rank mono rank-${row.rank}">0${row.rank}</span>
                  <span>${escapeHtml(row.name)}</span>
                </span>
                <strong class="mono">${escapeHtml(API.formatMetricScore(row.score, c.metricType, currency))}</strong>
              </div>
            `).join('')
          : '<p class="podium-empty">Aún sin puntuación en el podio — ¡sé el primero!</p>';

        bodyHtml = `
          <div class="podium-box">
            <p class="podium-heading mono">TOP ${c.topCount} EN VIVO</p>
            ${rows}
          </div>
        `;
      } else {
        const target = Number(c.targetValue) || 1;
        const myScore = c.me && c.me.isEnrolled ? Number(c.me.score) || 0 : 0;
        const pct = Math.min(100, Math.round((myScore / target) * 100));
        const targetText = API.formatMetricScore(target, c.metricType, currency);
        bodyHtml = `
          <div class="mission-progress-box">
            <div class="mission-progress-top">
              <span>Meta: <strong>${escapeHtml(targetText)}</strong></span>
              <span class="mono">${state.customer && c.me?.isEnrolled ? `${pct}%` : `${c.goalReachedCount} completadas`}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${pct >= 100 ? 'is-done' : ''}" style="width:${state.customer && c.me?.isEnrolled ? pct : 0}%"></div>
            </div>
          </div>
        `;
      }

      let footerHtml = '';
      if (!state.customer) {
        footerHtml = `
          <span class="campaign-dates mono">${c.participantsCount} participantes</span>
          <button type="button" class="btn btn-primary btn-sm" data-join-campaign="${c.id}">
            <span>Participar con cuenta</span>
          </button>
        `;
      } else if (c.me && c.me.isEnrolled) {
        const myScoreStr = API.formatMetricScore(c.me.score, c.metricType, currency);
        let statusText = `Participando · ${myScoreStr}`;
        if (c.me.rewardClaimed) statusText = 'Recompensa entregada ✓';
        else if (c.me.goalReached) statusText = c.mode === 'ranking' ? `¡Vas #${c.me.rank}! · ${myScoreStr}` : `¡Meta cumplida! · ${myScoreStr}`;
        else if (c.mode === 'ranking' && c.me.rank) statusText = `Posición #${c.me.rank} · ${myScoreStr}`;

        const extraBtn = c.metricType === 'referrals'
          ? `<button type="button" class="btn btn-ghost btn-sm" data-copy-my-ref="1">Copiar mi código</button>`
          : `<a href="#reservar" class="btn btn-ghost btn-sm">Reservar cita</a>`;

        footerHtml = `
          <span class="campaign-my-pill ${c.me.goalReached ? 'is-winner' : ''}">${escapeHtml(statusText)}</span>
          ${extraBtn}
        `;
      } else {
        footerHtml = `
          <span class="campaign-dates mono">${c.participantsCount} participantes</span>
          <button type="button" class="btn btn-primary btn-sm" data-join-campaign="${c.id}">
            <span>Unirme a la campaña</span>
          </button>
        `;
      }

      return `
        <article class="campaign-card">
          <div class="campaign-card-top">
            <div class="campaign-badges">
              <span class="service-badge service-badge-accent mono">${escapeHtml(modeBadge)}</span>
              <span class="service-badge mono">${escapeHtml(metricBadge)}</span>
            </div>
            <span class="campaign-days mono">${escapeHtml(daysLabel)}</span>
          </div>

          <div>
            <h3 class="campaign-title">${escapeHtml(c.title)}</h3>
            <p class="campaign-desc">${escapeHtml(c.description)}</p>
          </div>

          <span class="campaign-dates mono">Vigencia: ${formatIsoShort(c.startDate)} – ${formatIsoShort(c.endDate)}</span>

          ${c.rewardTitle ? `
            <div class="campaign-reward-box">
              <span class="campaign-reward-label mono">RECOMPENSA</span>
              <div class="campaign-reward-title">${escapeHtml(c.rewardTitle)}</div>
              ${c.rewardDetails ? `<p class="campaign-reward-details">${escapeHtml(c.rewardDetails)}</p>` : ''}
            </div>
          ` : ''}

          ${bodyHtml}

          <div class="campaign-card-footer">
            ${footerHtml}
          </div>
        </article>
      `;
    }).join('');
  }

  /* =========================================================================
     RENDER: SERVICIOS, EQUIPO, CALENDARIO, HORARIOS Y RESUMEN
  ========================================================================= */
  function renderPublicServiceCatalog() {
    if (!state.business || state.services.length === 0) return;
    const currency = state.business.currency || 'CUP';
    const mainServices = state.services.filter((s) => !s.isExtra);
    const extraServices = state.services.filter((s) => s.isExtra);

    if (el.servicesGrid && mainServices.length > 0) {
      el.servicesGrid.innerHTML = mainServices.map((s) => {
        const badgeClass = s.isFeatured ? 'service-badge service-badge-accent mono' : 'service-badge mono';
        const featuresHtml = (s.features || []).length
          ? `<ul class="service-features">${s.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
          : '';
        return `
          <article class="service-card ${s.isFeatured ? 'service-card-featured' : ''}" data-service-id="${s.id}">
            <div class="service-card-top">
              <span class="${badgeClass}">${escapeHtml(s.badgeText || 'SERVICIO')}</span>
              <span class="service-price mono">${Number(s.price)} <small>${escapeHtml(currency)}</small></span>
            </div>
            <h3 class="service-name">${escapeHtml(s.name)}</h3>
            <p class="service-desc">${escapeHtml(s.description)}</p>
            ${featuresHtml}
            <div class="service-card-footer">
              <span class="service-duration mono">~${s.durationMinutes} min</span>
              <button type="button" class="service-select-btn" data-select-service="${s.id}">
                <span>Seleccionar</span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3.5 8H12.5M12.5 8L8.5 4M12.5 8L8.5 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </div>
          </article>
        `;
      }).join('');
    }

    if (el.extraServicesContainer) {
      el.extraServicesContainer.innerHTML = extraServices.map((s) => `
        <article class="extra-service-banner" data-service-id="${s.id}">
          <div class="extra-service-left">
            <span class="service-badge service-badge-accent mono">${escapeHtml(s.badgeText || 'SERVICIO EXTRA')}</span>
            <div class="extra-service-info">
              <h3 class="service-name">${escapeHtml(s.name)}</h3>
              <p class="service-desc">${escapeHtml(s.description)}</p>
            </div>
          </div>
          <div class="extra-service-right">
            <div class="extra-price-block">
              <span class="service-price mono">${Number(s.price)} <small>${escapeHtml(currency)}</small></span>
              <span class="service-duration mono">~${s.durationMinutes} min</span>
            </div>
            <button type="button" class="btn btn-outline" data-select-service="${s.id}">
              <span>Reservar extra</span>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3.5 8H12.5M12.5 8L8.5 4M12.5 8L8.5 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </article>
      `).join('');
    }
  }

  function renderBookingServices() {
    const currency = (state.business && state.business.currency) || 'CUP';
    if (state.services.length === 0) {
      el.bookingServiceGrid.innerHTML = '<div class="slots-status-msg">Cargando servicios…</div>';
      el.addonExtrasList.hidden = true;
      return;
    }

    el.bookingServiceGrid.innerHTML = state.services.map((service) => {
      const isSelected = service.id === state.selectedServiceId;
      return `
        <button type="button" class="service-option ${isSelected ? 'is-selected' : ''}" role="radio"
          aria-checked="${isSelected}" data-booking-service="${service.id}">
          <span class="service-option-top">
            <span class="service-option-name">${escapeHtml(service.name)}</span>
            <span class="service-option-price">${Number(service.price)} ${escapeHtml(currency)}</span>
          </span>
          <span class="service-option-sub">${escapeHtml(service.description)}</span>
        </button>
      `;
    }).join('');

    const current = getSelectedService();
    const extraServices = state.services.filter((s) => s.isExtra && current && s.id !== current.id);

    if (current && current.allowExtraAddons && extraServices.length > 0) {
      el.addonExtrasList.hidden = false;
      el.addonExtrasList.innerHTML = extraServices.map((extra) => {
        const checked = state.selectedExtraIds.has(extra.id);
        return `
          <label class="addon-toggle">
            <input type="checkbox" data-extra-addon="${extra.id}" ${checked ? 'checked' : ''} />
            <span class="addon-check" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M2.5 6.2L4.9 8.6L9.5 3.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
            <span class="addon-copy">
              <strong>Añadir extra: ${escapeHtml(extra.name)}</strong>
              <span>${escapeHtml(extra.description)}</span>
            </span>
            <span class="addon-price mono">+${Number(extra.price)} ${escapeHtml(currency)}</span>
          </label>
        `;
      }).join('');
    } else {
      el.addonExtrasList.hidden = true;
      state.selectedExtraIds.clear();
    }
  }

  function renderStaffSelector() {
    const showMulti = state.staff.length >= 2;
    el.summaryStaffRow.hidden = !showMulti;

    if (!showMulti) {
      el.stepNumDate.textContent = '02';
      el.stepNumTime.textContent = '03';
      el.stepNumClient.textContent = '04';
      return;
    }

    const singular = (state.business && state.business.staffLabelSingular) || 'Especialista';
    el.staffStepTitle.textContent = `Elige tu ${singular.toLowerCase()}`;
    el.summaryStaffLabel.textContent = singular;
    el.stepNumStaff.textContent = '02';
    el.stepNumDate.textContent = '03';
    el.stepNumTime.textContent = '04';
    el.stepNumClient.textContent = '05';

    const anyCard = `
      <button type="button" class="staff-option ${state.selectedStaffId === 'ANY' ? 'is-selected' : ''}" role="radio"
        aria-checked="${state.selectedStaffId === 'ANY'}" data-staff-id="ANY">
        <span class="staff-option-name">Cualquier disponible</span>
        <span class="staff-option-sub">Te asignamos el primer ${escapeHtml(singular.toLowerCase())} libre</span>
      </button>
    `;

    el.bookingStaffGrid.innerHTML = anyCard + state.staff.map((st) => `
      <button type="button" class="staff-option ${state.selectedStaffId === st.id ? 'is-selected' : ''}" role="radio"
        aria-checked="${state.selectedStaffId === st.id}" data-staff-id="${st.id}">
        <span class="staff-option-name">${escapeHtml(st.name)}</span>
        <span class="staff-option-sub">${escapeHtml(st.specialty || 'Disponible con cita previa')}</span>
      </button>
    `).join('');
  }

  function renderQuickDates() {
    if (!state.business) { el.quickDates.innerHTML = ''; return; }
    const quickOptions = [];
    const maxDays = Math.min(state.business.maxDaysAhead || 30, 14);
    for (let offset = 0; offset <= maxDays && quickOptions.length < 3; offset++) {
      const candidate = addDays(today, offset);
      if (!isDateSelectable(candidate)) continue;
      if (offset === 0 && getAvailableSlotsForDate(candidate).length === 0) continue;
      const label = offset === 0 ? 'Hoy' : offset === 1 ? 'Mañana' : DAYS_LONG_ES[candidate.getDay()];
      quickOptions.push({ label, date: candidate, iso: API.toIsoDate(candidate) });
    }

    el.quickDates.innerHTML = quickOptions.map((opt) => `
      <button type="button" class="quick-date-pill ${isSameDay(opt.date, state.selectedDate) ? 'is-selected' : ''}" data-quick-iso="${opt.iso}">
        ${opt.label} · ${opt.date.getDate()} ${MONTHS_SHORT_ES[opt.date.getMonth()]}
      </button>
    `).join('');
  }

  function renderCalendar() {
    const year = state.viewYear;
    const month = state.viewMonth;
    const maxDate = getMaxDate();
    el.calMonthLabel.textContent = `${MONTHS_ES[month]} ${year}`;
    el.calPrevBtn.disabled = year === today.getFullYear() && month === today.getMonth();
    el.calNextBtn.disabled = year > maxDate.getFullYear() || (year === maxDate.getFullYear() && month >= maxDate.getMonth());

    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7;

    const fragments = [];
    for (let i = 0; i < startOffset; i++) fragments.push('<span class="cal-day-empty" aria-hidden="true"></span>');
    for (let day = 1; day <= daysInMonth; day++) {
      const cellDate = new Date(year, month, day);
      const selectable = isDateSelectable(cellDate);
      const isSelected = isSameDay(cellDate, state.selectedDate);
      const classes = ['cal-day'];
      if (isSameDay(cellDate, today)) classes.push('is-today');
      if (isSelected) classes.push('is-selected');
      fragments.push(`
        <button type="button" class="${classes.join(' ')}" data-day="${day}"
          ${!selectable ? 'disabled aria-disabled="true"' : ''} aria-pressed="${isSelected}"
          aria-label="${formatDateDisplay(cellDate)}">${day}</button>
      `);
    }
    el.calendarDays.innerHTML = fragments.join('');
  }

  function renderTimeSlots() {
    if (state.isLoading) {
      el.timeSlotsContainer.innerHTML = '<div class="slots-status-msg">Conectando con la agenda…</div>';
      return;
    }
    if (!state.business) {
      el.timeSlotsContainer.innerHTML = '<div class="slots-status-msg">No se pudo cargar la disponibilidad. Verifica que la API .NET esté activa.</div>';
      return;
    }
    if (!state.selectedDate) {
      el.timeSlotsContainer.innerHTML = `
        <div class="quick-empty-box">
          <span>Primero elige el día en el paso anterior para ver los horarios disponibles.</span>
          <button type="button" class="btn btn-primary btn-sm" data-goto-step="date">Elegir día →</button>
        </div>
      `;
      return;
    }
    if (!isDateSelectable(state.selectedDate)) {
      el.timeSlotsContainer.innerHTML = '<div class="slots-status-msg">Este día permanece cerrado. Selecciona otra fecha en el calendario.</div>';
      return;
    }

    const isoDate = API.toIsoDate(state.selectedDate);
    const allSlots = getAllPossibleSlotsForDate(state.selectedDate);
    if (allSlots.length === 0 || allSlots.filter((t) => isSlotAvailable(isoDate, t)).length === 0) {
      el.timeSlotsContainer.innerHTML = `
        <div class="quick-empty-box">
          <span>No quedan turnos disponibles para el ${escapeHtml(formatDateDisplay(state.selectedDate))}.</span>
          <button type="button" class="btn btn-outline btn-sm" data-goto-step="date">← Elegir otro día</button>
        </div>
      `;
      return;
    }

    el.timeSlotsContainer.innerHTML = API.groupSlotsByPeriod(allSlots).map((group) => `
      <div class="time-group">
        <p class="time-group-label">${group.label}</p>
        <div class="time-slots-grid">
          ${group.slots.map((slot) => {
            const avail = isSlotAvailable(isoDate, slot);
            const selected = state.selectedTime === slot && avail;
            return `<button type="button" class="time-slot ${selected ? 'is-selected' : ''}" data-time-slot="${slot}" ${!avail ? 'disabled aria-disabled="true"' : ''} aria-pressed="${selected}">${API.formatTime12h(slot)}</button>`;
          }).join('')}
        </div>
      </div>
    `).join('');
  }

  /* =========================================================================
     WIZARD SLIDER PASO A PASO + TARJETA RESUMEN INTERACTIVA
  ========================================================================= */
  function getRequiredWizardSteps() {
    return state.staff.length >= 2
      ? ['service', 'staff', 'date', 'time', 'client']
      : ['service', 'date', 'time', 'client'];
  }

  function getWizardSteps() {
    return [...getRequiredWizardSteps(), 'review'];
  }

  function getStepMeta(stepKey) {
    const staffLabel = (state.business && state.business.staffLabelSingular) || 'Barbero';
    const map = {
      service: { short: 'Servicio', title: 'Elige tu servicio' },
      staff: { short: staffLabel, title: `Elige tu ${staffLabel.toLowerCase()}` },
      date: { short: 'Día', title: 'Selecciona el día' },
      time: { short: 'Hora', title: 'Elige la hora' },
      client: { short: 'Datos', title: 'Tus datos' },
      review: { short: 'Resumen', title: 'Confirmar reserva' },
    };
    return map[stepKey] || { short: stepKey, title: stepKey };
  }

  function isStepComplete(stepKey) {
    if (stepKey === 'service') return Boolean(getSelectedService());
    if (stepKey === 'staff') return Boolean(state.selectedStaffId);
    if (stepKey === 'date') return Boolean(state.selectedDate && isDateSelectable(state.selectedDate));
    if (stepKey === 'time') {
      return Boolean(state.selectedTime && state.selectedDate && getAvailableSlotsForDate(state.selectedDate).includes(state.selectedTime));
    }
    if (stepKey === 'client') {
      return Boolean(state.clientName.trim() && state.clientPhone.replace(/[^\d]/g, '').length >= 6);
    }
    return false;
  }

  function getFirstIncompleteStep() {
    const req = getRequiredWizardSteps();
    for (const key of req) {
      if (!isStepComplete(key)) return key;
    }
    return 'review';
  }

  function highlightSummaryTicket(scrollIntoView = false) {
    if (!el.summaryTicket) return;
    el.summaryTicket.classList.add('is-highlighted');
    clearTimeout(state.summaryHighlightTimer);
    state.summaryHighlightTimer = setTimeout(() => {
      el.summaryTicket?.classList.remove('is-highlighted');
    }, 2200);
    if (scrollIntoView) {
      el.summaryTicket.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function goToWizardStep(stepKey, direction = 'forward', options = {}) {
    clearTimeout(state.wizardAdvanceTimer);
    const steps = getWizardSteps();
    const target = steps.includes(stepKey) ? stepKey : steps[0];
    state.wizardStepKey = target;
    renderWizardUi(direction);

    if (target === 'review') {
      highlightSummaryTicket(Boolean(options.scrollToSummary));
      if (options.focusConfirm && window.innerWidth > 1024) {
        setTimeout(() => el.confirmBookingBtn?.focus({ preventScroll: true }), 260);
      }
    }
  }

  function scheduleAutoAdvance(fromStepKey, delayMs = 220) {
    clearTimeout(state.wizardAdvanceTimer);
    state.wizardAdvanceTimer = setTimeout(() => {
      if (state.wizardStepKey !== fromStepKey) return;
      const steps = getWizardSteps();
      const idx = steps.indexOf(fromStepKey);
      if (idx >= 0 && idx < steps.length - 1) {
        goToWizardStep(steps[idx + 1], 'forward', { scrollToSummary: steps[idx + 1] === 'review' });
      }
    }, delayMs);
  }

  function validateClientStepInline() {
    let ok = true;
    el.clientName.classList.remove('has-error');
    el.clientNameError.textContent = '';
    el.clientPhone.classList.remove('has-error');
    el.clientPhoneError.textContent = '';

    if (!state.clientName.trim()) {
      el.clientName.classList.add('has-error');
      el.clientNameError.textContent = 'Ingresa tu nombre para identificar la cita.';
      ok = false;
    }
    if (!state.clientPhone.trim() || state.clientPhone.replace(/[^\d]/g, '').length < 6) {
      el.clientPhone.classList.add('has-error');
      el.clientPhoneError.textContent = 'Ingresa un teléfono o WhatsApp válido.';
      ok = false;
    }
    if (!ok) {
      el.bookingForm.querySelector('.has-error')?.focus();
    }
    return ok;
  }

  function renderWizardReadyChecklist() {
    if (!el.wizardReadyChecklist) return;
    const req = getRequiredWizardSteps();
    const service = getSelectedService();
    const staffLabel = (state.business && state.business.staffLabelSingular) || 'Barbero';
    const stObj = state.staff.find((s) => s.id === state.selectedStaffId);

    const rows = req.map((key) => {
      const done = isStepComplete(key);
      let label = getStepMeta(key).short;
      let val = 'Pendiente';
      if (key === 'service') val = service ? service.name : 'Sin elegir';
      else if (key === 'staff') {
        label = staffLabel;
        val = !state.selectedStaffId ? 'Sin elegir' : (state.selectedStaffId === 'ANY' || !stObj ? 'Cualquier disponible' : stObj.name);
      } else if (key === 'date') val = state.selectedDate ? formatDateDisplay(state.selectedDate) : 'Sin elegir';
      else if (key === 'time') val = state.selectedTime ? API.formatTime12h(state.selectedTime) : 'Sin elegir';
      else if (key === 'client') val = done ? state.clientName.trim() : 'Sin llenar';

      return `
        <button type="button" class="wizard-ready-chip ${done ? '' : 'is-missing'}" data-quick-edit="${key}">
          <span class="wizard-ready-chip-label">
            <small>${done ? '✓ ' : ''}${escapeHtml(label)}</small>
            <strong>${escapeHtml(val)}</strong>
          </span>
          <span class="wizard-ready-chip-action">${done ? 'Editar' : '+ Llenar'}</span>
        </button>
      `;
    });

    el.wizardReadyChecklist.innerHTML = rows.join('');

    const missing = req.filter((k) => !isStepComplete(k));
    if (el.wizardReadyDesc) {
      el.wizardReadyDesc.innerHTML = missing.length === 0
        ? 'Revisa tus datos en la tarjeta negra de resumen y pulsa <strong>Confirmar cita</strong>. Puedes editar cualquier dato directamente desde ahí o volver al paso anterior.'
        : 'Aún faltan algunos datos por completar. Puedes tocar cualquier campo abajo o en la tarjeta negra de resumen para llenarlo al instante.';
    }
  }

  function renderWizardUi(slideDirection = null) {
    const reqSteps = getRequiredWizardSteps();
    const allSteps = getWizardSteps();
    if (!allSteps.includes(state.wizardStepKey)) {
      state.wizardStepKey = allSteps[0];
    }

    const activeIdx = allSteps.indexOf(state.wizardStepKey);

    // 1. Renderizar Stepper clickeable superior
    if (el.wizardStepper) {
      el.wizardStepper.innerHTML = reqSteps.map((key, idx) => {
        const done = isStepComplete(key);
        const active = state.wizardStepKey === key;
        const meta = getStepMeta(key);
        return `
          <button type="button" class="wizard-step-pill ${active ? 'is-active' : ''} ${done && !active ? 'is-done' : ''}"
            role="tab" aria-selected="${active}" data-goto-step="${key}">
            <span class="wizard-step-idx">${done && !active ? '✓' : `0${idx + 1}`}</span>
            <span>${escapeHtml(meta.short)}</span>
          </button>
        `;
      }).join('');
    }

    // 2. Barra de progreso
    if (el.wizardProgressFill) {
      const pct = state.wizardStepKey === 'review'
        ? 100
        : Math.round(((Math.min(activeIdx, reqSteps.length - 1) + 1) / reqSteps.length) * 100);
      el.wizardProgressFill.style.width = `${pct}%`;
    }

    // 3. Mostrar únicamente el slide activo con animación direccional
    if (el.wizardStage) {
      el.wizardStage.querySelectorAll('.wizard-slide').forEach((slide) => {
        const key = slide.getAttribute('data-wizard-step');
        const isActive = key === state.wizardStepKey;
        slide.hidden = !isActive;
        slide.classList.toggle('is-active', isActive);
        slide.classList.remove('slide-from-right', 'slide-from-left');
        if (isActive && slideDirection) {
          void slide.offsetWidth;
          slide.classList.add(slideDirection === 'backward' ? 'slide-from-left' : 'slide-from-right');
        }
      });
    }

    // 4. Hint dinámico en el paso de Hora
    if (el.wizardTimeHint) {
      el.wizardTimeHint.textContent = state.selectedDate
        ? `Horarios para el ${formatDateDisplay(state.selectedDate)}. Toca una hora para pasar a tus datos.`
        : 'Primero selecciona un día en el paso anterior.';
    }

    if (state.wizardStepKey === 'review') {
      renderWizardReadyChecklist();
    }

    // 5. Navegación inferior: botón Paso anterior siempre presente desde paso 2
    if (el.wizardPrevBtn) {
      el.wizardPrevBtn.hidden = activeIdx <= 0;
    }

    if (el.wizardNavStatus) {
      if (state.wizardStepKey === 'review') {
        const doneCount = reqSteps.filter(isStepComplete).length;
        el.wizardNavStatus.textContent = doneCount === reqSteps.length
          ? '✓ Todos los pasos listos'
          : `${doneCount} de ${reqSteps.length} pasos completados`;
      } else {
        const meta = getStepMeta(state.wizardStepKey);
        el.wizardNavStatus.textContent = `Paso ${activeIdx + 1} de ${reqSteps.length} · ${meta.short}`;
      }
    }

    if (el.wizardNextBtn && el.wizardNextLabel) {
      if (state.wizardStepKey === 'client') {
        el.wizardNextBtn.hidden = false;
        el.wizardNextLabel.textContent = 'Ir al resumen';
      } else if (state.wizardStepKey === 'review') {
        el.wizardNextBtn.hidden = true;
      } else {
        const canAdvance = isStepComplete(state.wizardStepKey);
        el.wizardNextBtn.hidden = !canAdvance;
        el.wizardNextLabel.textContent = 'Siguiente';
      }
    }
  }

  function renderSummary() {
    const service = getSelectedService();
    const extras = getSelectedExtras();
    const currency = (state.business && state.business.currency) || 'CUP';
    const reqSteps = getRequiredWizardSteps();
    const completedCount = reqSteps.filter(isStepComplete).length;
    const allReady = completedCount === reqSteps.length;

    if (el.ticketProgressBadge) {
      el.ticketProgressBadge.textContent = allReady
        ? `${completedCount}/${reqSteps.length} LISTO ✓`
        : `${completedCount}/${reqSteps.length} LISTOS`;
      el.ticketProgressBadge.classList.toggle('is-ready', allReady);
    }

    // Servicio
    if (el.summaryServiceCell) {
      el.summaryServiceCell.innerHTML = service
        ? `<div class="ticket-value-group"><span class="ticket-value-main">${escapeHtml(service.name)}</span><button type="button" class="ticket-edit-btn" data-quick-edit="service">Cambiar</button></div>`
        : '<button type="button" class="ticket-add-btn" data-quick-edit="service">+ Elegir</button>';
    }

    // Descripción / Incluye
    if (el.summaryServiceNoteRow && el.summaryServiceNote) {
      if (service && service.description) {
        el.summaryServiceNoteRow.hidden = false;
        el.summaryServiceNote.textContent = service.description;
      } else {
        el.summaryServiceNoteRow.hidden = true;
      }
    }

    // Complementos opcionales (solo cuando el servicio los permite)
    const availableExtras = service && service.allowExtraAddons
      ? state.services.filter((s) => s.isExtra && s.id !== service.id)
      : [];
    if (el.summaryExtrasRow && el.summaryExtrasCell) {
      if (availableExtras.length > 0) {
        el.summaryExtrasRow.hidden = false;
        const extraNames = extras.map((e) => e.name).join(', ');
        el.summaryExtrasCell.innerHTML = extraNames
          ? `<div class="ticket-value-group"><span class="ticket-value-main">+ ${escapeHtml(extraNames)}</span><button type="button" class="ticket-edit-btn" data-quick-edit="extras">Editar</button></div>`
          : '<button type="button" class="ticket-add-btn ticket-add-btn-subtle" data-quick-edit="extras">+ Añadir</button>';
      } else {
        el.summaryExtrasRow.hidden = true;
      }
    }

    // Barbero / Profesional (si hay 2+)
    if (state.staff.length >= 2 && el.summaryStaffCell) {
      const st = state.staff.find((s) => s.id === state.selectedStaffId);
      const staffName = state.selectedStaffId === 'ANY' ? 'Cualquier disponible' : (st ? st.name : '');
      el.summaryStaffCell.innerHTML = staffName
        ? `<div class="ticket-value-group"><span class="ticket-value-main">${escapeHtml(staffName)}</span><button type="button" class="ticket-edit-btn" data-quick-edit="staff">Cambiar</button></div>`
        : '<button type="button" class="ticket-add-btn" data-quick-edit="staff">+ Elegir</button>';
    }

    // Día
    if (el.summaryDateCell) {
      el.summaryDateCell.innerHTML = state.selectedDate
        ? `<div class="ticket-value-group"><span class="ticket-value-main mono">${escapeHtml(formatDateDisplay(state.selectedDate))}</span><button type="button" class="ticket-edit-btn" data-quick-edit="date">Cambiar</button></div>`
        : '<button type="button" class="ticket-add-btn" data-quick-edit="date">+ Elegir</button>';
    }

    // Hora
    if (el.summaryTimeCell) {
      el.summaryTimeCell.innerHTML = state.selectedTime
        ? `<div class="ticket-value-group"><span class="ticket-value-main mono">${escapeHtml(API.formatTime12h(state.selectedTime))}</span><button type="button" class="ticket-edit-btn" data-quick-edit="time">Cambiar</button></div>`
        : '<button type="button" class="ticket-add-btn" data-quick-edit="time">+ Elegir</button>';
    }

    // Duración y Total
    if (service) {
      const total = Number(service.price) + extras.reduce((sum, e) => sum + Number(e.price), 0);
      const duration = service.durationMinutes + extras.reduce((sum, e) => sum + e.durationMinutes, 0);
      if (el.summaryDurationRow) el.summaryDurationRow.hidden = false;
      if (el.summaryDuration) el.summaryDuration.textContent = `~${duration} min`;
      if (el.summaryTotal) el.summaryTotal.textContent = API.formatMoney(total, currency);
    } else {
      if (el.summaryDurationRow) el.summaryDurationRow.hidden = true;
      if (el.summaryTotal) el.summaryTotal.textContent = '—';
    }

    // Cliente
    if (el.summaryClientCell) {
      const cleanName = state.clientName.trim();
      const cleanPhone = state.clientPhone.trim();
      const phoneValid = cleanPhone.replace(/[^\d]/g, '').length >= 6;

      if (cleanName && phoneValid) {
        el.summaryClientCell.innerHTML = `
          <div class="ticket-value-group">
            <div class="ticket-value-stack">
              <span class="ticket-value-main">${escapeHtml(cleanName)}</span>
              <span class="ticket-value-sub mono">${escapeHtml(cleanPhone)}</span>
            </div>
            <button type="button" class="ticket-edit-btn" data-quick-edit="client">Editar</button>
          </div>
        `;
      } else if (cleanName) {
        el.summaryClientCell.innerHTML = `
          <div class="ticket-value-group">
            <span class="ticket-value-main">${escapeHtml(cleanName)}</span>
            <button type="button" class="ticket-add-btn" data-quick-edit="client">+ Teléfono</button>
          </div>
        `;
      } else {
        el.summaryClientCell.innerHTML = '<button type="button" class="ticket-add-btn" data-quick-edit="client">+ Llenar</button>';
      }
    }

    // Notas (opcional)
    if (el.summaryNotesCell) {
      const trimmed = state.clientNotes.trim();
      const shortNote = trimmed.length > 34 ? `${trimmed.slice(0, 34)}…` : trimmed;
      el.summaryNotesCell.innerHTML = shortNote
        ? `<div class="ticket-value-group"><span class="ticket-value-sub">${escapeHtml(shortNote)}</span><button type="button" class="ticket-edit-btn" data-quick-edit="notes">Editar</button></div>`
        : '<button type="button" class="ticket-add-btn ticket-add-btn-subtle" data-quick-edit="notes">+ Añadir</button>';
    }

    if (state.wizardStepKey === 'review') {
      renderWizardReadyChecklist();
    }
  }

  /* =========================================================================
     POPUPS ESPECÍFICOS DE EDICIÓN RÁPIDA DESDE LA TARJETA DE RESUMEN
  ========================================================================= */
  function openQuickEditModal(field) {
    if (!el.quickEditModal) return;
    state.quickEditField = field;
    if (field === 'date') {
      const baseDate = state.selectedDate || findFirstAvailableDate(today);
      state.quickViewYear = baseDate.getFullYear();
      state.quickViewMonth = baseDate.getMonth();
    }
    renderQuickEditModal();
    openModalEl(el.quickEditModal);
  }

  function closeQuickEditAndSync(fromField = null) {
    closeModalEl(el.quickEditModal);
    state.quickEditField = null;
    showBookingAlert('');
    renderBookingServices();
    renderStaffSelector();
    renderQuickDates();
    renderCalendar();
    renderTimeSlots();
    renderSummary();

    const nextStep = getFirstIncompleteStep();
    if (nextStep === 'review') {
      goToWizardStep('review', 'forward', { scrollToSummary: false });
      highlightSummaryTicket(false);
    } else if (fromField && state.wizardStepKey === fromField) {
      goToWizardStep(nextStep, 'forward');
    } else {
      renderWizardUi();
    }
  }

  function renderQuickEditModal() {
    const field = state.quickEditField;
    const currency = (state.business && state.business.currency) || 'CUP';
    const staffLabel = (state.business && state.business.staffLabelSingular) || 'Barbero';

    if (field === 'service') {
      el.quickEditEyebrow.textContent = 'RESUMEN · SERVICIO';
      el.quickEditTitle.textContent = 'Elige tu servicio';
      el.quickEditDesc.textContent = 'Toca el servicio que deseas agendar para añadirlo al resumen.';

      if (state.services.length === 0) {
        el.quickEditBody.innerHTML = '<div class="slots-status-msg">Cargando servicios…</div>';
        return;
      }

      el.quickEditBody.innerHTML = `
        <div class="quick-service-list">
          ${state.services.map((service) => {
            const isSelected = service.id === state.selectedServiceId;
            return `
              <button type="button" class="service-option ${isSelected ? 'is-selected' : ''}" data-quick-select-service="${service.id}">
                <span class="service-option-top">
                  <span class="service-option-name">${escapeHtml(service.name)}</span>
                  <span class="service-option-price">${Number(service.price)} ${escapeHtml(currency)}</span>
                </span>
                <span class="service-option-sub">${escapeHtml(service.description)} · ~${service.durationMinutes} min</span>
              </button>
            `;
          }).join('')}
        </div>
      `;
      return;
    }

    if (field === 'extras') {
      const current = getSelectedService();
      const extraServices = current && current.allowExtraAddons
        ? state.services.filter((s) => s.isExtra && s.id !== current.id)
        : [];
      el.quickEditEyebrow.textContent = 'RESUMEN · COMPLEMENTOS';
      el.quickEditTitle.textContent = 'Añadir complementos';
      el.quickEditDesc.textContent = current
        ? `Complementos opcionales para ${current.name}.`
        : 'Primero selecciona un servicio.';

      if (!current || extraServices.length === 0) {
        el.quickEditBody.innerHTML = `
          <div class="quick-empty-box">
            <span>Este servicio no tiene complementos adicionales disponibles.</span>
            <button type="button" class="btn btn-primary btn-sm" data-quick-edit="service">Cambiar servicio</button>
          </div>
        `;
        return;
      }

      el.quickEditBody.innerHTML = `
        <form id="quickExtrasForm" class="quick-edit-form">
          <div class="addon-extras-list">
            ${extraServices.map((extra) => {
              const checked = state.selectedExtraIds.has(extra.id);
              return `
                <label class="addon-toggle">
                  <input type="checkbox" name="quickExtra" value="${extra.id}" ${checked ? 'checked' : ''} />
                  <span class="addon-check" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M2.5 6.2L4.9 8.6L9.5 3.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </span>
                  <span class="addon-copy">
                    <strong>${escapeHtml(extra.name)}</strong>
                    <span>${escapeHtml(extra.description)}</span>
                  </span>
                  <span class="addon-price mono">+${Number(extra.price)} ${escapeHtml(currency)}</span>
                </label>
              `;
            }).join('')}
          </div>
          <div class="quick-edit-actions">
            <button type="submit" class="btn btn-primary btn-block">Guardar complementos</button>
          </div>
        </form>
      `;
      return;
    }

    if (field === 'staff') {
      el.quickEditEyebrow.textContent = `RESUMEN · ${staffLabel.toUpperCase()}`;
      el.quickEditTitle.textContent = `Elige tu ${staffLabel.toLowerCase()}`;
      el.quickEditDesc.textContent = 'Selecciona con quién prefieres atenderte.';

      const anyBtn = `
        <button type="button" class="staff-option ${state.selectedStaffId === 'ANY' ? 'is-selected' : ''}" data-quick-select-staff="ANY">
          <span class="staff-option-name">Cualquier disponible</span>
          <span class="staff-option-sub">Te asignamos el primer ${escapeHtml(staffLabel.toLowerCase())} libre</span>
        </button>
      `;
      el.quickEditBody.innerHTML = `
        <div class="quick-service-list">
          ${anyBtn}
          ${state.staff.map((st) => `
            <button type="button" class="staff-option ${state.selectedStaffId === st.id ? 'is-selected' : ''}" data-quick-select-staff="${st.id}">
              <span class="staff-option-name">${escapeHtml(st.name)}</span>
              <span class="staff-option-sub">${escapeHtml(st.specialty || 'Disponible con cita previa')}</span>
            </button>
          `).join('')}
        </div>
      `;
      return;
    }

    if (field === 'date') {
      el.quickEditEyebrow.textContent = 'RESUMEN · FECHA';
      el.quickEditTitle.textContent = 'Selecciona el día';
      el.quickEditDesc.textContent = 'Elige una fecha disponible en el calendario.';

      const quickOptions = [];
      const maxDays = Math.min((state.business && state.business.maxDaysAhead) || 30, 14);
      for (let offset = 0; offset <= maxDays && quickOptions.length < 3; offset++) {
        const candidate = addDays(today, offset);
        if (!isDateSelectable(candidate)) continue;
        if (offset === 0 && getAvailableSlotsForDate(candidate).length === 0) continue;
        const label = offset === 0 ? 'Hoy' : offset === 1 ? 'Mañana' : DAYS_LONG_ES[candidate.getDay()];
        quickOptions.push({ label, date: candidate, iso: API.toIsoDate(candidate) });
      }

      const year = state.quickViewYear;
      const month = state.quickViewMonth;
      const maxDate = getMaxDate();
      const prevDisabled = year === today.getFullYear() && month === today.getMonth();
      const nextDisabled = year > maxDate.getFullYear() || (year === maxDate.getFullYear() && month >= maxDate.getMonth());
      const firstDay = new Date(year, month, 1);
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const startOffset = (firstDay.getDay() + 6) % 7;

      const dayCells = [];
      for (let i = 0; i < startOffset; i++) dayCells.push('<span class="cal-day-empty" aria-hidden="true"></span>');
      for (let day = 1; day <= daysInMonth; day++) {
        const cellDate = new Date(year, month, day);
        const selectable = isDateSelectable(cellDate);
        const isSelected = isSameDay(cellDate, state.selectedDate);
        const cls = ['cal-day'];
        if (isSameDay(cellDate, today)) cls.push('is-today');
        if (isSelected) cls.push('is-selected');
        dayCells.push(`
          <button type="button" class="${cls.join(' ')}" data-quick-select-date="${API.toIsoDate(cellDate)}"
            ${!selectable ? 'disabled aria-disabled="true"' : ''} aria-pressed="${isSelected}">
            ${day}
          </button>
        `);
      }

      el.quickEditBody.innerHTML = `
        <div class="quick-dates">
          ${quickOptions.map((opt) => `
            <button type="button" class="quick-date-pill ${isSameDay(opt.date, state.selectedDate) ? 'is-selected' : ''}" data-quick-select-date="${opt.iso}">
              ${opt.label} · ${opt.date.getDate()} ${MONTHS_SHORT_ES[opt.date.getMonth()]}
            </button>
          `).join('')}
        </div>
        <div class="calendar-card">
          <div class="calendar-header">
            <button type="button" class="cal-nav-btn" data-quick-cal-nav="prev" ${prevDisabled ? 'disabled' : ''} aria-label="Mes anterior">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M10 3.5L5.5 8L10 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <div class="calendar-month-label">${MONTHS_ES[month]} ${year}</div>
            <button type="button" class="cal-nav-btn" data-quick-cal-nav="next" ${nextDisabled ? 'disabled' : ''} aria-label="Mes siguiente">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
          <div class="calendar-weekdays" aria-hidden="true">
            <span>Lu</span><span>Ma</span><span>Mi</span><span>Ju</span><span>Vi</span><span>Sá</span><span>Do</span>
          </div>
          <div class="calendar-days">${dayCells.join('')}</div>
        </div>
      `;
      return;
    }

    if (field === 'time') {
      el.quickEditEyebrow.textContent = 'RESUMEN · HORARIO';
      el.quickEditTitle.textContent = 'Elige la hora';

      if (!state.selectedDate) {
        el.quickEditDesc.textContent = 'Necesitamos saber qué día vendrás para mostrarte las horas libres.';
        el.quickEditBody.innerHTML = `
          <div class="quick-empty-box">
            <span>Aún no has elegido una fecha.</span>
            <button type="button" class="btn btn-primary" data-quick-edit="date">Elegir día primero →</button>
          </div>
        `;
        return;
      }

      const isoDate = API.toIsoDate(state.selectedDate);
      const allSlots = getAllPossibleSlotsForDate(state.selectedDate);
      const availCount = allSlots.filter((t) => isSlotAvailable(isoDate, t)).length;
      el.quickEditDesc.textContent = `Turnos disponibles para el ${formatDateDisplay(state.selectedDate)}.`;

      if (availCount === 0) {
        el.quickEditBody.innerHTML = `
          <div class="quick-empty-box">
            <span>No quedan horarios libres para esta fecha.</span>
            <button type="button" class="btn btn-outline" data-quick-edit="date">Cambiar día</button>
          </div>
        `;
        return;
      }

      el.quickEditBody.innerHTML = `
        <div class="time-groups">
          ${API.groupSlotsByPeriod(allSlots).map((group) => `
            <div class="time-group">
              <p class="time-group-label">${group.label}</p>
              <div class="time-slots-grid">
                ${group.slots.map((slot) => {
                  const avail = isSlotAvailable(isoDate, slot);
                  const selected = state.selectedTime === slot && avail;
                  return `<button type="button" class="time-slot ${selected ? 'is-selected' : ''}" data-quick-select-time="${slot}" ${!avail ? 'disabled aria-disabled="true"' : ''}>${API.formatTime12h(slot)}</button>`;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
      return;
    }

    if (field === 'client') {
      el.quickEditEyebrow.textContent = 'RESUMEN · TUS DATOS';
      el.quickEditTitle.textContent = 'Datos para tu cita';
      el.quickEditDesc.textContent = 'Completa tu nombre y teléfono para reservar tu turno.';

      const authNotice = !state.customer
        ? `<div class="booking-account-bar">
             <div class="booking-account-copy">¿Tienes cuenta? Inicia sesión para autocompletar y sumar en campañas.</div>
             <button type="button" class="booking-account-action" data-quick-open-auth="login">Iniciar sesión →</button>
           </div>`
        : '';

      el.quickEditBody.innerHTML = `
        ${authNotice}
        <form id="quickClientForm" class="quick-edit-form" novalidate>
          <div class="field">
            <label for="quickClientName" class="field-label">Nombre completo</label>
            <input type="text" id="quickClientName" class="field-input" value="${escapeHtml(state.clientName)}" placeholder="Ej. Carlos Mendoza" autocomplete="name" required />
            <span class="field-error" id="quickClientNameError" aria-live="polite"></span>
          </div>
          <div class="field">
            <label for="quickClientPhone" class="field-label">Teléfono / WhatsApp</label>
            <input type="tel" id="quickClientPhone" class="field-input mono" value="${escapeHtml(state.clientPhone)}" placeholder="+53 5XXX XXXX" autocomplete="tel" required />
            <span class="field-error" id="quickClientPhoneError" aria-live="polite"></span>
          </div>
          <div class="field">
            <label for="quickClientNotes" class="field-label">Notas del corte <span class="optional-tag">(opcional)</span></label>
            <textarea id="quickClientNotes" class="field-input field-textarea" rows="2" placeholder="Ej. Degradado medio...">${escapeHtml(state.clientNotes)}</textarea>
          </div>
          <div class="quick-edit-actions">
            <button type="submit" class="btn btn-primary btn-block">Guardar datos</button>
          </div>
        </form>
      `;
      setTimeout(() => document.getElementById('quickClientName')?.focus(), 60);
      return;
    }

    if (field === 'notes') {
      el.quickEditEyebrow.textContent = 'RESUMEN · OPCIONAL';
      el.quickEditTitle.textContent = 'Notas del corte';
      el.quickEditDesc.textContent = 'Añade preferencias o indicaciones especiales para tu cita.';

      el.quickEditBody.innerHTML = `
        <form id="quickNotesForm" class="quick-edit-form" novalidate>
          <div class="field">
            <label for="quickOnlyNotes" class="field-label">Notas del corte <span class="optional-tag">(opcional)</span></label>
            <textarea id="quickOnlyNotes" class="field-input field-textarea" rows="3" placeholder="Ej. Degradado medio, dejar un poco de volumen arriba...">${escapeHtml(state.clientNotes)}</textarea>
          </div>
          <div class="quick-edit-actions">
            <button type="submit" class="btn btn-primary btn-block">Guardar</button>
          </div>
        </form>
      `;
      setTimeout(() => document.getElementById('quickOnlyNotes')?.focus(), 60);
    }
  }

  function openCouponQrModal(coupon) {
    if (!coupon || !el.couponQrModal) return;
    state.activeQrCoupon = coupon;

    if (el.couponQrDiscount) el.couponQrDiscount.textContent = `${Number(coupon.discountValue)}% OFF`;
    if (el.couponQrTitle) el.couponQrTitle.textContent = coupon.title || 'Cupón de descuento';
    if (el.couponQrDesc) el.couponQrDesc.textContent = coupon.description || 'Muestra este QR al administrador al pagar.';
    if (el.couponQrCode) el.couponQrCode.textContent = coupon.code;
    if (el.couponQrMeta) {
      el.couponQrMeta.textContent = coupon.expiresAtUtc
        ? `Vence: ${new Date(coupon.expiresAtUtc).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}`
        : 'Sin fecha de vencimiento';
    }

    if (el.couponQrCanvasWrap) {
      if (typeof window.qrcode === 'function') {
        const qr = window.qrcode(0, 'M');
        qr.addData(coupon.qrToken);
        qr.make();
        el.couponQrCanvasWrap.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 });
      } else {
        el.couponQrCanvasWrap.innerHTML = `<span class="mono">${escapeHtml(coupon.code)}</span>`;
      }
    }

    openModalEl(el.couponQrModal);
  }

  /* =========================================================================
     EVENTOS DE CUENTA CLIENTE Y CAMPAÑAS
  ========================================================================= */
  async function openAuthOrProfile(defaultTab = 'login') {
    if (state.customer) {
      renderProfileModal();
      openModalEl(el.customerProfileModal);
      // Refrescar sellos de tarjeta 10 cortes, campañas, citas, cupones y renovar token en segundo plano
      if (state.customerToken) {
        try {
          const me = await API.customerMe(state.customerToken);
          applyCustomerMePayload(me);
          updateCustomerUi();
          renderCampaignsSection();
          renderProfileModal();
        } catch (err) {
          if (err && err.status === 401) {
            state.customerToken = '';
            state.customer = null;
            state.customerBookings = [];
            state.customerCoupons = [];
            clearStoredCustomerSession();
            closeModalEl(el.customerProfileModal);
            updateCustomerUi();
          }
        }
      }
      return;
    }
    if (state.pendingReferralCode && el.custRegReferralCode && !el.custRegReferralCode.value.trim()) {
      el.custRegReferralCode.value = state.pendingReferralCode;
    }
    updateCustomerUi();
    setAuthTab(defaultTab);
    el.custLoginError.textContent = '';
    el.custRegError.textContent = '';
    openModalEl(el.customerAuthModal);
  }

  function setAuthTab(tab) {
    document.querySelectorAll('[data-auth-tab]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-auth-tab') === tab);
    });
    el.customerLoginForm.hidden = tab !== 'login';
    el.customerRegisterForm.hidden = tab !== 'register';
  }

  async function completeAuthSuccess(authRes) {
    state.customerToken = authRes.token;
    state.customer = authRes.customer;
    state.pendingReferralCode = '';
    if (el.custRegReferralCode) el.custRegReferralCode.value = '';
    clearUrlReferralParam();
    persistCustomerToken(authRes.token);
    saveCachedCustomerSnapshot(state.customer, state.customerBookings, state.customerCoupons);
    closeModalEl(el.customerAuthModal);
    applyCustomerAutofill();

    if (state.pendingEnrollCampaignId) {
      const cid = state.pendingEnrollCampaignId;
      state.pendingEnrollCampaignId = null;
      try {
        await API.enrollCampaign(state.customerToken, cid);
      } catch { /* si ya está inscrito o autoEnroll, continuar */ }
    }

    await syncCustomerSession();
  }

  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setAuthTab(btn.getAttribute('data-auth-tab')));
  });

  el.customerAccountBtn.addEventListener('click', () => openAuthOrProfile('login'));
  el.mobileCustomerBtn.addEventListener('click', () => {
    toggleMobileMenu(true);
    openAuthOrProfile('login');
  });
  el.campaignsAuthCta.addEventListener('click', () => openAuthOrProfile('register'));
  el.bookingAccountActionBtn.addEventListener('click', () => openAuthOrProfile('login'));
  el.closeAuthModalBtn.addEventListener('click', () => closeModalEl(el.customerAuthModal));
  el.closeProfileModalBtn.addEventListener('click', () => closeModalEl(el.customerProfileModal));

  el.customerLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.custLoginError.textContent = '';
    el.custLoginSubmitBtn.disabled = true;
    try {
      const res = await API.customerLogin(CONFIG.TENANT_SLUG, {
        email: el.custLoginEmail.value.trim(),
        password: el.custLoginPassword.value,
      });
      await completeAuthSuccess(res);
    } catch (err) {
      el.custLoginError.textContent = err.message || 'Correo o contraseña incorrectos.';
    } finally {
      el.custLoginSubmitBtn.disabled = false;
    }
  });

  el.customerRegisterForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.custRegError.textContent = '';
    el.custRegSubmitBtn.disabled = true;
    try {
      const refVal = (el.custRegReferralCode?.value || '').trim().toUpperCase() || null;
      const res = await API.customerRegister(CONFIG.TENANT_SLUG, {
        fullName: el.custRegName.value.trim(),
        email: el.custRegEmail.value.trim(),
        phone: el.custRegPhone.value.trim(),
        password: el.custRegPassword.value,
        referralCode: refVal,
      });
      state.pendingReferralCode = '';
      clearUrlReferralParam();
      await completeAuthSuccess(res);
      if (res.welcomeCoupon) {
        showSiteToast(`🎟 ¡Bienvenido! Recibiste un cupón de ${Number(res.welcomeCoupon.discountValue)}% OFF en tu bolsa.`);
      }
    } catch (err) {
      el.custRegError.textContent = err.message || 'No se pudo crear la cuenta.';
    } finally {
      el.custRegSubmitBtn.disabled = false;
    }
  });

  el.customerLogoutBtn.addEventListener('click', async () => {
    state.customerToken = '';
    state.customer = null;
    state.customerBookings = [];
    state.customerCoupons = [];
    clearStoredCustomerSession();
    closeModalEl(el.customerProfileModal);
    updateCustomerUi();
    await loadBootstrap(true);
  });

  el.copyCouponCodeBtn?.addEventListener('click', async () => {
    if (!state.activeQrCoupon) return;
    await copyText(state.activeQrCoupon.code);
    el.copyCouponCodeBtn.textContent = '¡Copiado!';
    setTimeout(() => { el.copyCouponCodeBtn.textContent = 'Copiar código'; }, 2000);
  });

  el.closeCouponQrBtn?.addEventListener('click', () => closeModalEl(el.couponQrModal));
  el.couponQrDoneBtn?.addEventListener('click', () => closeModalEl(el.couponQrModal));

  el.copyRefCodeBtn.addEventListener('click', async () => {
    if (!state.customer) return;
    await copyText(buildReferralShareUrl(state.customer.referralCode));
    el.copyRefCodeBtn.textContent = '¡Enlace copiado!';
    setTimeout(() => { el.copyRefCodeBtn.textContent = 'Copiar enlace'; }, 2000);
  });

  /* =========================================================================
     EVENTOS DE RESERVA E INTERACCIÓN GENERAL
  ========================================================================= */
  function selectServiceById(serviceId, scrollToBooking = false, autoAdvance = true) {
    const found = state.services.find((s) => s.id === serviceId);
    if (!found) return;
    state.selectedServiceId = found.id;
    if (!found.allowExtraAddons) state.selectedExtraIds.clear();
    showBookingAlert('');
    renderBookingServices();
    renderSummary();
    renderWizardUi();

    if (scrollToBooking) {
      document.getElementById('reservar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const steps = getWizardSteps();
      const nextStep = steps[1] || 'date';
      goToWizardStep(nextStep, 'forward');
      return;
    }

    if (autoAdvance && state.wizardStepKey === 'service') {
      scheduleAutoAdvance('service', 220);
    }
  }

  function applySelectedDate(dateObj, autoAdvance = false) {
    state.selectedDate = stripTime(dateObj);
    state.viewYear = state.selectedDate.getFullYear();
    state.viewMonth = state.selectedDate.getMonth();
    const available = getAvailableSlotsForDate(state.selectedDate);
    if (!available.includes(state.selectedTime)) {
      state.selectedTime = '';
    }
    showBookingAlert('');
    renderQuickDates();
    renderCalendar();
    renderTimeSlots();
    renderSummary();
    renderWizardUi();

    if (autoAdvance && state.wizardStepKey === 'date') {
      scheduleAutoAdvance('date', 240);
    }
  }

  document.addEventListener('click', async (event) => {
    const loyaltyAuthBtn = event.target.closest('[data-open-loyalty-auth]');
    if (loyaltyAuthBtn) {
      openAuthOrProfile(loyaltyAuthBtn.getAttribute('data-open-loyalty-auth') || 'register');
      return;
    }

    const myWalletBtn = event.target.closest('[data-open-my-wallet]');
    if (myWalletBtn) {
      openAuthOrProfile('login');
      return;
    }

    const openQrBtn = event.target.closest('[data-open-coupon-qr]');
    if (openQrBtn) {
      const cid = openQrBtn.getAttribute('data-open-coupon-qr');
      let found = (state.customerCoupons || []).find((c) => c.id === cid);
      if (!found && state.customerToken) {
        await syncCustomerSession();
        found = (state.customerCoupons || []).find((c) => c.id === cid);
      }
      if (found) openCouponQrModal(found);
      return;
    }

    const joinBtn = event.target.closest('[data-join-campaign]');
    if (joinBtn) {
      const cid = joinBtn.getAttribute('data-join-campaign');
      if (!state.customer) {
        state.pendingEnrollCampaignId = cid;
        openAuthOrProfile('register');
        return;
      }
      joinBtn.disabled = true;
      try {
        await API.enrollCampaign(state.customerToken, cid);
        await syncCustomerSession();
      } catch (err) {
        showBookingAlert(err.message);
      } finally {
        joinBtn.disabled = false;
      }
      return;
    }

    const copyMyRef = event.target.closest('[data-copy-my-ref]');
    if (copyMyRef && state.customer) {
      await copyText(buildReferralShareUrl(state.customer.referralCode));
      const prev = copyMyRef.textContent;
      copyMyRef.textContent = '¡Enlace copiado!';
      setTimeout(() => { copyMyRef.textContent = prev; }, 2200);
      return;
    }

    // Navegación directa del stepper o links internos de paso
    const gotoStepBtn = event.target.closest('[data-goto-step]');
    if (gotoStepBtn) {
      const targetStep = gotoStepBtn.getAttribute('data-goto-step');
      const steps = getWizardSteps();
      const curIdx = steps.indexOf(state.wizardStepKey);
      const nextIdx = steps.indexOf(targetStep);
      goToWizardStep(targetStep, nextIdx < curIdx ? 'backward' : 'forward');
      return;
    }

    // Botones + Elegir / + Llenar / + Añadir / Cambiar en la tarjeta negra de resumen
    const quickEditBtn = event.target.closest('[data-quick-edit]');
    if (quickEditBtn) {
      const field = quickEditBtn.getAttribute('data-quick-edit');
      openQuickEditModal(field);
      return;
    }

    // Acciones dentro del modal de edición rápida (#quickEditModal)
    const quickOpenAuth = event.target.closest('[data-quick-open-auth]');
    if (quickOpenAuth) {
      closeModalEl(el.quickEditModal);
      state.quickEditField = null;
      openAuthOrProfile(quickOpenAuth.getAttribute('data-quick-open-auth') || 'login');
      return;
    }

    const quickServiceBtn = event.target.closest('[data-quick-select-service]');
    if (quickServiceBtn) {
      const sid = quickServiceBtn.getAttribute('data-quick-select-service');
      const found = state.services.find((s) => s.id === sid);
      if (found) {
        state.selectedServiceId = found.id;
        if (!found.allowExtraAddons) state.selectedExtraIds.clear();
        closeQuickEditAndSync('service');
      }
      return;
    }

    const quickStaffBtn = event.target.closest('[data-quick-select-staff]');
    if (quickStaffBtn) {
      state.selectedStaffId = quickStaffBtn.getAttribute('data-quick-select-staff');
      if (state.selectedDate && !isDateSelectable(state.selectedDate)) {
        state.selectedDate = null;
        state.selectedTime = '';
      } else if (state.selectedDate && state.selectedTime) {
        if (!getAvailableSlotsForDate(state.selectedDate).includes(state.selectedTime)) {
          state.selectedTime = '';
        }
      }
      closeQuickEditAndSync('staff');
      return;
    }

    const quickCalNav = event.target.closest('[data-quick-cal-nav]');
    if (quickCalNav && !quickCalNav.disabled) {
      const dir = quickCalNav.getAttribute('data-quick-cal-nav');
      if (dir === 'prev') {
        if (state.quickViewMonth === 0) { state.quickViewMonth = 11; state.quickViewYear -= 1; } else state.quickViewMonth -= 1;
      } else {
        if (state.quickViewMonth === 11) { state.quickViewMonth = 0; state.quickViewYear += 1; } else state.quickViewMonth += 1;
      }
      renderQuickEditModal();
      return;
    }

    const quickDateBtn = event.target.closest('[data-quick-select-date]');
    if (quickDateBtn && !quickDateBtn.disabled) {
      const picked = API.parseIsoDate(quickDateBtn.getAttribute('data-quick-select-date'));
      state.selectedDate = stripTime(picked);
      state.viewYear = state.selectedDate.getFullYear();
      state.viewMonth = state.selectedDate.getMonth();
      if (state.selectedTime && !getAvailableSlotsForDate(state.selectedDate).includes(state.selectedTime)) {
        state.selectedTime = '';
      }
      closeQuickEditAndSync('date');
      return;
    }

    const quickTimeBtn = event.target.closest('[data-quick-select-time]');
    if (quickTimeBtn && !quickTimeBtn.disabled) {
      state.selectedTime = quickTimeBtn.getAttribute('data-quick-select-time');
      closeQuickEditAndSync('time');
      return;
    }

    // Selección desde tarjetas del catálogo (Sección 01)
    const cardBtn = event.target.closest('[data-select-service]');
    if (cardBtn) { selectServiceById(cardBtn.getAttribute('data-select-service'), true, true); return; }

    // Selección dentro del Wizard (Paso 1: Servicio) -> avanza directo al siguiente paso
    const bookingServiceBtn = event.target.closest('[data-booking-service]');
    if (bookingServiceBtn) { selectServiceById(bookingServiceBtn.getAttribute('data-booking-service'), false, true); return; }

    // Selección de profesional (Paso opcional) -> avanza directo a Día
    const staffBtn = event.target.closest('[data-staff-id]');
    if (staffBtn) {
      state.selectedStaffId = staffBtn.getAttribute('data-staff-id');
      if (state.selectedDate && !isDateSelectable(state.selectedDate)) {
        state.selectedDate = null;
        state.selectedTime = '';
      } else if (state.selectedDate && state.selectedTime) {
        if (!getAvailableSlotsForDate(state.selectedDate).includes(state.selectedTime)) {
          state.selectedTime = '';
        }
      }
      renderStaffSelector();
      renderQuickDates();
      renderCalendar();
      renderTimeSlots();
      renderSummary();
      renderWizardUi();
      if (state.wizardStepKey === 'staff') scheduleAutoAdvance('staff', 220);
      return;
    }

    // Selección de fecha (accesos rápidos o calendario) -> avanza directo a Hora
    const quickPill = event.target.closest('[data-quick-iso]');
    if (quickPill) { applySelectedDate(API.parseIsoDate(quickPill.getAttribute('data-quick-iso')), true); return; }

    const dayBtn = event.target.closest('[data-day]');
    if (dayBtn && !dayBtn.disabled) {
      applySelectedDate(new Date(state.viewYear, state.viewMonth, parseInt(dayBtn.getAttribute('data-day'), 10)), true);
      return;
    }

    // Selección de hora -> avanza directo a Tus datos
    const slotBtn = event.target.closest('[data-time-slot]');
    if (slotBtn && !slotBtn.disabled) {
      state.selectedTime = slotBtn.getAttribute('data-time-slot');
      showBookingAlert('');
      renderTimeSlots();
      renderSummary();
      renderWizardUi();
      if (state.wizardStepKey === 'time') scheduleAutoAdvance('time', 220);
    }
  });

  // Formularios dentro de los popups rápidos (#quickEditModal)
  el.quickEditBody?.addEventListener('submit', (event) => {
    const form = event.target;
    if (!form || form.tagName !== 'FORM') return;
    event.preventDefault();

    if (form.id === 'quickExtrasForm') {
      state.selectedExtraIds.clear();
      form.querySelectorAll('input[name="quickExtra"]:checked').forEach((inp) => {
        state.selectedExtraIds.add(inp.value);
      });
      closeQuickEditAndSync('extras');
      return;
    }

    if (form.id === 'quickClientForm') {
      const nameEl = document.getElementById('quickClientName');
      const phoneEl = document.getElementById('quickClientPhone');
      const notesEl = document.getElementById('quickClientNotes');
      const nameErr = document.getElementById('quickClientNameError');
      const phoneErr = document.getElementById('quickClientPhoneError');

      const nameVal = (nameEl?.value || '').trim();
      const phoneVal = (phoneEl?.value || '').trim();
      let ok = true;
      if (nameErr) nameErr.textContent = '';
      if (phoneErr) phoneErr.textContent = '';
      nameEl?.classList.remove('has-error');
      phoneEl?.classList.remove('has-error');

      if (!nameVal) {
        nameEl?.classList.add('has-error');
        if (nameErr) nameErr.textContent = 'Ingresa tu nombre para identificar la cita.';
        ok = false;
      }
      if (!phoneVal || phoneVal.replace(/[^\d]/g, '').length < 6) {
        phoneEl?.classList.add('has-error');
        if (phoneErr) phoneErr.textContent = 'Ingresa un teléfono o WhatsApp válido.';
        ok = false;
      }
      if (!ok) {
        form.querySelector('.has-error')?.focus();
        return;
      }

      state.clientName = nameVal;
      state.clientPhone = phoneVal;
      state.clientNotes = notesEl?.value || '';

      el.clientName.value = state.clientName;
      el.clientPhone.value = state.clientPhone;
      el.clientNotes.value = state.clientNotes;
      el.clientName.classList.remove('has-error');
      el.clientPhone.classList.remove('has-error');
      el.clientNameError.textContent = '';
      el.clientPhoneError.textContent = '';

      closeQuickEditAndSync('client');
      return;
    }

    if (form.id === 'quickNotesForm') {
      const notesEl = document.getElementById('quickOnlyNotes');
      state.clientNotes = notesEl?.value || '';
      el.clientNotes.value = state.clientNotes;
      closeQuickEditAndSync('notes');
    }
  });

  // Botones Paso anterior / Siguiente / Ir al resumen
  el.wizardPrevBtn?.addEventListener('click', () => {
    const steps = getWizardSteps();
    const idx = steps.indexOf(state.wizardStepKey);
    if (idx > 0) goToWizardStep(steps[idx - 1], 'backward');
  });

  el.wizardNextBtn?.addEventListener('click', () => {
    const steps = getWizardSteps();
    const idx = steps.indexOf(state.wizardStepKey);
    if (state.wizardStepKey === 'client') {
      if (!validateClientStepInline()) return;
      goToWizardStep('review', 'forward', { scrollToSummary: true, focusConfirm: true });
      return;
    }
    if (idx >= 0 && idx < steps.length - 1) {
      goToWizardStep(steps[idx + 1], 'forward', { scrollToSummary: steps[idx + 1] === 'review' });
    }
  });

  el.wizardScrollSummaryBtn?.addEventListener('click', () => {
    highlightSummaryTicket(true);
    setTimeout(() => el.confirmBookingBtn?.focus({ preventScroll: true }), 300);
  });

  document.addEventListener('change', (event) => {
    const addonInput = event.target.closest('[data-extra-addon]');
    if (addonInput) {
      const id = addonInput.getAttribute('data-extra-addon');
      if (addonInput.checked) state.selectedExtraIds.add(id);
      else state.selectedExtraIds.delete(id);
      renderSummary();
    }
  });

  el.calPrevBtn.addEventListener('click', () => {
    if (state.viewMonth === 0) { state.viewMonth = 11; state.viewYear -= 1; } else state.viewMonth -= 1;
    renderCalendar();
  });
  el.calNextBtn.addEventListener('click', () => {
    if (state.viewMonth === 11) { state.viewMonth = 0; state.viewYear += 1; } else state.viewMonth += 1;
    renderCalendar();
  });

  el.clientName.addEventListener('input', (e) => {
    state.clientName = e.target.value;
    el.clientName.classList.remove('has-error');
    el.clientNameError.textContent = '';
    showBookingAlert('');
    renderSummary();
    renderWizardUi();
  });
  el.clientPhone.addEventListener('input', (e) => {
    state.clientPhone = e.target.value;
    el.clientPhone.classList.remove('has-error');
    el.clientPhoneError.textContent = '';
    showBookingAlert('');
    renderSummary();
    renderWizardUi();
  });
  el.clientNotes.addEventListener('input', (e) => {
    state.clientNotes = e.target.value;
    renderSummary();
  });

  // Si el usuario presiona Enter dentro del paso de Tus Datos, avanzar al resumen
  el.bookingForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state.wizardStepKey === 'client') {
      if (!validateClientStepInline()) return;
      goToWizardStep('review', 'forward', { scrollToSummary: true, focusConfirm: true });
      return;
    }
    handleBookingSubmit(e);
  });

  async function handleBookingSubmit(e) {
    if (e) e.preventDefault();
    if (state.isSubmitting) return;
    if (isBookingStillLocked(state.activeBooking)) {
      renderActiveBookingState();
      showSiteToast('Ya tienes una cita activa reservada.');
      return;
    }
    showBookingAlert('');

    const service = getSelectedService();
    if (!service) {
      showBookingAlert('Primero elige el servicio que deseas reservar.');
      openQuickEditModal('service');
      return;
    }
    if (state.staff.length >= 2 && !state.selectedStaffId) {
      const staffLabel = (state.business && state.business.staffLabelSingular) || 'barbero';
      showBookingAlert(`Elige un ${staffLabel.toLowerCase()} para continuar.`);
      openQuickEditModal('staff');
      return;
    }
    if (!state.selectedDate || !isDateSelectable(state.selectedDate)) {
      showBookingAlert('Selecciona el día para tu cita.');
      openQuickEditModal('date');
      return;
    }
    if (!state.selectedTime) {
      showBookingAlert('Selecciona una hora disponible para tu cita.');
      openQuickEditModal('time');
      return;
    }
    if (!state.clientName.trim() || !state.clientPhone.trim() || state.clientPhone.replace(/[^\d]/g, '').length < 6) {
      showBookingAlert('Completa tu nombre y teléfono para confirmar la cita.');
      openQuickEditModal('client');
      return;
    }

    const fechaIso = API.toIsoDate(state.selectedDate);
    const staffMemberId = state.staff.length === 1
      ? state.staff[0].id
      : (state.selectedStaffId === 'ANY' ? null : state.selectedStaffId);

    state.isSubmitting = true;
    const btnLabel = el.confirmBookingBtn.querySelector('.btn-label');
    el.confirmBookingBtn.classList.add('is-loading');
    el.confirmBookingBtn.disabled = true;
    if (btnLabel) btnLabel.textContent = 'Guardando cita…';

    try {
      const res = await API.createPublicBooking(CONFIG.TENANT_SLUG, {
        serviceId: service.id,
        extraServiceIds: Array.from(state.selectedExtraIds),
        staffMemberId,
        date: fechaIso,
        startTime: state.selectedTime,
        clientName: state.clientName.trim(),
        clientPhone: state.clientPhone.trim(),
        notes: state.clientNotes.trim() || null,
      }, state.customerToken || null);

      const booking = res.booking;
      if (!state.busyByStaffAndDate[booking.staffMemberId]) state.busyByStaffAndDate[booking.staffMemberId] = {};
      if (!state.busyByStaffAndDate[booking.staffMemberId][booking.date]) state.busyByStaffAndDate[booking.staffMemberId][booking.date] = [];
      state.busyByStaffAndDate[booking.staffMemberId][booking.date].push(booking.startTime);

      // Guardar cita activa en el cliente y ocultar el botón/formulario de reserva
      saveActiveBooking(booking);
      document.getElementById('reservar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

      // Mostrar notificación toast + popup modal de éxito garantizado
      showSiteToast(`✓ ¡Cita reservada con éxito! Código #${booking.code}`);
      openConfirmationModal(booking);

      state.selectedTime = '';
      state.clientNotes = '';
      el.clientNotes.value = '';
      renderTimeSlots();
      renderSummary();
      renderWizardUi();
      if (state.customerToken) syncCustomerSession();
    } catch (err) {
      if (err.code === 'ACTIVE_BOOKING_EXISTS' && err.data && err.data.existingBooking) {
        saveActiveBooking(err.data.existingBooking);
        showSiteToast(err.message);
        openConfirmationModal(err.data.existingBooking);
        return;
      }
      showBookingAlert(err.message || 'No se pudo agendar tu cita.');
      if (err.code === 'SLOT_TAKEN' || err.code === 'DAY_CLOSED') await loadBootstrap(true);
    } finally {
      state.isSubmitting = false;
      el.confirmBookingBtn.classList.remove('is-loading');
      el.confirmBookingBtn.disabled = false;
      if (btnLabel) btnLabel.textContent = 'Confirmar cita';
    }
  }

  el.confirmBookingBtn.addEventListener('click', handleBookingSubmit);
  el.activeBookingReceiptBtn?.addEventListener('click', () => {
    if (state.activeBooking) openConfirmationModal(state.activeBooking);
  });

  function openCancelBookingModal() {
    const b = state.activeBooking;
    if (!b) return;
    const todayIso = API.toIsoDate(new Date());
    const isSameDay = b.date === todayIso;
    const datePretty = formatDateDisplay(API.parseIsoDate(b.date));
    const timePretty = API.formatTime12h(b.startTime);

    if (el.cancelBookingSummary) {
      el.cancelBookingSummary.innerHTML = `Cita <strong>#${escapeHtml(b.code)}</strong> · ${escapeHtml(b.serviceName)} · <strong class="mono">${escapeHtml(datePretty)} (${escapeHtml(timePretty)})</strong>`;
    }

    if (el.cancelSameDayBanner) {
      el.cancelSameDayBanner.classList.toggle('is-danger', isSameDay);
      el.cancelSameDayBanner.classList.toggle('is-safe', !isSameDay);
      el.cancelSameDayBanner.innerHTML = isSameDay
        ? '<strong>⚠ Atención: estás cancelando el MISMO DÍA de tu cita.</strong><br/>Esta cancelación conlleva <strong>1 punto de infracción (-1 punto en campaña)</strong>, aplicado por el administrador.'
        : '<strong>✓ Cancelación con anticipación (sin penalización).</strong><br/>Como todavía no es el día de tu cita, puedes cancelar sin perder puntos en campañas.';
    }

    const needsPhoneCheck = !state.customerToken && !(b.clientPhone && String(b.clientPhone).replace(/[^\d]/g, '').length >= 6);
    if (el.cancelPhoneField) el.cancelPhoneField.hidden = !needsPhoneCheck;
    if (el.cancelPhoneInput) el.cancelPhoneInput.value = '';
    if (el.cancelReasonInput) el.cancelReasonInput.value = '';
    if (el.cancelBookingError) el.cancelBookingError.textContent = '';

    const lbl = el.confirmCancelBookingBtn?.querySelector('.btn-label');
    if (lbl) lbl.textContent = isSameDay ? 'Entiendo, cancelar hoy' : 'Sí, cancelar mi cita';

    openModalEl(el.cancelBookingModal);
  }

  el.activeCancelBookingBtn?.addEventListener('click', openCancelBookingModal);
  el.closeCancelModalBtn?.addEventListener('click', () => closeModalEl(el.cancelBookingModal));
  el.cancelKeepBtn?.addEventListener('click', () => closeModalEl(el.cancelBookingModal));

  el.cancelBookingForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = state.activeBooking;
    if (!b || !b.code) return;

    const phoneToSend = (el.cancelPhoneInput && !el.cancelPhoneField.hidden ? el.cancelPhoneInput.value.trim() : '')
      || b.clientPhone
      || (state.customer && state.customer.phone)
      || '';
    const reason = (el.cancelReasonInput?.value || '').trim() || null;

    if (el.cancelBookingError) el.cancelBookingError.textContent = '';
    el.confirmCancelBookingBtn.disabled = true;
    const lbl = el.confirmCancelBookingBtn.querySelector('.btn-label');
    if (lbl) lbl.textContent = 'Cancelando…';

    try {
      const res = await API.cancelPublicBooking(
        CONFIG.TENANT_SLUG,
        b.code,
        { clientPhone: phoneToSend || null, reason },
        state.customerToken || null
      );
      closeModalEl(el.cancelBookingModal);
      savePushMeta('', '');
      clearActiveBooking();
      showSiteToast(res.message || `Cita #${b.code} cancelada.`);
      await loadBootstrap(false);
      if (state.customerToken) await syncCustomerSession();
    } catch (err) {
      if (el.cancelBookingError) el.cancelBookingError.textContent = err.message || 'No se pudo cancelar la cita.';
      if (err && err.status === 403 && el.cancelPhoneField) {
        el.cancelPhoneField.hidden = false;
        el.cancelPhoneInput?.focus();
      }
    } finally {
      el.confirmCancelBookingBtn.disabled = false;
      if (lbl) lbl.textContent = 'Sí, cancelar mi cita';
    }
  });

  el.activePushEnableBtn?.addEventListener('click', () => {
    if (state.activeBooking) enableMobilePushReminders(state.activeBooking);
  });
  el.activePushTestBtn?.addEventListener('click', () => {
    if (state.activeBooking) sendTestPushReminder(state.activeBooking);
  });
  el.activePushDisableBtn?.addEventListener('click', () => {
    if (state.activeBooking) disableMobilePushReminders(state.activeBooking);
  });
  el.activeCalendarBtn?.addEventListener('click', () => {
    if (state.activeBooking) downloadBookingCalendarIcs(state.activeBooking);
  });
  el.modalPushEnableBtn?.addEventListener('click', () => {
    const b = state.lastModalBooking || state.activeBooking;
    if (b) enableMobilePushReminders(b);
  });
  el.modalCalendarBtn?.addEventListener('click', () => {
    const b = state.lastModalBooking || state.activeBooking;
    if (b) downloadBookingCalendarIcs(b);
  });

  function openConfirmationModal(booking) {
    state.lastModalBooking = booking;
    const datePretty = formatDateDisplay(API.parseIsoDate(booking.date));
    const timePretty = API.formatTime12h(booking.startTime);
    const staffLabel = (state.business && state.business.staffLabelSingular) || 'Barbero';

    if (el.modalBookingCode) el.modalBookingCode.textContent = `#${booking.code}`;

    const rows = [
      ['Código', `#${escapeHtml(booking.code)}`],
      ['Servicio', escapeHtml(booking.serviceName)],
      ...(state.staff.length >= 2 && booking.staffName ? [[staffLabel, escapeHtml(booking.staffName)]] : []),
      ['Día', datePretty],
      ['Hora', timePretty],
      ['Cliente', escapeHtml(booking.clientName || 'Registrado')],
      ...(booking.clientPhone ? [['Teléfono', escapeHtml(booking.clientPhone)]] : []),
      ['Total estimado', API.formatMoney(booking.totalPrice, booking.currency || 'CUP')],
    ];
    if (booking.notes) rows.push(['Notas', escapeHtml(booking.notes)]);

    el.modalSummaryContent.innerHTML = rows.map(([k, v]) => `
      <div class="modal-summary-row"><span>${k}</span><strong>${v}</strong></div>
    `).join('');

    if (el.modalWhatsappBtn) el.modalWhatsappBtn.href = buildBookingWhatsAppUrl(booking);
    syncPushStatusUi();
    openModalEl(el.bookingModal);
  }

  el.closeModalBtn.addEventListener('click', () => closeModalEl(el.bookingModal));
  el.modalOkBtn.addEventListener('click', () => closeModalEl(el.bookingModal));
  el.closeQuickEditBtn?.addEventListener('click', () => {
    closeModalEl(el.quickEditModal);
    state.quickEditField = null;
  });
  [el.bookingModal, el.customerAuthModal, el.customerProfileModal, el.quickEditModal, el.couponQrModal, el.cancelBookingModal].forEach((m) => {
    m?.addEventListener('click', (e) => {
      if (e.target === m) {
        closeModalEl(m);
        if (m === el.quickEditModal) state.quickEditField = null;
      }
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    [el.bookingModal, el.customerAuthModal, el.customerProfileModal, el.quickEditModal, el.couponQrModal, el.cancelBookingModal].forEach((m) => {
      if (m?.classList.contains('is-open')) {
        closeModalEl(m);
        if (m === el.quickEditModal) state.quickEditField = null;
      }
    });
  });

  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch {}
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(temp);
    temp.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    document.body.removeChild(temp);
    return ok;
  }

  el.copyAddressBtn?.addEventListener('click', async () => {
    const fullAddress = state.business
      ? [state.business.address, state.business.addressDetails].filter(Boolean).join(', ')
      : 'Rodríguez #73, Apartamento 5, entre Rabí y San Indalecio, Santo Suárez';
    const copied = await copyText(fullAddress);
    if (el.copyAddressLabel) {
      el.copyAddressLabel.textContent = copied ? 'Dirección copiada' : fullAddress;
      setTimeout(() => { el.copyAddressLabel.textContent = 'Copiar dirección'; }, 2200);
    }
  });

  window.addEventListener('scroll', () => {
    el.header.classList.toggle('is-scrolled', window.scrollY > 12);
  }, { passive: true });

  function toggleMobileMenu(forceClose = false) {
    const isOpen = forceClose ? false : !el.mobileDrawer.classList.contains('is-open');
    el.mobileDrawer.classList.toggle('is-open', isOpen);
    el.mobileDrawer.setAttribute('aria-hidden', String(!isOpen));
    el.menuToggle.setAttribute('aria-expanded', String(isOpen));
    document.body.style.overflow = isOpen ? 'hidden' : '';
  }
  el.menuToggle.addEventListener('click', () => toggleMobileMenu());
  el.mobileDrawer.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => toggleMobileMenu(true)));

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });
    document.querySelectorAll('.reveal').forEach((node) => observer.observe(node));
  } else {
    document.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'));
  }

  if (el.footerYear) el.footerYear.textContent = String(today.getFullYear());

  // Capturar código de referido de enlace ?ref=... (SOLO para crear cuenta nueva, nunca en reservas ni cuentas ya creadas)
  const urlRef = new URLSearchParams(window.location.search).get('ref');
  if (urlRef) {
    const cleanRef = urlRef.trim().toUpperCase();
    if (cleanRef) {
      state.pendingReferralCode = cleanRef;
      if (el.custRegReferralCode) {
        el.custRegReferralCode.value = cleanRef;
      }
    }
  }

  function processIncomingReferralInvite() {
    if (state.handledUrlRef || !state.pendingReferralCode) return;
    state.handledUrlRef = true;

    if (state.customer) {
      // Quienes ya tienen cuenta creada NO pueden usar un enlace de referido
      state.pendingReferralCode = '';
      if (el.custRegReferralCode) el.custRegReferralCode.value = '';
      clearUrlReferralParam();
      updateCustomerUi();
      showSiteToast('Ya tienes cuenta creada. Los enlaces de referido solo aplican al crear una cuenta nueva.');
      return;
    }

    // Visitante sin cuenta: abrir directamente el modal de Crear Cuenta con el código aplicado
    if (el.custRegReferralCode) {
      el.custRegReferralCode.value = state.pendingReferralCode;
    }
    updateCustomerUi();
    openAuthOrProfile('register');
  }

  // Mantener la sesión fresca y renovada al recuperar conexión o volver a abrir la app en el celular
  window.addEventListener('online', () => {
    if (state.customerToken) syncCustomerSession();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.customerToken) {
      if (Date.now() - state.lastSessionSyncAt > 30000) {
        syncCustomerSession();
      }
    }
  });

  loadSavedPushMeta();
  registerPushServiceWorker();
  state.activeBooking = loadSavedActiveBooking();
  hydrateCustomerFromCacheIfNeeded();
  updateCustomerUi();
  renderActiveBookingState();
  renderSummary();
  renderWizardUi();
  loadBootstrap(false).then(async () => {
    renderActiveBookingState();
    verifySavedActiveBookingWithApi();
    if (state.customerToken) {
      await syncCustomerSession();
    }
    processIncomingReferralInvite();
  });
})();
