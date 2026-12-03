/**
 * 3N1K Barber — Frontend público conectado a la API Multi-Tenant (.NET 10)
 * Soporta citas sin cuenta (invitado) y cuentas opcionales de clientes para
 * autocompletar datos, participar en campañas (rankings Top 3 / misiones) y referidos.
 */

(() => {
  'use strict';

  const CONFIG = window.APP_CONFIG;
  const API = window.PlatformAPI;
  const CUSTOMER_TOKEN_KEY = `bp_customer_jwt_${CONFIG.TENANT_SLUG || 'default'}`;
  const ACTIVE_BOOKING_KEY = `bp_active_booking_${CONFIG.TENANT_SLUG || 'default'}`;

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

    customerToken: localStorage.getItem(CUSTOMER_TOKEN_KEY) || '',
    customer: null,
    customerBookings: [],
    pendingEnrollCampaignId: null,
    activeBooking: null,
    toastTimer: null,

    isLoading: true,
    isSubmitting: false,

    selectedServiceId: null,
    selectedExtraIds: new Set(),
    selectedStaffId: 'ANY',
    selectedDate: new Date(today),
    viewYear: today.getFullYear(),
    viewMonth: today.getMonth(),
    selectedTime: '',
    clientName: '',
    clientPhone: '',
    clientReferralCode: '',
    clientNotes: '',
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
    clientReferralCode: document.getElementById('clientReferralCode'),
    clientNotes: document.getElementById('clientNotes'),
    clientNameError: document.getElementById('clientNameError'),
    clientPhoneError: document.getElementById('clientPhoneError'),
    summaryService: document.getElementById('summaryService'),
    summaryServiceNote: document.getElementById('summaryServiceNote'),
    summaryStaffRow: document.getElementById('summaryStaffRow'),
    summaryStaffLabel: document.getElementById('summaryStaffLabel'),
    summaryStaff: document.getElementById('summaryStaff'),
    summaryDate: document.getElementById('summaryDate'),
    summaryTime: document.getElementById('summaryTime'),
    summaryDuration: document.getElementById('summaryDuration'),
    summaryClient: document.getElementById('summaryClient'),
    summaryTotal: document.getElementById('summaryTotal'),
    copyAddressBtn: document.getElementById('copyAddressBtn'),
    copyAddressLabel: document.getElementById('copyAddressLabel'),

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
    custRegError: document.getElementById('custRegError'),
    custRegSubmitBtn: document.getElementById('custRegSubmitBtn'),

    customerProfileModal: document.getElementById('customerProfileModal'),
    closeProfileModalBtn: document.getElementById('closeProfileModalBtn'),
    profileModalTitle: document.getElementById('profileModalTitle'),
    profileContactLine: document.getElementById('profileContactLine'),
    customerLogoutBtn: document.getElementById('customerLogoutBtn'),
    profileReferralCode: document.getElementById('profileReferralCode'),
    copyRefCodeBtn: document.getElementById('copyRefCodeBtn'),
    shareRefWaBtn: document.getElementById('shareRefWaBtn'),
    profileCampaignsList: document.getElementById('profileCampaignsList'),
    profileBookingsList: document.getElementById('profileBookingsList'),

    footerYear: document.getElementById('footerYear'),
  };

  /* =========================================================================
     UTILIDADES
  ========================================================================= */
  function stripTime(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function isSameDay(a, b) {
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
    document.body.style.overflow = '';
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
    return state.services.find((s) => s.id === state.selectedServiceId) || state.services[0] || null;
  }

  function getSelectedExtras() {
    const service = getSelectedService();
    if (!service || !service.allowExtraAddons) return [];
    return state.services.filter((s) => s.isExtra && s.id !== service.id && state.selectedExtraIds.has(s.id));
  }

  function getActiveCandidateStaff() {
    if (state.staff.length === 0) return [];
    if (state.staff.length === 1) return [state.staff[0]];
    if (state.selectedStaffId === 'ANY') return state.staff;
    const found = state.staff.find((s) => s.id === state.selectedStaffId);
    return found ? [found] : state.staff;
  }

  function getMaxDate() {
    return addDays(today, (state.business && state.business.maxDaysAhead) || 30);
  }

  function getAllPossibleSlotsForDate(dateObj) {
    if (!state.business) return [];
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
    if (!state.business) return false;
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
    if (!isDateSelectable(dateObj)) return [];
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
     SESIÓN DE CLIENTE (OPCIONAL) Y AUTOCOMPLETADO
  ========================================================================= */
  async function syncCustomerSession() {
    if (!state.customerToken) {
      state.customer = null;
      state.customerBookings = [];
      updateCustomerUi();
      return;
    }

    try {
      const me = await API.customerMe(state.customerToken);
      state.customer = me.customer;
      state.customerBookings = me.bookings || [];
      if (me.campaigns) state.campaigns = me.campaigns;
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
    } catch {
      state.customerToken = '';
      state.customer = null;
      state.customerBookings = [];
      localStorage.removeItem(CUSTOMER_TOKEN_KEY);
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
  }

  function updateCustomerUi() {
    const loggedIn = Boolean(state.customer);
    const firstName = loggedIn ? state.customer.fullName.split(' ')[0] : '';

    if (el.customerAccountDot) el.customerAccountDot.hidden = !loggedIn;
    if (el.customerAccountLabel) el.customerAccountLabel.textContent = loggedIn ? firstName : 'Mi cuenta';
    if (el.mobileCustomerLabel) {
      el.mobileCustomerLabel.textContent = loggedIn ? `Mi cuenta (${firstName})` : 'Mi cuenta / Participar';
    }
    if (el.campaignsAuthCta) el.campaignsAuthCta.hidden = loggedIn;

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

  function renderProfileModal() {
    if (!state.customer) return;
    const currency = (state.business && state.business.currency) || 'CUP';
    const bizName = (state.business && state.business.name) || '3N1K Barber';

    el.profileModalTitle.textContent = state.customer.fullName;
    el.profileContactLine.textContent = `${state.customer.email} · ${state.customer.phone}`;
    el.profileReferralCode.textContent = state.customer.referralCode;

    const shareUrl = `${window.location.origin}${window.location.pathname}?ref=${encodeURIComponent(state.customer.referralCode)}`;
    const shareText = `Te invito a ${bizName}. Si reservas cita usa mi código de acompañante ${state.customer.referralCode} aquí: ${shareUrl}`;
    el.shareRefWaBtn.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

    // Progreso en campañas
    if (state.campaigns.length === 0) {
      el.profileCampaignsList.innerHTML = '<div class="profile-item"><span>No hay campañas activas en este momento.</span></div>';
    } else {
      el.profileCampaignsList.innerHTML = state.campaigns.map((c) => {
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

    // Mis citas recientes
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
      state.busyByStaffAndDate = data.busyByStaffAndDate || {};
      state.closedDates = new Set(data.closedDates || []);
      state.closedDatesByStaff = data.closedDatesByStaff || {};

      if (!preserveSelection || !state.services.some((s) => s.id === state.selectedServiceId)) {
        const featured = state.services.find((s) => s.isFeatured) || state.services[0];
        state.selectedServiceId = featured ? featured.id : null;
      }

      if (state.staff.length === 1) {
        state.selectedStaffId = state.staff[0].id;
      } else if (state.selectedStaffId !== 'ANY' && !state.staff.some((s) => s.id === state.selectedStaffId)) {
        state.selectedStaffId = 'ANY';
      }

      if (!preserveSelection || !isDateSelectable(state.selectedDate)) {
        const bestDate = findFirstAvailableDate(today);
        state.selectedDate = bestDate;
        state.viewYear = bestDate.getFullYear();
        state.viewMonth = bestDate.getMonth();
      }

      const available = getAvailableSlotsForDate(state.selectedDate);
      if (!state.selectedTime || !available.includes(state.selectedTime)) {
        state.selectedTime = available[0] || '';
      }

      hydrateBusinessInfo();
      renderPublicServiceCatalog();
      renderCampaignsSection();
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
     RENDER: CAMPAÑAS, MISIONES Y PODIO TOP 3
  ========================================================================= */
  function renderCampaignsSection() {
    const hasCampaigns = state.campaigns.length > 0;
    if (el.campaignsSection) el.campaignsSection.hidden = !hasCampaigns;
    if (el.navCampaignsLink) el.navCampaignsLink.hidden = !hasCampaigns;
    if (el.mobileCampaignsLink) el.mobileCampaignsLink.hidden = !hasCampaigns;
    if (!hasCampaigns || !el.campaignsGrid) return;

    const currency = (state.business && state.business.currency) || 'CUP';
    const metricLabels = { visits: 'Visitas', spend: 'Mayor gasto', referrals: 'Acompañantes' };

    el.campaignsGrid.innerHTML = state.campaigns.map((c) => {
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
    el.staffBookingBlock.hidden = !showMulti;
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
    if (!isDateSelectable(state.selectedDate)) {
      el.timeSlotsContainer.innerHTML = '<div class="slots-status-msg">Este día permanece cerrado. Selecciona otra fecha en el calendario.</div>';
      return;
    }

    const isoDate = API.toIsoDate(state.selectedDate);
    const allSlots = getAllPossibleSlotsForDate(state.selectedDate);
    if (allSlots.length === 0 || allSlots.filter((t) => isSlotAvailable(isoDate, t)).length === 0) {
      el.timeSlotsContainer.innerHTML = '<div class="slots-status-msg">No quedan turnos disponibles para este día. Prueba otra fecha.</div>';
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

  function renderSummary() {
    const service = getSelectedService();
    const extras = getSelectedExtras();
    const currency = (state.business && state.business.currency) || 'CUP';

    if (service) {
      const extraNames = extras.map((e) => e.name).join(', ');
      const total = Number(service.price) + extras.reduce((sum, e) => sum + Number(e.price), 0);
      const duration = service.durationMinutes + extras.reduce((sum, e) => sum + e.durationMinutes, 0);
      el.summaryService.textContent = extraNames ? `${service.name} + ${extraNames}` : service.name;
      el.summaryServiceNote.textContent = service.description || 'Atención con cita previa';
      el.summaryDuration.textContent = `~${duration} min`;
      el.summaryTotal.textContent = API.formatMoney(total, currency);
    }

    if (state.staff.length >= 2) {
      const st = state.staff.find((s) => s.id === state.selectedStaffId);
      el.summaryStaff.textContent = state.selectedStaffId === 'ANY' || !st ? 'Cualquier disponible' : st.name;
    }

    el.summaryDate.textContent = formatDateDisplay(state.selectedDate);
    el.summaryTime.textContent = state.selectedTime ? API.formatTime12h(state.selectedTime) : 'Sin elegir';
    const cleanName = state.clientName.trim();
    el.summaryClient.textContent = cleanName || 'Sin especificar';
    el.summaryClient.classList.toggle('muted', !cleanName);
  }

  /* =========================================================================
     EVENTOS DE CUENTA CLIENTE Y CAMPAÑAS
  ========================================================================= */
  function openAuthOrProfile(defaultTab = 'login') {
    if (state.customer) {
      renderProfileModal();
      openModalEl(el.customerProfileModal);
      return;
    }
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
    localStorage.setItem(CUSTOMER_TOKEN_KEY, authRes.token);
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
      const res = await API.customerRegister(CONFIG.TENANT_SLUG, {
        fullName: el.custRegName.value.trim(),
        email: el.custRegEmail.value.trim(),
        phone: el.custRegPhone.value.trim(),
        password: el.custRegPassword.value,
      });
      await completeAuthSuccess(res);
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
    localStorage.removeItem(CUSTOMER_TOKEN_KEY);
    closeModalEl(el.customerProfileModal);
    updateCustomerUi();
    await loadBootstrap(true);
  });

  el.copyRefCodeBtn.addEventListener('click', async () => {
    if (!state.customer) return;
    await copyText(state.customer.referralCode);
    el.copyRefCodeBtn.textContent = '¡Copiado!';
    setTimeout(() => { el.copyRefCodeBtn.textContent = 'Copiar'; }, 2000);
  });

  /* =========================================================================
     EVENTOS DE RESERVA E INTERACCIÓN GENERAL
  ========================================================================= */
  function selectServiceById(serviceId, scrollToBooking = false) {
    const found = state.services.find((s) => s.id === serviceId);
    if (!found) return;
    state.selectedServiceId = found.id;
    if (!found.allowExtraAddons) state.selectedExtraIds.clear();
    renderBookingServices();
    renderSummary();
    if (scrollToBooking) document.getElementById('reservar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function applySelectedDate(dateObj) {
    state.selectedDate = stripTime(dateObj);
    state.viewYear = state.selectedDate.getFullYear();
    state.viewMonth = state.selectedDate.getMonth();
    const available = getAvailableSlotsForDate(state.selectedDate);
    state.selectedTime = available.includes(state.selectedTime) ? state.selectedTime : (available[0] || '');
    showBookingAlert('');
    renderQuickDates();
    renderCalendar();
    renderTimeSlots();
    renderSummary();
  }

  document.addEventListener('click', async (event) => {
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
      await copyText(state.customer.referralCode);
      const prev = copyMyRef.textContent;
      copyMyRef.textContent = `Copiado: ${state.customer.referralCode}`;
      setTimeout(() => { copyMyRef.textContent = prev; }, 2200);
      return;
    }

    const cardBtn = event.target.closest('[data-select-service]');
    if (cardBtn) { selectServiceById(cardBtn.getAttribute('data-select-service'), true); return; }

    const bookingServiceBtn = event.target.closest('[data-booking-service]');
    if (bookingServiceBtn) { selectServiceById(bookingServiceBtn.getAttribute('data-booking-service'), false); return; }

    const staffBtn = event.target.closest('[data-staff-id]');
    if (staffBtn) {
      state.selectedStaffId = staffBtn.getAttribute('data-staff-id');
      renderStaffSelector();
      applySelectedDate(isDateSelectable(state.selectedDate) ? state.selectedDate : findFirstAvailableDate(today));
      return;
    }

    const quickPill = event.target.closest('[data-quick-iso]');
    if (quickPill) { applySelectedDate(API.parseIsoDate(quickPill.getAttribute('data-quick-iso'))); return; }

    const dayBtn = event.target.closest('[data-day]');
    if (dayBtn && !dayBtn.disabled) {
      applySelectedDate(new Date(state.viewYear, state.viewMonth, parseInt(dayBtn.getAttribute('data-day'), 10)));
      return;
    }

    const slotBtn = event.target.closest('[data-time-slot]');
    if (slotBtn && !slotBtn.disabled) {
      state.selectedTime = slotBtn.getAttribute('data-time-slot');
      showBookingAlert('');
      renderTimeSlots();
      renderSummary();
    }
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
  });
  el.clientPhone.addEventListener('input', (e) => {
    state.clientPhone = e.target.value;
    el.clientPhone.classList.remove('has-error');
    el.clientPhoneError.textContent = '';
    showBookingAlert('');
  });
  el.clientReferralCode.addEventListener('input', (e) => {
    state.clientReferralCode = e.target.value.trim().toUpperCase();
  });
  el.clientNotes.addEventListener('input', (e) => { state.clientNotes = e.target.value; });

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
    let hasError = false;
    if (!service) { showBookingAlert('No hay un servicio seleccionado.'); hasError = true; }
    if (!state.selectedTime) { showBookingAlert('Selecciona una hora disponible para tu cita.'); hasError = true; }
    if (!state.clientName.trim()) {
      el.clientName.classList.add('has-error');
      el.clientNameError.textContent = 'Ingresa tu nombre para identificar la cita.';
      hasError = true;
    }
    if (!state.clientPhone.trim() || state.clientPhone.replace(/[^\d]/g, '').length < 6) {
      el.clientPhone.classList.add('has-error');
      el.clientPhoneError.textContent = 'Ingresa un teléfono o WhatsApp válido.';
      hasError = true;
    }
    if (hasError) {
      el.bookingForm.querySelector('.has-error')?.focus();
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
        referralCode: state.clientReferralCode || null,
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

      const nextAvailable = getAvailableSlotsForDate(state.selectedDate);
      state.selectedTime = nextAvailable[0] || '';
      state.clientNotes = '';
      el.clientNotes.value = '';
      renderTimeSlots();
      renderSummary();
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

  el.bookingForm.addEventListener('submit', handleBookingSubmit);
  el.confirmBookingBtn.addEventListener('click', handleBookingSubmit);
  el.activeBookingReceiptBtn?.addEventListener('click', () => {
    if (state.activeBooking) openConfirmationModal(state.activeBooking);
  });

  function openConfirmationModal(booking) {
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
    openModalEl(el.bookingModal);
  }

  el.closeModalBtn.addEventListener('click', () => closeModalEl(el.bookingModal));
  el.modalOkBtn.addEventListener('click', () => closeModalEl(el.bookingModal));
  [el.bookingModal, el.customerAuthModal, el.customerProfileModal].forEach((m) => {
    m?.addEventListener('click', (e) => { if (e.target === m) closeModalEl(m); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    [el.bookingModal, el.customerAuthModal, el.customerProfileModal].forEach((m) => {
      if (m?.classList.contains('is-open')) closeModalEl(m);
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

  el.copyAddressBtn.addEventListener('click', async () => {
    const fullAddress = state.business
      ? [state.business.address, state.business.addressDetails].filter(Boolean).join(', ')
      : 'Rodríguez #73, Apartamento 5, entre Rabí y San Indalecio, Santo Suárez';
    const copied = await copyText(fullAddress);
    el.copyAddressLabel.textContent = copied ? 'Dirección copiada' : fullAddress;
    setTimeout(() => { el.copyAddressLabel.textContent = 'Copiar dirección'; }, 2200);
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

  // Autocompletar código de referido si llegó por enlace ?ref=...
  const urlRef = new URLSearchParams(window.location.search).get('ref');
  if (urlRef && el.clientReferralCode) {
    state.clientReferralCode = urlRef.trim().toUpperCase();
    el.clientReferralCode.value = state.clientReferralCode;
  }

  state.activeBooking = loadSavedActiveBooking();
  updateCustomerUi();
  renderActiveBookingState();
  loadBootstrap(false).then(() => {
    renderActiveBookingState();
    verifySavedActiveBookingWithApi();
    if (state.customerToken) syncCustomerSession();
  });
})();
