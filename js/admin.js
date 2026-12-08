/**
 * Panel de Administración del Negocio (exclusivo para el Dueño / Owner)
 * No expone ni referencia rutas administrativas de plataforma.
 */

(() => {
  'use strict';

  const CONFIG = window.APP_CONFIG || {};
  const API = window.PlatformAPI;
  const SESSION_KEY = `bp_owner_jwt_${CONFIG.TENANT_SLUG || 'default'}`;

  const DAYS_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const MONTHS_SHORT_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const STATUS_LABELS = {
    pending: 'Pendiente',
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
  };

  const state = {
    token: '',
    user: null,
    business: null,
    services: [],
    staff: [],
    bookings: [],
    blocks: [],
    campaigns: [],
    customers: [],
    couponsOverview: null,
    walletsSearch: '',
    movementsFilter: 'all',
    qrStream: null,
    qrRafId: null,
    qrScanning: false,
    qrPendingToken: '',
    qrPendingIsCamera: true,
    activeStandingsCampaignId: null,
    activeTab: 'citas',
    activeFilter: 'today',
    filterDate: '',
    filterStaffId: '',
    searchQuery: '',
    toastTimer: null,
  };

  const el = {
    loginView: document.getElementById('loginView'),
    dashboardView: document.getElementById('dashboardView'),
    loginForm: document.getElementById('loginForm'),
    loginEmail: document.getElementById('loginEmail'),
    loginPassword: document.getElementById('loginPassword'),
    loginError: document.getElementById('loginError'),
    loginSubmitBtn: document.getElementById('loginSubmitBtn'),

    headerBusinessName: document.getElementById('headerBusinessName'),
    activeTenantText: document.getElementById('activeTenantText'),
    refreshDashboardBtn: document.getElementById('refreshDashboardBtn'),
    logoutBtn: document.getElementById('logoutBtn'),

    kpiTodayCount: document.getElementById('kpiTodayCount'),
    kpiPendingCount: document.getElementById('kpiPendingCount'),
    kpiUpcomingCount: document.getElementById('kpiUpcomingCount'),
    kpiTodayRevenue: document.getElementById('kpiTodayRevenue'),

    tabCitasCount: document.getElementById('tabCitasCount'),
    tabServicesCount: document.getElementById('tabServicesCount'),
    tabStaffLabel: document.getElementById('tabStaffLabel'),
    tabStaffCount: document.getElementById('tabStaffCount'),
    tabCampaignsCount: document.getElementById('tabCampaignsCount'),
    tabCouponsCount: document.getElementById('tabCouponsCount'),
    tabCouponsAlertDot: document.getElementById('tabCouponsAlertDot'),
    tabBlocksCount: document.getElementById('tabBlocksCount'),

    globalCouponAlertsBanner: document.getElementById('globalCouponAlertsBanner'),
    globalAlertsTitle: document.getElementById('globalAlertsTitle'),
    globalAlertsSubtitle: document.getElementById('globalAlertsSubtitle'),
    goToCouponAlertsBtn: document.getElementById('goToCouponAlertsBtn'),

    openQrScannerBtn: document.getElementById('openQrScannerBtn'),
    openIssueCouponBtn: document.getElementById('openIssueCouponBtn'),
    couponAlertsCard: document.getElementById('couponAlertsCard'),
    couponAlertsCountLabel: document.getElementById('couponAlertsCountLabel'),
    couponAlertsList: document.getElementById('couponAlertsList'),
    ackAllAlertsBtn: document.getElementById('ackAllAlertsBtn'),
    couponSettingsForm: document.getElementById('couponSettingsForm'),
    cpnReferralEnabled: document.getElementById('cpnReferralEnabled'),
    cpnReferrerPct: document.getElementById('cpnReferrerPct'),
    cpnReferredPct: document.getElementById('cpnReferredPct'),
    cpnValidityDays: document.getElementById('cpnValidityDays'),
    saveCouponSettingsBtn: document.getElementById('saveCouponSettingsBtn'),
    cpnStatActive: document.getElementById('cpnStatActive'),
    cpnStatRedeemed: document.getElementById('cpnStatRedeemed'),
    cpnStatAlerts: document.getElementById('cpnStatAlerts'),
    searchWalletsInput: document.getElementById('searchWalletsInput'),
    couponWalletsList: document.getElementById('couponWalletsList'),
    movementsFilterPills: document.getElementById('movementsFilterPills'),
    couponMovementsList: document.getElementById('couponMovementsList'),
    settingsCouponsSummary: document.getElementById('settingsCouponsSummary'),
    settingsOpenCouponsBtn: document.getElementById('settingsOpenCouponsBtn'),
    settingsOpenQrBtn: document.getElementById('settingsOpenQrBtn'),

    qrScannerModal: document.getElementById('qrScannerModal'),
    qrCameraBox: document.getElementById('qrCameraBox'),
    qrVideo: document.getElementById('qrVideo'),
    qrCanvas: document.getElementById('qrCanvas'),
    qrCameraStatus: document.getElementById('qrCameraStatus'),
    manualQrForm: document.getElementById('manualQrForm'),
    manualQrInput: document.getElementById('manualQrInput'),
    verifyManualQrBtn: document.getElementById('verifyManualQrBtn'),
    qrScanResultBox: document.getElementById('qrScanResultBox'),

    issueCouponModal: document.getElementById('issueCouponModal'),
    issueCouponForm: document.getElementById('issueCouponForm'),
    issueCouponCustomer: document.getElementById('issueCouponCustomer'),
    issueCouponTitle: document.getElementById('issueCouponTitle'),
    issueCouponPct: document.getElementById('issueCouponPct'),
    issueCouponDays: document.getElementById('issueCouponDays'),
    issueCouponDesc: document.getElementById('issueCouponDesc'),
    issueCouponError: document.getElementById('issueCouponError'),
    issueCouponSubmitBtn: document.getElementById('issueCouponSubmitBtn'),

    infractionModal: document.getElementById('infractionModal'),
    infractionModalDesc: document.getElementById('infractionModalDesc'),
    infractionForm: document.getElementById('infractionForm'),
    infBookingId: document.getElementById('infBookingId'),
    infCustomerId: document.getElementById('infCustomerId'),
    infCampaignSelect: document.getElementById('infCampaignSelect'),
    infReasonSelect: document.getElementById('infReasonSelect'),
    infCancelBookingRow: document.getElementById('infCancelBookingRow'),
    infCancelBookingCheck: document.getElementById('infCancelBookingCheck'),
    infractionFormError: document.getElementById('infractionFormError'),
    infractionSubmitBtn: document.getElementById('infractionSubmitBtn'),

    featuredLoyaltyAdminCard: document.getElementById('featuredLoyaltyAdminCard'),
    featuredLoyaltyAdminTitle: document.getElementById('featuredLoyaltyAdminTitle'),
    featuredLoyaltyAdminStats: document.getElementById('featuredLoyaltyAdminStats'),
    featuredLoyaltyForm: document.getElementById('featuredLoyaltyForm'),
    featuredLoyaltyPct: document.getElementById('featuredLoyaltyPct'),
    featuredLoyaltyValidityDays: document.getElementById('featuredLoyaltyValidityDays'),
    saveFeaturedLoyaltyBtn: document.getElementById('saveFeaturedLoyaltyBtn'),
    openFeaturedLoyaltyStandingsBtn: document.getElementById('openFeaturedLoyaltyStandingsBtn'),
    settingsLoyaltyPct: document.getElementById('settingsLoyaltyPct'),
    settingsLoyaltyValidityDays: document.getElementById('settingsLoyaltyValidityDays'),
    settingsSaveLoyaltyBtn: document.getElementById('settingsSaveLoyaltyBtn'),

    adminCampaignsList: document.getElementById('adminCampaignsList'),
    openNewCampaignBtn: document.getElementById('openNewCampaignBtn'),
    campaignModal: document.getElementById('campaignModal'),
    campaignModalTitle: document.getElementById('campaignModalTitle'),
    campaignPresets: document.getElementById('campaignPresets'),
    campaignForm: document.getElementById('campaignForm'),
    cmpId: document.getElementById('cmpId'),
    cmpTitle: document.getElementById('cmpTitle'),
    cmpDescription: document.getElementById('cmpDescription'),
    cmpMode: document.getElementById('cmpMode'),
    cmpMetric: document.getElementById('cmpMetric'),
    cmpTopCountField: document.getElementById('cmpTopCountField'),
    cmpTopCount: document.getElementById('cmpTopCount'),
    cmpTargetField: document.getElementById('cmpTargetField'),
    cmpTargetLabel: document.getElementById('cmpTargetLabel'),
    cmpTargetValue: document.getElementById('cmpTargetValue'),
    cmpRewardTitle: document.getElementById('cmpRewardTitle'),
    cmpRewardDetails: document.getElementById('cmpRewardDetails'),
    cmpStartDate: document.getElementById('cmpStartDate'),
    cmpEndDate: document.getElementById('cmpEndDate'),
    cmpAutoEnroll: document.getElementById('cmpAutoEnroll'),
    cmpIsActive: document.getElementById('cmpIsActive'),
    campaignFormError: document.getElementById('campaignFormError'),
    campaignSaveBtn: document.getElementById('campaignSaveBtn'),

    campaignStandingsModal: document.getElementById('campaignStandingsModal'),
    standingsEyebrow: document.getElementById('standingsEyebrow'),
    standingsModalTitle: document.getElementById('standingsModalTitle'),
    standingsModalMeta: document.getElementById('standingsModalMeta'),
    campaignBonusForm: document.getElementById('campaignBonusForm'),
    bonusCampaignId: document.getElementById('bonusCampaignId'),
    bonusCustomerSelect: document.getElementById('bonusCustomerSelect'),
    bonusAmountInput: document.getElementById('bonusAmountInput'),
    bonusNoteInput: document.getElementById('bonusNoteInput'),
    bonusSubmitBtn: document.getElementById('bonusSubmitBtn'),
    standingsList: document.getElementById('standingsList'),

    filterStaffSelect: document.getElementById('filterStaffSelect'),
    filterDateInput: document.getElementById('filterDateInput'),
    searchBookingsInput: document.getElementById('searchBookingsInput'),
    bookingsList: document.getElementById('bookingsList'),
    openManualBookingBtn: document.getElementById('openManualBookingBtn'),

    adminServicesList: document.getElementById('adminServicesList'),
    openNewServiceBtn: document.getElementById('openNewServiceBtn'),

    staffSectionTitle: document.getElementById('staffSectionTitle'),
    adminStaffList: document.getElementById('adminStaffList'),
    openNewStaffBtn: document.getElementById('openNewStaffBtn'),

    addBlockForm: document.getElementById('addBlockForm'),
    blockScopeStaff: document.getElementById('blockScopeStaff'),
    blockDate: document.getElementById('blockDate'),
    blockType: document.getElementById('blockType'),
    blockHourField: document.getElementById('blockHourField'),
    blockHour: document.getElementById('blockHour'),
    blockReason: document.getElementById('blockReason'),
    saveBlockBtn: document.getElementById('saveBlockBtn'),
    blocksList: document.getElementById('blocksList'),

    settingsForm: document.getElementById('settingsForm'),
    cfgName: document.getElementById('cfgName'),
    cfgBusinessType: document.getElementById('cfgBusinessType'),
    cfgTagline: document.getElementById('cfgTagline'),
    cfgAddress: document.getElementById('cfgAddress'),
    cfgAddressDetails: document.getElementById('cfgAddressDetails'),
    cfgPhone: document.getElementById('cfgPhone'),
    cfgWhatsapp: document.getElementById('cfgWhatsapp'),
    cfgCurrency: document.getElementById('cfgCurrency'),
    cfgStaffSingular: document.getElementById('cfgStaffSingular'),
    cfgStaffPlural: document.getElementById('cfgStaffPlural'),
    workDaysSelector: document.getElementById('workDaysSelector'),
    cfgOpenTime: document.getElementById('cfgOpenTime'),
    cfgCloseTime: document.getElementById('cfgCloseTime'),
    cfgBreakEnabled: document.getElementById('cfgBreakEnabled'),
    breakTimesRow: document.getElementById('breakTimesRow'),
    cfgBreakStart: document.getElementById('cfgBreakStart'),
    cfgBreakEnd: document.getElementById('cfgBreakEnd'),
    cfgSlotInterval: document.getElementById('cfgSlotInterval'),
    cfgMaxDaysAhead: document.getElementById('cfgMaxDaysAhead'),
    cfgMinNotice: document.getElementById('cfgMinNotice'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    settingsPreviewMeta: document.getElementById('settingsPreviewMeta'),
    settingsSlotsPreview: document.getElementById('settingsSlotsPreview'),

    manualBookingModal: document.getElementById('manualBookingModal'),
    manualBookingForm: document.getElementById('manualBookingForm'),
    manualService: document.getElementById('manualService'),
    manualStaff: document.getElementById('manualStaff'),
    manualStaffLabel: document.getElementById('manualStaffLabel'),
    manualDate: document.getElementById('manualDate'),
    manualTime: document.getElementById('manualTime'),
    manualName: document.getElementById('manualName'),
    manualPhone: document.getElementById('manualPhone'),
    manualStatus: document.getElementById('manualStatus'),
    manualNotes: document.getElementById('manualNotes'),
    manualBookingError: document.getElementById('manualBookingError'),
    manualSaveBtn: document.getElementById('manualSaveBtn'),

    serviceModal: document.getElementById('serviceModal'),
    serviceModalTitle: document.getElementById('serviceModalTitle'),
    serviceForm: document.getElementById('serviceForm'),
    svcId: document.getElementById('svcId'),
    svcName: document.getElementById('svcName'),
    svcBadge: document.getElementById('svcBadge'),
    svcDescription: document.getElementById('svcDescription'),
    svcFeatures: document.getElementById('svcFeatures'),
    svcPrice: document.getElementById('svcPrice'),
    svcDuration: document.getElementById('svcDuration'),
    svcOrder: document.getElementById('svcOrder'),
    svcIsActive: document.getElementById('svcIsActive'),
    svcIsFeatured: document.getElementById('svcIsFeatured'),
    svcIsExtra: document.getElementById('svcIsExtra'),
    svcAllowAddons: document.getElementById('svcAllowAddons'),
    serviceFormError: document.getElementById('serviceFormError'),
    serviceSaveBtn: document.getElementById('serviceSaveBtn'),

    staffModal: document.getElementById('staffModal'),
    staffModalTitle: document.getElementById('staffModalTitle'),
    staffForm: document.getElementById('staffForm'),
    stfId: document.getElementById('stfId'),
    stfName: document.getElementById('stfName'),
    stfOrder: document.getElementById('stfOrder'),
    stfSpecialty: document.getElementById('stfSpecialty'),
    stfIsActive: document.getElementById('stfIsActive'),
    stfUseBizSchedule: document.getElementById('stfUseBizSchedule'),
    staffCustomScheduleBox: document.getElementById('staffCustomScheduleBox'),
    stfWorkDaysSelector: document.getElementById('stfWorkDaysSelector'),
    stfOpenTime: document.getElementById('stfOpenTime'),
    stfCloseTime: document.getElementById('stfCloseTime'),
    staffFormError: document.getElementById('staffFormError'),
    staffSaveBtn: document.getElementById('staffSaveBtn'),

    adminToast: document.getElementById('adminToast'),
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatIsoPretty(iso) {
    if (!iso) return '—';
    const d = API.parseIsoDate(iso);
    const todayIso = API.toIsoDate(new Date());
    const suffix = iso === todayIso ? ' (Hoy)' : '';
    return `${DAYS_SHORT_ES[d.getDay()]} ${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT_ES[d.getMonth()]}${suffix}`;
  }

  function showToast(msg) {
    el.adminToast.textContent = msg;
    el.adminToast.classList.add('is-visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.adminToast.classList.remove('is-visible'), 2800);
  }

  function setLoading(btn, loading, loadingText, defaultText) {
    if (!btn) return;
    btn.disabled = loading;
    btn.classList.toggle('is-loading', loading);
    const label = btn.querySelector('.btn-label');
    if (label) label.textContent = loading ? loadingText : defaultText;
  }

  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.add('is-open');
    m.setAttribute('aria-hidden', 'false');
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    if (id === 'qrScannerModal') stopQrCamera();
    m.classList.remove('is-open');
    m.setAttribute('aria-hidden', 'true');
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.admin-tab').forEach((b) => {
      const active = b.getAttribute('data-tab') === tabName;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      const match = p.id === `panel-${tabName}`;
      p.hidden = !match;
      p.classList.toggle('is-active', match);
    });
  }

  function validateOwnerBelongsToSite(user) {
    if (!user || user.role !== 'Owner' || !user.businessId) {
      throw new Error('Acceso exclusivo para administradores de este negocio.');
    }
    if (CONFIG.TENANT_SLUG && user.businessSlug && user.businessSlug !== CONFIG.TENANT_SLUG) {
      throw new Error('Esta cuenta pertenece a otro negocio.');
    }
  }

  async function loadBusinessWorkspace() {
    el.loginView.hidden = true;
    el.dashboardView.hidden = false;

    const [bizRes, services, staff, bookings, blocks, campaigns, customers, couponsOverview] = await Promise.all([
      API.getBusiness(state.token),
      API.getServices(state.token),
      API.getStaff(state.token),
      API.getBookings(state.token, {}),
      API.getBlocks(state.token),
      API.getCampaigns(state.token),
      API.getAdminCustomers(state.token),
      API.getAdminCouponsOverview(state.token).catch(() => null),
    ]);

    state.business = bizRes.business;
    state.services = services || [];
    state.staff = staff || [];
    state.bookings = bookings || [];
    state.blocks = blocks || [];
    state.campaigns = campaigns || [];
    state.customers = customers || [];
    state.couponsOverview = couponsOverview;

    el.headerBusinessName.textContent = state.business.name;
    el.activeTenantText.textContent = 'Sincronizado';

    const plural = state.business.staffLabelPlural || 'Equipo';
    const singular = state.business.staffLabelSingular || 'Profesional';
    el.tabStaffLabel.textContent = plural;
    el.staffSectionTitle.textContent = `${plural} del negocio`;
    el.openNewStaffBtn.textContent = `+ Agregar ${singular.toLowerCase()}`;
    el.manualStaffLabel.textContent = singular;

    hydrateSettingsForm();
    renderAll();
  }

  function renderAll() {
    renderKpis();
    renderBookings();
    renderServices();
    renderStaff();
    renderCampaigns();
    renderCouponsOverview();
    renderBlocks();
    populateSelectors();
  }

  function renderKpis() {
    const todayIso = API.toIsoDate(new Date());
    const currency = (state.business && state.business.currency) || 'CUP';
    const activeToday = state.bookings.filter((b) => b.date === todayIso && b.status !== 'cancelled');
    const pending = state.bookings.filter((b) => b.date >= todayIso && b.status === 'pending');
    const upcoming = state.bookings.filter((b) => b.date >= todayIso && b.status !== 'cancelled');
    const revToday = activeToday.reduce((sum, b) => sum + (Number(b.totalPrice) || 0), 0);
    const activeBlocks = state.blocks.filter((bl) => bl.date >= todayIso);

    el.kpiTodayCount.textContent = String(activeToday.length);
    el.kpiPendingCount.textContent = String(pending.length);
    el.kpiUpcomingCount.textContent = String(upcoming.length);
    el.kpiTodayRevenue.textContent = API.formatMoney(revToday, currency);

    el.tabCitasCount.textContent = String(upcoming.length);
    el.tabServicesCount.textContent = String(state.services.length);
    el.tabStaffCount.textContent = String(state.staff.filter((s) => s.isActive).length);
    el.tabCampaignsCount.textContent = String(state.campaigns.filter((c) => c.status === 'active').length);
    el.tabBlocksCount.textContent = String(activeBlocks.length);
  }

  function renderBookings() {
    const todayIso = API.toIsoDate(new Date());
    const q = state.searchQuery.trim().toLowerCase();

    const filtered = state.bookings.filter((b) => {
      if (state.filterDate) {
        if (b.date !== state.filterDate) return false;
      } else if (state.activeFilter === 'today') {
        if (b.date !== todayIso) return false;
      } else if (state.activeFilter === 'upcoming') {
        if (b.date < todayIso || b.status === 'cancelled') return false;
      } else if (state.activeFilter === 'pending') {
        if (b.status !== 'pending' || b.date < todayIso) return false;
      }

      if (state.filterStaffId && b.staffMemberId !== state.filterStaffId) return false;

      if (q) {
        const hay = `${b.clientName} ${b.clientPhone} ${b.serviceName} ${b.staffName} ${b.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      el.bookingsList.innerHTML = '<div class="empty-state">No hay citas para mostrar con este filtro.</div>';
      return;
    }

    el.bookingsList.innerHTML = filtered.map((b) => {
      const waPhone = API.cleanPhoneForWhatsApp(b.clientPhone);
      const waMsg = `Hola ${b.clientName}, te escribimos de ${state.business.name}. Confirmamos tu cita (${b.serviceName}) para el ${formatIsoPretty(b.date)} a las ${API.formatTime12h(b.startTime)} con ${b.staffName}.`;
      const waUrl = waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}` : null;

      const isSameDayClientCancel = Boolean(b.notes && b.notes.includes('Cancelada por cliente el mismo día'));
      const canApplyInfraction = Boolean(b.customerAccountId && state.campaigns.length > 0);

      return `
        <article class="booking-item ${b.status === 'cancelled' ? 'is-cancelled' : ''}">
          <div class="booking-when">
            <span class="booking-time mono">${API.formatTime12h(b.startTime)}</span>
            <span class="booking-date">${formatIsoPretty(b.date)}</span>
            <span class="booking-code mono">#${escapeHtml(b.code)}</span>
          </div>

          <div class="booking-main">
            <div class="booking-client-row">
              <h3 class="booking-client-name">${escapeHtml(b.clientName)}</h3>
              <span class="status-badge status-${escapeHtml(b.status)}">${STATUS_LABELS[b.status] || b.status}</span>
              ${isSameDayClientCancel ? '<span class="mini-pill mini-pill-danger">⚠ Canceló mismo día</span>' : ''}
              ${b.customerAccountId ? '<span class="mini-pill mini-pill-accent">Con cuenta</span>' : ''}
              ${state.staff.length >= 2 ? `<span class="staff-chip-inline">${escapeHtml(b.staffName)}</span>` : ''}
            </div>
            <div class="booking-service-line">
              <span>${escapeHtml(b.serviceName)}</span>
              <span class="booking-price-tag mono">${API.formatMoney(b.totalPrice, b.currency)}</span>
            </div>
            <div class="booking-contact-line mono">
              <a href="tel:${escapeHtml(b.clientPhone)}" class="link-subtle">${escapeHtml(b.clientPhone)}</a>
            </div>
            ${b.notes ? `<p class="booking-notes">Nota: ${escapeHtml(b.notes)}</p>` : ''}
          </div>

          <div class="booking-actions">
            ${waUrl ? `<a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="action-chip action-chip-wa">WhatsApp</a>` : ''}
            ${b.status === 'pending' ? `<button type="button" class="action-chip action-chip-primary" data-status-action="confirmed" data-id="${b.id}">Confirmar</button>` : ''}
            ${(b.status === 'pending' || b.status === 'confirmed') ? `<button type="button" class="action-chip" data-status-action="completed" data-id="${b.id}">Completar</button>` : ''}
            ${canApplyInfraction ? `<button type="button" class="action-chip action-chip-danger" data-booking-infraction="${b.id}">-1 Infracción</button>` : ''}
            ${b.status !== 'cancelled' ? `<button type="button" class="action-chip action-chip-danger" data-status-action="cancelled" data-id="${b.id}">Cancelar</button>` : ''}
            <button type="button" class="action-chip action-chip-danger" data-delete-booking="${b.id}">Eliminar</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderServices() {
    const currency = (state.business && state.business.currency) || 'CUP';
    if (state.services.length === 0) {
      el.adminServicesList.innerHTML = '<div class="empty-state">No hay servicios configurados aún.</div>';
      return;
    }

    el.adminServicesList.innerHTML = state.services.map((s) => `
      <article class="entity-card ${!s.isActive ? 'is-inactive' : ''}">
        <div class="entity-card-top">
          <h3 class="entity-title">${escapeHtml(s.name)}</h3>
          <span class="entity-price mono">${API.formatMoney(s.price, currency)}</span>
        </div>
        <div class="entity-meta-row">
          ${s.badgeText ? `<span class="mini-pill">${escapeHtml(s.badgeText)}</span>` : ''}
          <span class="mini-pill">~${s.durationMinutes} min</span>
          ${s.isFeatured ? '<span class="mini-pill mini-pill-accent">Destacado</span>' : ''}
          ${s.isExtra ? '<span class="mini-pill mini-pill-accent">Servicio Extra</span>' : ''}
          ${!s.isActive ? '<span class="mini-pill mini-pill-danger">Oculto</span>' : ''}
        </div>
        <p class="entity-desc">${escapeHtml(s.description || 'Sin descripción')}</p>
        <div class="entity-actions">
          <button type="button" class="action-chip action-chip-primary" data-edit-service="${s.id}">Editar</button>
          <button type="button" class="action-chip action-chip-danger" data-delete-service="${s.id}">Eliminar</button>
        </div>
      </article>
    `).join('');
  }

  function renderStaff() {
    if (state.staff.length === 0) {
      el.adminStaffList.innerHTML = '<div class="empty-state">Agrega al menos un profesional para recibir citas.</div>';
      return;
    }

    el.adminStaffList.innerHTML = state.staff.map((st) => {
      const sched = st.useBusinessSchedule
        ? 'Horario general del negocio'
        : `${st.workDays.map((d) => DAYS_SHORT_ES[d]).join(', ')} · ${API.formatTime12h(st.openTime)} – ${API.formatTime12h(st.closeTime)}`;

      return `
        <article class="entity-card ${!st.isActive ? 'is-inactive' : ''}">
          <div class="entity-card-top">
            <h3 class="entity-title">${escapeHtml(st.name)}</h3>
            <span class="mini-pill ${st.isActive ? 'mini-pill-green' : 'mini-pill-danger'}">${st.isActive ? 'ACTIVO' : 'INACTIVO'}</span>
          </div>
          <p class="entity-desc">${escapeHtml(st.specialty || 'Atención general')}</p>
          <div class="entity-meta-row">
            <span class="mini-pill">${escapeHtml(sched)}</span>
          </div>
          <div class="entity-actions">
            <button type="button" class="action-chip action-chip-primary" data-edit-staff="${st.id}">Editar</button>
            <button type="button" class="action-chip action-chip-danger" data-delete-staff="${st.id}">Eliminar</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderCampaigns() {
    if (!el.adminCampaignsList) return;

    const featured = state.campaigns.find((c) => c.isFeaturedPermanent || c.mode === 'loyalty_card');
    if (el.featuredLoyaltyAdminCard) {
      if (featured) {
        el.featuredLoyaltyAdminCard.hidden = false;
        if (el.featuredLoyaltyAdminTitle) el.featuredLoyaltyAdminTitle.textContent = featured.title || 'Tarjeta de Puntos · 10 Cortes';
        if (el.featuredLoyaltyAdminStats) {
          el.featuredLoyaltyAdminStats.textContent = `${featured.participantsCount} clientes · ${featured.goalReachedCount} con premio desbloqueado`;
        }
        const pctStr = String(featured.midMilestonePercent || 20);
        const daysVal = typeof featured.midMilestoneValidityDays === 'number' ? featured.midMilestoneValidityDays : 30;
        const daysStr = String(daysVal);
        if (el.featuredLoyaltyPct && document.activeElement !== el.featuredLoyaltyPct) {
          el.featuredLoyaltyPct.value = pctStr;
        }
        if (el.featuredLoyaltyValidityDays && document.activeElement !== el.featuredLoyaltyValidityDays) {
          el.featuredLoyaltyValidityDays.value = daysStr;
        }
        if (el.settingsLoyaltyPct && document.activeElement !== el.settingsLoyaltyPct) {
          el.settingsLoyaltyPct.value = pctStr;
        }
        if (el.settingsLoyaltyValidityDays && document.activeElement !== el.settingsLoyaltyValidityDays) {
          el.settingsLoyaltyValidityDays.value = daysStr;
        }
        if (el.openFeaturedLoyaltyStandingsBtn) {
          el.openFeaturedLoyaltyStandingsBtn.setAttribute('data-view-standings', featured.id);
        }
      } else {
        el.featuredLoyaltyAdminCard.hidden = true;
      }
    }

    const regularCampaigns = state.campaigns.filter((c) => !c.isFeaturedPermanent && c.mode !== 'loyalty_card');
    if (regularCampaigns.length === 0) {
      el.adminCampaignsList.innerHTML = '<div class="empty-state">Además de tu Tarjeta de 10 Cortes fija arriba, puedes crear campañas temporales (Top 3 o misiones) desde "+ Nueva campaña".</div>';
      return;
    }

    const statusLabels = { active: 'ACTIVA', upcoming: 'PROGRAMADA', ended: 'FINALIZADA', paused: 'PAUSADA' };
    const statusClasses = { active: 'mini-pill-green', upcoming: 'mini-pill-accent', ended: '', paused: 'mini-pill-danger' };
    const metricLabels = { visits: 'Más visitas', spend: 'Mayor gasto', referrals: 'Traer acompañantes' };
    const currency = (state.business && state.business.currency) || 'CUP';

    el.adminCampaignsList.innerHTML = regularCampaigns.map((c) => {
      const modeText = c.mode === 'ranking'
        ? `Ranking Top ${c.topCount}`
        : `Misión · Meta: ${API.formatMetricScore(c.targetValue || 1, c.metricType, currency)}`;
      return `
        <article class="entity-card ${c.status === 'paused' || c.status === 'ended' ? 'is-inactive' : ''}">
          <div class="entity-card-top">
            <h3 class="entity-title">${escapeHtml(c.title)}</h3>
            <span class="mini-pill ${statusClasses[c.status] || ''}">${statusLabels[c.status] || c.status}</span>
          </div>
          <div class="entity-meta-row">
            <span class="mini-pill mini-pill-accent">${escapeHtml(modeText)}</span>
            <span class="mini-pill">${escapeHtml(metricLabels[c.metricType] || c.metricType)}</span>
            <span class="mini-pill">${c.autoEnroll ? 'Auto-inscripción' : 'Botón Participar'}</span>
          </div>
          <p class="entity-desc">${escapeHtml(c.description || 'Sin descripción')}</p>
          <div class="entity-meta-row">
            <span class="mini-pill">Vigencia: ${formatIsoPretty(c.startDate)} → ${formatIsoPretty(c.endDate)}</span>
            <span class="mini-pill">${c.participantsCount} participantes · ${c.goalReachedCount} ganando</span>
          </div>
          ${c.rewardTitle ? `<p class="entity-desc"><strong>Recompensa:</strong> ${escapeHtml(c.rewardTitle)}${c.rewardDetails ? ` — ${escapeHtml(c.rewardDetails)}` : ''}</p>` : ''}
          <div class="entity-actions">
            <button type="button" class="action-chip action-chip-primary" data-view-standings="${c.id}">Ver ranking y premios</button>
            <button type="button" class="action-chip" data-edit-campaign="${c.id}">Editar</button>
            <button type="button" class="action-chip action-chip-danger" data-delete-campaign="${c.id}">Eliminar</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function syncCampaignModeFields() {
    const isMission = el.cmpMode.value === 'mission';
    el.cmpTopCountField.hidden = isMission;
    el.cmpTargetField.hidden = !isMission;
    const currency = (state.business && state.business.currency) || 'CUP';
    const labels = {
      visits: 'Meta de visitas',
      spend: `Meta de gasto (${currency})`,
      referrals: 'Meta de acompañantes',
    };
    el.cmpTargetLabel.textContent = labels[el.cmpMetric.value] || 'Meta';
  }

  async function openStandingsModal(campaignId) {
    state.activeStandingsCampaignId = campaignId;
    el.bonusCampaignId.value = campaignId;
    el.standingsList.innerHTML = '<div class="empty-state">Cargando ranking…</div>';
    openModal('campaignStandingsModal');

    try {
      const [res, customers] = await Promise.all([
        API.getCampaignStandings(state.token, campaignId),
        API.getAdminCustomers(state.token),
      ]);
      state.customers = customers || [];

      const c = res.campaign;
      const currency = (state.business && state.business.currency) || 'CUP';
      const bizName = (state.business && state.business.name) || 'nuestro negocio';

      const isLoyalty = c.mode === 'loyalty_card' || c.isFeaturedPermanent;
      const midPct = c.midMilestonePercent || 20;
      el.standingsEyebrow.textContent = isLoyalty
        ? `TARJETA 10 CORTES · CORTE 5: ${midPct}% OFF · CORTE 10: GRATIS`
        : (c.mode === 'ranking' ? `RANKING TOP ${c.topCount}` : 'PROGRESO DE MISIÓN');
      el.standingsModalTitle.textContent = c.title;
      el.standingsModalMeta.textContent = isLoyalty
        ? `Cada cita completada marca +1 bolita. Usa +1 o -1 para sumar cortes manuales o descontar infracciones.`
        : `Recompensa: ${c.rewardTitle || '—'} · Vigencia: ${c.startDate} al ${c.endDate}`;

      // Poblar selector de clientes para acreditar +1 acompañante / bono presencial
      if (state.customers.length === 0) {
        el.bonusCustomerSelect.innerHTML = '<option value="">Aún no hay clientes con cuenta</option>';
        el.bonusSubmitBtn.disabled = true;
      } else {
        el.bonusCustomerSelect.innerHTML = state.customers
          .map((cu) => `<option value="${cu.id}">${escapeHtml(cu.fullName)} (${escapeHtml(cu.phone)})</option>`)
          .join('');
        el.bonusSubmitBtn.disabled = false;
      }
      el.bonusAmountInput.value = c.metricType === 'spend' ? '500' : '1';
      el.bonusNoteInput.placeholder = c.metricType === 'referrals' ? 'Ej. Vino acompañado al local' : 'Nota opcional del crédito';

      const rows = res.standings || [];
      if (rows.length === 0) {
        el.standingsList.innerHTML = '<div class="empty-state">Aún no hay participantes en esta campaña.</div>';
        return;
      }

      el.standingsList.innerHTML = rows.map((r) => {
        const sNum = Math.max(0, Math.floor(Number(r.score) || 0));
        const stamps = sNum === 0 ? 0 : (sNum % 10 === 0 ? 10 : sNum % 10);
        const cycle = sNum === 0 ? 1 : Math.floor((sNum - 1) / 10) + 1;
        const scoreStr = isLoyalty
          ? `${stamps}/10 sellos${cycle > 1 ? ` (Ciclo ${cycle} · ${sNum} total)` : ''}`
          : API.formatMetricScore(r.score, c.metricType, currency);
        const waPhone = API.cleanPhoneForWhatsApp(r.phone);
        const waMsg = isLoyalty
          ? `Hola ${r.fullName}, llevas ${stamps}/10 cortes en tu Tarjeta de Puntos de ${bizName}. ¡Sigue acumulando para tu cupón de ${midPct}% OFF y tu Corte Gratis!`
          : `Hola ${r.fullName}, ¡felicidades! De parte de ${bizName}, alcanzaste la recompensa (${c.rewardTitle}) en la campaña "${c.title}". ¡Te esperamos para reclamarla!`;
        const waUrl = waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}` : null;

        let badgeHtml = '';
        if (isLoyalty) {
          if (stamps === 10) badgeHtml = '<span class="mini-pill mini-pill-green">👑 Corte Gratis (10/10)</span>';
          else if (stamps >= 5) badgeHtml = `<span class="mini-pill mini-pill-accent">🎁 Cupón ${midPct}% OFF</span>`;
        } else if (r.goalReached) {
          badgeHtml = '<span class="mini-pill mini-pill-green">Ganador / Meta</span>';
        }

        return `
          <div class="standing-row ${r.goalReached ? 'is-top' : ''}">
            <div class="standing-left">
              <span class="standing-rank mono">${r.rank ? `#${r.rank}` : '—'}</span>
              <div class="standing-info">
                <strong>${escapeHtml(r.fullName)}</strong>
                <span class="mono">${escapeHtml(r.phone)} · ${escapeHtml(r.email)}</span>
              </div>
            </div>
            <div class="standing-right">
              <span class="standing-score mono">${escapeHtml(scoreStr)}</span>
              ${badgeHtml}
              ${waUrl ? `<a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="action-chip action-chip-wa">WhatsApp</a>` : ''}
              <button type="button" class="action-chip"
                data-campaign-quick-plus="${c.id}" data-customer-id="${r.customerId}" data-customer-name="${escapeHtml(r.fullName)}">
                +1 Sello
              </button>
              <button type="button" class="action-chip action-chip-danger"
                data-campaign-infraction="${c.id}" data-customer-id="${r.customerId}" data-customer-name="${escapeHtml(r.fullName)}">
                -1 Punto
              </button>
              ${!isLoyalty ? `
                <button type="button" class="action-chip ${r.rewardClaimed ? '' : 'action-chip-primary'}"
                  data-toggle-claim="${c.id}" data-customer-id="${r.customerId}" data-next-claimed="${!r.rewardClaimed}">
                  ${r.rewardClaimed ? 'Premio entregado ✓' : 'Entregar premio'}
                </button>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');
    } catch (err) {
      el.standingsList.innerHTML = `<div class="empty-state">${escapeHtml(err.message || 'Error al cargar ranking.')}</div>`;
    }
  }

  function renderBlocks() {
    const todayIso = API.toIsoDate(new Date());
    const active = state.blocks.filter((bl) => bl.date >= todayIso);

    if (active.length === 0) {
      el.blocksList.innerHTML = '<div class="empty-state">No tienes días ni horas bloqueadas próximamente.</div>';
      return;
    }

    el.blocksList.innerHTML = active.map((bl) => {
      const target = bl.staffName ? `Solo ${bl.staffName}` : 'Todo el negocio';
      const scope = bl.startTime ? `Hora ${API.formatTime12h(bl.startTime)}` : 'Día completo cerrado';
      return `
        <div class="block-row">
          <div class="block-info">
            <strong>${formatIsoPretty(bl.date)} · ${scope}</strong>
            <span>${escapeHtml(target)} — ${escapeHtml(bl.reason || 'Bloqueo manual')}</span>
          </div>
          <button type="button" class="action-chip action-chip-danger" data-delete-block="${bl.id}">Quitar</button>
        </div>
      `;
    }).join('');
  }

  function populateSelectors() {
    const activeStaff = state.staff.filter((s) => s.isActive);
    const plural = (state.business && state.business.staffLabelPlural) || 'Profesionales';

    el.filterStaffSelect.hidden = activeStaff.length < 2;
    el.filterStaffSelect.innerHTML =
      `<option value="">Todos los ${escapeHtml(plural.toLowerCase())}</option>` +
      activeStaff.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    el.filterStaffSelect.value = state.filterStaffId;

    el.blockScopeStaff.innerHTML =
      `<option value="">Todo el negocio</option>` +
      activeStaff.map((s) => `<option value="${s.id}">Solo: ${escapeHtml(s.name)}</option>`).join('');

    const currency = (state.business && state.business.currency) || 'CUP';
    el.manualService.innerHTML = state.services
      .map((s) => `<option value="${s.id}">${escapeHtml(s.name)} — ${API.formatMoney(s.price, currency)}</option>`)
      .join('');
    el.manualStaff.innerHTML = activeStaff
      .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
      .join('');

    const slots = state.business ? API.generateSlots(state.business, state.business.slotIntervalMinutes) : [];
    const slotOpts = slots.map((t) => `<option value="${t}">${API.formatTime12h(t)}</option>`).join('');
    el.blockHour.innerHTML = slotOpts || '<option value="09:00">09:00 AM</option>';
    el.manualTime.innerHTML = slotOpts || '<option value="09:00">09:00 AM</option>';
  }

  function hydrateSettingsForm() {
    const b = state.business;
    if (!b) return;

    el.cfgName.value = b.name || '';
    el.cfgBusinessType.value = b.businessType || 'general';
    el.cfgTagline.value = b.tagline || '';
    el.cfgAddress.value = b.address || '';
    el.cfgAddressDetails.value = b.addressDetails || '';
    el.cfgPhone.value = b.phone || '';
    el.cfgWhatsapp.value = b.whatsappNumber || '';
    el.cfgCurrency.value = b.currency || 'CUP';
    el.cfgStaffSingular.value = b.staffLabelSingular || 'Especialista';
    el.cfgStaffPlural.value = b.staffLabelPlural || 'Especialistas';

    el.cfgOpenTime.value = b.openTime || '09:00';
    el.cfgCloseTime.value = b.closeTime || '20:00';
    el.cfgBreakEnabled.checked = Boolean(b.breakEnabled);
    el.cfgBreakStart.value = b.breakStart || '12:30';
    el.cfgBreakEnd.value = b.breakEnd || '13:30';
    el.cfgSlotInterval.value = String(b.slotIntervalMinutes || 45);
    el.cfgMaxDaysAhead.value = String(b.maxDaysAhead || 30);
    el.cfgMinNotice.value = String(b.minNoticeMinutes || 30);

    el.workDaysSelector.querySelectorAll('.day-toggle').forEach((btn) => {
      const idx = parseInt(btn.getAttribute('data-day-index'), 10);
      btn.classList.toggle('is-active', (b.workDays || []).includes(idx));
    });

    toggleBreakInputs();
    renderSettingsSlotsPreview();
  }

  function toggleBreakInputs() {
    const active = el.cfgBreakEnabled.checked;
    el.breakTimesRow.style.opacity = active ? '1' : '0.45';
    el.cfgBreakStart.disabled = !active;
    el.cfgBreakEnd.disabled = !active;
  }

  function readSettingsForm() {
    const workDays = [];
    el.workDaysSelector.querySelectorAll('.day-toggle.is-active').forEach((btn) => {
      workDays.push(parseInt(btn.getAttribute('data-day-index'), 10));
    });

    return {
      name: el.cfgName.value.trim(),
      businessType: el.cfgBusinessType.value,
      tagline: el.cfgTagline.value.trim(),
      address: el.cfgAddress.value.trim(),
      addressDetails: el.cfgAddressDetails.value.trim(),
      phone: el.cfgPhone.value.trim(),
      whatsappNumber: el.cfgWhatsapp.value.trim(),
      currency: el.cfgCurrency.value.trim().toUpperCase() || 'CUP',
      staffLabelSingular: el.cfgStaffSingular.value.trim() || 'Especialista',
      staffLabelPlural: el.cfgStaffPlural.value.trim() || 'Especialistas',
      workDays,
      openTime: el.cfgOpenTime.value || '09:00',
      closeTime: el.cfgCloseTime.value || '20:00',
      breakEnabled: el.cfgBreakEnabled.checked,
      breakStart: el.cfgBreakStart.value || '12:30',
      breakEnd: el.cfgBreakEnd.value || '13:30',
      slotIntervalMinutes: parseInt(el.cfgSlotInterval.value, 10) || 45,
      maxDaysAhead: parseInt(el.cfgMaxDaysAhead.value, 10) || 30,
      minNoticeMinutes: parseInt(el.cfgMinNotice.value, 10) || 0,
    };
  }

  function renderSettingsSlotsPreview() {
    const draft = readSettingsForm();
    const slots = API.generateSlots(draft, draft.slotIntervalMinutes);
    const activeNames = [1, 2, 3, 4, 5, 6, 0].filter((d) => draft.workDays.includes(d)).map((d) => DAYS_SHORT_ES[d]);

    el.settingsPreviewMeta.textContent = activeNames.length
      ? `${activeNames.join(', ')} · ${slots.length} turnos al día`
      : 'Selecciona al menos un día laborable.';

    el.settingsSlotsPreview.innerHTML = slots.length
      ? slots.map((t) => `<span class="preview-slot-chip">${API.formatTime12h(t)}</span>`).join('')
      : '<span class="card-desc">Ajusta apertura y cierre para generar turnos.</span>';
  }

  /* =========================================================================
     EVENTOS
  ========================================================================= */
  el.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.loginError.textContent = '';
    const email = el.loginEmail.value.trim();
    const password = el.loginPassword.value;

    if (!email || !password) {
      el.loginError.textContent = 'Completa correo y contraseña.';
      return;
    }

    setLoading(el.loginSubmitBtn, true, 'Entrando…', 'Entrar al panel');
    try {
      const res = await API.login(email, password);
      validateOwnerBelongsToSite(res.user);
      state.token = res.token;
      state.user = res.user;
      sessionStorage.setItem(SESSION_KEY, res.token);
      await loadBusinessWorkspace();
    } catch (err) {
      el.loginError.textContent = err.message || 'Credenciales incorrectas.';
    } finally {
      setLoading(el.loginSubmitBtn, false, 'Entrando…', 'Entrar al panel');
    }
  });

  el.logoutBtn.addEventListener('click', () => {
    state.token = '';
    state.user = null;
    sessionStorage.removeItem(SESSION_KEY);
    el.loginPassword.value = '';
    el.dashboardView.hidden = true;
    el.loginView.hidden = false;
  });

  el.refreshDashboardBtn.addEventListener('click', async () => {
    try {
      await loadBusinessWorkspace();
      showToast('Panel sincronizado');
    } catch (err) {
      showToast(err.message || 'Error al actualizar');
    }
  });

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  document.querySelectorAll('.filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.activeFilter = pill.getAttribute('data-filter');
      state.filterDate = '';
      el.filterDateInput.value = '';
      document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('is-active', p === pill));
      renderBookings();
    });
  });

  el.filterDateInput.addEventListener('change', (e) => {
    state.filterDate = e.target.value;
    document.querySelectorAll('.filter-pill').forEach((p) => p.classList.remove('is-active'));
    renderBookings();
  });

  el.filterStaffSelect.addEventListener('change', (e) => {
    state.filterStaffId = e.target.value;
    renderBookings();
  });

  el.searchBookingsInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderBookings();
  });

  document.addEventListener('click', async (event) => {
    const closeTarget = event.target.closest('[data-close-modal]');
    if (closeTarget) {
      closeModal(closeTarget.getAttribute('data-close-modal'));
      return;
    }

    const statusBtn = event.target.closest('[data-status-action]');
    if (statusBtn) {
      const id = statusBtn.getAttribute('data-id');
      const status = statusBtn.getAttribute('data-status-action');
      statusBtn.disabled = true;
      try {
        const updated = await API.updateBookingStatus(state.token, id, status);
        const idx = state.bookings.findIndex((b) => b.id === id);
        if (idx >= 0) state.bookings[idx] = updated;
        if (status === 'completed' || status === 'cancelled') {
          state.campaigns = await API.getCampaigns(state.token);
          if (status === 'completed') await refreshCouponsOverview();
        }
        renderAll();
        showToast(status === 'cancelled' ? 'Cita cancelada y horario liberado' : 'Estado actualizado');
      } catch (err) {
        showToast(err.message || 'No se pudo actualizar');
      } finally {
        statusBtn.disabled = false;
      }
      return;
    }

    const delBooking = event.target.closest('[data-delete-booking]');
    if (delBooking) {
      if (!confirm('¿Eliminar permanentemente esta cita?')) return;
      const id = delBooking.getAttribute('data-delete-booking');
      try {
        await API.deleteBooking(state.token, id);
        state.bookings = state.bookings.filter((b) => b.id !== id);
        renderAll();
        showToast('Cita eliminada');
      } catch (err) {
        showToast(err.message || 'No se pudo eliminar');
      }
      return;
    }

    const editSvc = event.target.closest('[data-edit-service]');
    if (editSvc) {
      const s = state.services.find((x) => x.id === editSvc.getAttribute('data-edit-service'));
      if (!s) return;
      el.serviceModalTitle.textContent = 'Editar servicio';
      el.svcId.value = s.id;
      el.svcName.value = s.name;
      el.svcBadge.value = s.badgeText || '';
      el.svcDescription.value = s.description || '';
      el.svcFeatures.value = (s.features || []).join('\n');
      el.svcPrice.value = s.price;
      el.svcDuration.value = s.durationMinutes;
      el.svcOrder.value = s.sortOrder;
      el.svcIsActive.checked = s.isActive;
      el.svcIsFeatured.checked = s.isFeatured;
      el.svcIsExtra.checked = s.isExtra;
      el.svcAllowAddons.checked = s.allowExtraAddons;
      el.serviceFormError.textContent = '';
      openModal('serviceModal');
      return;
    }

    const delSvc = event.target.closest('[data-delete-service]');
    if (delSvc) {
      if (!confirm('¿Eliminar este servicio del catálogo?')) return;
      const id = delSvc.getAttribute('data-delete-service');
      try {
        await API.deleteService(state.token, id);
        state.services = state.services.filter((s) => s.id !== id);
        renderAll();
        showToast('Servicio eliminado');
      } catch (err) {
        showToast(err.message || 'No se pudo eliminar');
      }
      return;
    }

    const editStaff = event.target.closest('[data-edit-staff]');
    if (editStaff) {
      const st = state.staff.find((x) => x.id === editStaff.getAttribute('data-edit-staff'));
      if (!st) return;
      el.staffModalTitle.textContent = 'Editar profesional';
      el.stfId.value = st.id;
      el.stfName.value = st.name;
      el.stfOrder.value = st.sortOrder;
      el.stfSpecialty.value = st.specialty || '';
      el.stfIsActive.checked = st.isActive;
      el.stfUseBizSchedule.checked = st.useBusinessSchedule;
      el.staffCustomScheduleBox.hidden = st.useBusinessSchedule;
      el.stfOpenTime.value = st.openTime || '09:00';
      el.stfCloseTime.value = st.closeTime || '20:00';
      el.stfWorkDaysSelector.querySelectorAll('[data-stf-day]').forEach((b) => {
        const d = parseInt(b.getAttribute('data-stf-day'), 10);
        b.classList.toggle('is-active', (st.workDays || []).includes(d));
      });
      el.staffFormError.textContent = '';
      openModal('staffModal');
      return;
    }

    const delStaff = event.target.closest('[data-delete-staff]');
    if (delStaff) {
      if (!confirm('¿Eliminar este profesional? Si ya tiene citas pasadas, se desactivará para preservar el historial.')) return;
      const id = delStaff.getAttribute('data-delete-staff');
      try {
        const res = await API.deleteStaff(state.token, id);
        await loadBusinessWorkspace();
        showToast(res.message || 'Profesional eliminado');
      } catch (err) {
        showToast(err.message || 'No se pudo eliminar');
      }
      return;
    }

    const delBlock = event.target.closest('[data-delete-block]');
    if (delBlock) {
      const id = delBlock.getAttribute('data-delete-block');
      try {
        await API.deleteBlock(state.token, id);
        state.blocks = state.blocks.filter((b) => b.id !== id);
        renderAll();
        showToast('Bloqueo eliminado');
      } catch (err) {
        showToast(err.message || 'No se pudo eliminar');
      }
      return;
    }

    const viewStandings = event.target.closest('[data-view-standings]');
    if (viewStandings) {
      openStandingsModal(viewStandings.getAttribute('data-view-standings'));
      return;
    }

    const editCmp = event.target.closest('[data-edit-campaign]');
    if (editCmp) {
      const c = state.campaigns.find((x) => x.id === editCmp.getAttribute('data-edit-campaign'));
      if (!c) return;
      el.campaignModalTitle.textContent = 'Editar campaña';
      el.campaignPresets.hidden = true;
      el.cmpId.value = c.id;
      el.cmpTitle.value = c.title;
      el.cmpDescription.value = c.description || '';
      el.cmpMode.value = c.mode;
      el.cmpMetric.value = c.metricType;
      el.cmpTopCount.value = c.topCount || 3;
      el.cmpTargetValue.value = c.targetValue || 1;
      el.cmpRewardTitle.value = c.rewardTitle || '';
      el.cmpRewardDetails.value = c.rewardDetails || '';
      el.cmpStartDate.value = c.startDate;
      el.cmpEndDate.value = c.endDate;
      el.cmpAutoEnroll.checked = Boolean(c.autoEnroll);
      el.cmpIsActive.checked = Boolean(c.isActive);
      el.campaignFormError.textContent = '';
      syncCampaignModeFields();
      openModal('campaignModal');
      return;
    }

    const delCmp = event.target.closest('[data-delete-campaign]');
    if (delCmp) {
      if (!confirm('¿Eliminar esta campaña permanentemente?')) return;
      const id = delCmp.getAttribute('data-delete-campaign');
      try {
        await API.deleteCampaign(state.token, id);
        state.campaigns = state.campaigns.filter((c) => c.id !== id);
        renderAll();
        showToast('Campaña eliminada');
      } catch (err) {
        showToast(err.message || 'No se pudo eliminar');
      }
      return;
    }

    const claimBtn = event.target.closest('[data-toggle-claim]');
    if (claimBtn) {
      const cid = claimBtn.getAttribute('data-toggle-claim');
      const custId = claimBtn.getAttribute('data-customer-id');
      const nextClaimed = claimBtn.getAttribute('data-next-claimed') === 'true';
      claimBtn.disabled = true;
      try {
        await API.toggleRewardClaimed(state.token, cid, custId, nextClaimed);
        await openStandingsModal(cid);
        showToast(nextClaimed ? 'Recompensa marcada como entregada' : 'Marca de entrega revertida');
      } catch (err) {
        showToast(err.message || 'No se pudo actualizar');
      }
      return;
    }

    const presetBtn = event.target.closest('[data-preset]');
    if (presetBtn) {
      const p = presetBtn.getAttribute('data-preset');
      const currency = (state.business && state.business.currency) || 'CUP';
      if (p === 'top-visits') {
        el.cmpTitle.value = 'Top 3 Clientes del Mes';
        el.cmpDescription.value = 'Los 3 clientes con más citas completadas durante el mes ganan premios especiales.';
        el.cmpMode.value = 'ranking';
        el.cmpMetric.value = 'visits';
        el.cmpTopCount.value = '3';
        el.cmpRewardTitle.value = 'Servicio Premium Gratis';
        el.cmpRewardDetails.value = '1º Servicio Premium · 2º Servicio Estándar · 3º Extra gratis';
        el.cmpAutoEnroll.checked = true;
      } else if (p === 'top-spend') {
        el.cmpTitle.value = 'Top 3 Clientes VIP';
        el.cmpDescription.value = `Los 3 clientes con mayor consumo acumulado (${currency}) durante la campaña reciben premio VIP.`;
        el.cmpMode.value = 'ranking';
        el.cmpMetric.value = 'spend';
        el.cmpTopCount.value = '3';
        el.cmpRewardTitle.value = '50% de descuento + Extra Gratis';
        el.cmpRewardDetails.value = 'Para el Top 3 al cierre de la campaña';
        el.cmpAutoEnroll.checked = true;
      } else if (p === 'mission-referral') {
        el.cmpTitle.value = 'Reto Trae un Acompañante';
        el.cmpDescription.value = 'Invita a un amigo con tu código o ven acompañado. Cuando complete su cita, desbloqueas tu recompensa.';
        el.cmpMode.value = 'mission';
        el.cmpMetric.value = 'referrals';
        el.cmpTargetValue.value = '1';
        el.cmpRewardTitle.value = 'Servicio Extra Gratis';
        el.cmpRewardDetails.value = 'Válido en tu próxima visita';
        el.cmpAutoEnroll.checked = false;
      }
      syncCampaignModeFields();
    }
  });

  // Abrir modal de nueva campaña + handlers de formularios de campañas
  el.openNewCampaignBtn.addEventListener('click', () => {
    const start = new Date();
    const end = new Date();
    end.setDate(end.getDate() + 30);

    el.campaignModalTitle.textContent = 'Nueva campaña';
    el.campaignPresets.hidden = false;
    el.cmpId.value = '';
    el.campaignForm.reset();
    el.cmpMode.value = 'ranking';
    el.cmpMetric.value = 'visits';
    el.cmpTopCount.value = '3';
    el.cmpTargetValue.value = '3';
    el.cmpStartDate.value = API.toIsoDate(start);
    el.cmpEndDate.value = API.toIsoDate(end);
    el.cmpAutoEnroll.checked = true;
    el.cmpIsActive.checked = true;
    el.campaignFormError.textContent = '';
    syncCampaignModeFields();
    openModal('campaignModal');
  });

  el.cmpMode.addEventListener('change', syncCampaignModeFields);
  el.cmpMetric.addEventListener('change', syncCampaignModeFields);

  el.campaignForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.campaignFormError.textContent = '';
    const id = el.cmpId.value;
    const isMission = el.cmpMode.value === 'mission';

    const payload = {
      title: el.cmpTitle.value.trim(),
      description: el.cmpDescription.value.trim(),
      mode: el.cmpMode.value,
      metricType: el.cmpMetric.value,
      targetValue: isMission ? (parseFloat(el.cmpTargetValue.value) || 1) : null,
      topCount: parseInt(el.cmpTopCount.value, 10) || 3,
      rewardTitle: el.cmpRewardTitle.value.trim(),
      rewardDetails: el.cmpRewardDetails.value.trim(),
      startDate: el.cmpStartDate.value,
      endDate: el.cmpEndDate.value,
      autoEnroll: el.cmpAutoEnroll.checked,
      isActive: el.cmpIsActive.checked,
    };

    setLoading(el.campaignSaveBtn, true, 'Guardando…', 'Guardar campaña');
    try {
      if (id) await API.updateCampaign(state.token, id, payload);
      else await API.createCampaign(state.token, payload);
      state.campaigns = await API.getCampaigns(state.token);
      renderAll();
      closeModal('campaignModal');
      showToast('Campaña guardada');
    } catch (err) {
      el.campaignFormError.textContent = err.message || 'No se pudo guardar la campaña.';
    } finally {
      setLoading(el.campaignSaveBtn, false, 'Guardando…', 'Guardar campaña');
    }
  });

  el.campaignBonusForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cid = el.bonusCampaignId.value;
    const custId = el.bonusCustomerSelect.value;
    if (!cid || !custId) return;

    el.bonusSubmitBtn.disabled = true;
    try {
      const amountVal = parseFloat(el.bonusAmountInput.value);
      if (!amountVal) {
        showToast('Ingresa una cantidad distinta de 0 (ej. 1 o -1).');
        return;
      }
      await API.addCampaignBonus(state.token, cid, {
        customerAccountId: custId,
        amount: amountVal,
        note: el.bonusNoteInput.value.trim() || (amountVal < 0 ? 'Infracción aplicada por admin' : 'Crédito presencial'),
      });
      el.bonusNoteInput.value = '';
      state.campaigns = await API.getCampaigns(state.token);
      renderAll();
      await openStandingsModal(cid);
      showToast(amountVal < 0 ? `${amountVal} punto(s) de infracción descontados` : 'Crédito registrado en el ranking');
    } catch (err) {
      showToast(err.message || 'No se pudo aplicar el ajuste');
    } finally {
      el.bonusSubmitBtn.disabled = false;
    }
  });

  el.openManualBookingBtn.addEventListener('click', () => {
    el.manualBookingError.textContent = '';
    el.manualDate.value = API.toIsoDate(new Date());
    el.manualName.value = '';
    el.manualPhone.value = '';
    el.manualNotes.value = '';
    openModal('manualBookingModal');
  });

  el.openNewServiceBtn.addEventListener('click', () => {
    el.serviceModalTitle.textContent = 'Nuevo servicio';
    el.svcId.value = '';
    el.serviceForm.reset();
    el.svcDuration.value = '45';
    el.svcOrder.value = String(state.services.length + 1);
    el.svcIsActive.checked = true;
    el.serviceFormError.textContent = '';
    openModal('serviceModal');
  });

  el.openNewStaffBtn.addEventListener('click', () => {
    el.staffModalTitle.textContent = `Nuevo ${(state.business?.staffLabelSingular || 'profesional').toLowerCase()}`;
    el.stfId.value = '';
    el.staffForm.reset();
    el.stfOrder.value = String(state.staff.length + 1);
    el.stfIsActive.checked = true;
    el.stfUseBizSchedule.checked = true;
    el.staffCustomScheduleBox.hidden = true;
    el.stfWorkDaysSelector.querySelectorAll('[data-stf-day]').forEach((b) => {
      const d = parseInt(b.getAttribute('data-stf-day'), 10);
      b.classList.toggle('is-active', (state.business?.workDays || [1, 2, 3, 4, 5, 6]).includes(d));
    });
    el.staffFormError.textContent = '';
    openModal('staffModal');
  });

  el.manualBookingForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.manualBookingError.textContent = '';
    setLoading(el.manualSaveBtn, true, 'Guardando…', 'Guardar cita');
    try {
      const created = await API.createManualBooking(state.token, {
        serviceId: el.manualService.value,
        extraServiceIds: [],
        staffMemberId: el.manualStaff.value,
        date: el.manualDate.value,
        startTime: el.manualTime.value,
        clientName: el.manualName.value.trim(),
        clientPhone: el.manualPhone.value.trim(),
        notes: el.manualNotes.value.trim() || null,
        status: el.manualStatus.value,
      });
      state.bookings.push(created);
      renderAll();
      closeModal('manualBookingModal');
      showToast('Cita registrada');
    } catch (err) {
      el.manualBookingError.textContent = err.message || 'No se pudo guardar la cita.';
    } finally {
      setLoading(el.manualSaveBtn, false, 'Guardando…', 'Guardar cita');
    }
  });

  el.serviceForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.serviceFormError.textContent = '';
    const id = el.svcId.value;
    const payload = {
      name: el.svcName.value.trim(),
      badgeText: el.svcBadge.value.trim(),
      description: el.svcDescription.value.trim(),
      features: el.svcFeatures.value.split('\n').map((l) => l.trim()).filter(Boolean),
      price: parseFloat(el.svcPrice.value) || 0,
      durationMinutes: parseInt(el.svcDuration.value, 10) || 45,
      isFeatured: el.svcIsFeatured.checked,
      isExtra: el.svcIsExtra.checked,
      allowExtraAddons: el.svcAllowAddons.checked,
      sortOrder: parseInt(el.svcOrder.value, 10) || 1,
      isActive: el.svcIsActive.checked,
    };

    setLoading(el.serviceSaveBtn, true, 'Guardando…', 'Guardar servicio');
    try {
      if (id) {
        const updated = await API.updateService(state.token, id, payload);
        const idx = state.services.findIndex((s) => s.id === id);
        if (idx >= 0) state.services[idx] = updated;
      } else {
        const created = await API.createService(state.token, payload);
        state.services.push(created);
      }
      state.services.sort((a, b) => a.sortOrder - b.sortOrder);
      renderAll();
      closeModal('serviceModal');
      showToast('Servicio guardado');
    } catch (err) {
      el.serviceFormError.textContent = err.message || 'No se pudo guardar el servicio.';
    } finally {
      setLoading(el.serviceSaveBtn, false, 'Guardando…', 'Guardar servicio');
    }
  });

  el.stfUseBizSchedule.addEventListener('change', () => {
    el.staffCustomScheduleBox.hidden = el.stfUseBizSchedule.checked;
  });

  el.stfWorkDaysSelector.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stf-day]');
    if (btn) btn.classList.toggle('is-active');
  });

  el.staffForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.staffFormError.textContent = '';
    const id = el.stfId.value;
    const useBiz = el.stfUseBizSchedule.checked;
    const customDays = [];
    el.stfWorkDaysSelector.querySelectorAll('[data-stf-day].is-active').forEach((b) => {
      customDays.push(parseInt(b.getAttribute('data-stf-day'), 10));
    });

    const payload = {
      name: el.stfName.value.trim(),
      specialty: el.stfSpecialty.value.trim(),
      bio: '',
      isActive: el.stfIsActive.checked,
      sortOrder: parseInt(el.stfOrder.value, 10) || 1,
      useBusinessSchedule: useBiz,
      workDays: useBiz ? null : customDays,
      openTime: useBiz ? null : el.stfOpenTime.value,
      closeTime: useBiz ? null : el.stfCloseTime.value,
      breakEnabled: useBiz ? null : state.business?.breakEnabled,
      breakStart: useBiz ? null : state.business?.breakStart,
      breakEnd: useBiz ? null : state.business?.breakEnd,
    };

    setLoading(el.staffSaveBtn, true, 'Guardando…', 'Guardar profesional');
    try {
      if (id) await API.updateStaff(state.token, id, payload);
      else await API.createStaff(state.token, payload);
      await loadBusinessWorkspace();
      closeModal('staffModal');
      showToast('Profesional guardado');
    } catch (err) {
      el.staffFormError.textContent = err.message || 'No se pudo guardar.';
    } finally {
      setLoading(el.staffSaveBtn, false, 'Guardando…', 'Guardar profesional');
    }
  });

  el.blockType.addEventListener('change', () => {
    el.blockHourField.hidden = el.blockType.value !== 'HOUR';
  });

  el.addBlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    setLoading(el.saveBlockBtn, true, 'Guardando…', 'Agregar bloqueo');
    try {
      const created = await API.createBlock(state.token, {
        staffMemberId: el.blockScopeStaff.value || null,
        date: el.blockDate.value,
        startTime: el.blockType.value === 'HOUR' ? el.blockHour.value : null,
        reason: el.blockReason.value.trim() || null,
      });
      state.blocks.push(created);
      el.blockReason.value = '';
      renderAll();
      showToast('Bloqueo guardado');
    } catch (err) {
      showToast(err.message || 'No se pudo crear el bloqueo');
    } finally {
      setLoading(el.saveBlockBtn, false, 'Guardando…', 'Agregar bloqueo');
    }
  });

  el.workDaysSelector.addEventListener('click', (e) => {
    const btn = e.target.closest('.day-toggle');
    if (btn) {
      btn.classList.toggle('is-active');
      renderSettingsSlotsPreview();
    }
  });

  [el.cfgOpenTime, el.cfgCloseTime, el.cfgBreakEnabled, el.cfgBreakStart, el.cfgBreakEnd, el.cfgSlotInterval]
    .forEach((inp) => inp.addEventListener('change', () => {
      toggleBreakInputs();
      renderSettingsSlotsPreview();
    }));

  el.settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = readSettingsForm();
    if (payload.workDays.length === 0) {
      showToast('Selecciona al menos un día laborable.');
      return;
    }

    setLoading(el.saveSettingsBtn, true, 'Guardando…', 'Guardar cambios');
    try {
      const res = await API.updateBusiness(state.token, payload);
      state.business = res.business;
      await loadBusinessWorkspace();
      showToast('Configuración del negocio actualizada');
    } catch (err) {
      showToast(err.message || 'No se pudo guardar');
    } finally {
      setLoading(el.saveSettingsBtn, false, 'Guardando…', 'Guardar cambios');
    }
  });

  /* =========================================================================
     ALMACÉN DE CUPONES, ESCÁNER QR CON CÁMARA Y AUDITORÍA DE ALERTAS
  ========================================================================= */
  const COUPON_STATUS_LABELS = {
    active: 'Activo',
    redeemed: 'Consumido',
    revoked: 'Anulado',
    expired: 'Vencido',
  };

  const MOVEMENT_LABELS = {
    issued_referral_inviter: 'Emitido · Invitador',
    issued_referral_invited: 'Emitido · Referido',
    issued_loyalty_milestone: 'Emitido · 10 Cortes',
    issued_manual: 'Emitido · Admin',
    redeemed_qr: 'Canjeado · QR',
    redeemed_manual: 'Canjeado · Código',
    revoked: 'Anulado',
    scan_rejected_used: 'Rechazado · Ya usado',
    scan_rejected_invalid: 'Rechazado · QR inválido',
    scan_rejected_expired: 'Rechazado · Vencido/Anulado',
    referral_blocked_suspicious: 'Bloqueado · Sospechoso',
    settings_updated: 'Ajuste de %',
  };

  function formatDateTimeEs(isoUtc) {
    if (!isoUtc) return '—';
    const d = new Date(isoUtc);
    if (Number.isNaN(d.getTime())) return isoUtc;
    return d.toLocaleString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  async function refreshCouponsOverview() {
    if (!state.token) return;
    try {
      state.couponsOverview = await API.getAdminCouponsOverview(state.token);
      renderCouponsOverview();
    } catch (err) {
      showToast(err.message || 'No se pudo actualizar el almacén de cupones.');
    }
  }

  function renderCouponsOverview() {
    const ov = state.couponsOverview;
    if (!ov) return;

    const settings = ov.settings || {};
    const alertsCount = Number(ov.unacknowledgedAlertsCount) || 0;

    if (el.tabCouponsCount) el.tabCouponsCount.textContent = String(ov.totalActiveCoupons || 0);
    if (el.tabCouponsAlertDot) el.tabCouponsAlertDot.hidden = alertsCount === 0;

    // Banner global de movimientos extraños
    if (el.globalCouponAlertsBanner) {
      el.globalCouponAlertsBanner.hidden = alertsCount === 0;
      if (alertsCount > 0) {
        el.globalAlertsTitle.textContent = `⚠ ${alertsCount} ${alertsCount === 1 ? 'movimiento extraño detectado' : 'movimientos extraños detectados'} en cupones`;
        const first = (ov.activeAlerts || [])[0];
        el.globalAlertsSubtitle.textContent = first && first.anomalyReason
          ? first.anomalyReason
          : 'Revisa los intentos sospechosos registrados en la auditoría de cupones.';
      }
    }

    // Ajustes de % de cupones
    if (el.cpnReferralEnabled) el.cpnReferralEnabled.checked = Boolean(settings.referralCouponsEnabled);
    if (el.cpnReferrerPct) el.cpnReferrerPct.value = String(settings.referrerDiscountPercent ?? 15);
    if (el.cpnReferredPct) el.cpnReferredPct.value = String(settings.referredDiscountPercent ?? 15);
    if (el.cpnValidityDays) el.cpnValidityDays.value = String(settings.defaultValidityDays ?? 60);

    // Mini estadísticas
    if (el.cpnStatActive) el.cpnStatActive.textContent = String(ov.totalActiveCoupons || 0);
    if (el.cpnStatRedeemed) el.cpnStatRedeemed.textContent = String(ov.totalRedeemedCoupons || 0);
    if (el.cpnStatAlerts) el.cpnStatAlerts.textContent = String(alertsCount);

    // Resumen en pestaña Negocio y Horarios (Ajustes)
    if (el.settingsCouponsSummary) {
      const refText = settings.referralCouponsEnabled
        ? `Referidos activos: ${settings.referrerDiscountPercent}% para quien invita y ${settings.referredDiscountPercent}% para el invitado.`
        : 'Cupones automáticos por referido pausados.';
      el.settingsCouponsSummary.textContent = `${refText} Actualmente hay ${ov.totalActiveCoupons || 0} cupón(es) activos en las bolsas de clientes${alertsCount > 0 ? ` y ${alertsCount} alerta(s) sin revisar.` : '.'}`;
    }

    renderCouponAlerts(ov.activeAlerts || []);
    renderCouponWallets(ov.wallets || []);
    renderCouponMovements(ov.recentMovements || []);
  }

  function renderMovementRowHtml(m, showAckBtn = false) {
    const label = MOVEMENT_LABELS[m.movementType] || m.movementType;
    const isCritical = m.severity === 'critical';
    const isSuspicious = Boolean(m.isSuspicious);
    const rowCls = ['movement-row'];
    if (isCritical) rowCls.push('is-critical');
    else if (isSuspicious) rowCls.push('is-suspicious');

    const pillCls = isSuspicious
      ? 'mini-pill mini-pill-danger'
      : (m.movementType.startsWith('redeemed') ? 'mini-pill mini-pill-green' : 'mini-pill mini-pill-accent');

    return `
      <div class="${rowCls.join(' ')}">
        <div class="movement-main">
          <div class="movement-badges">
            <span class="${pillCls}">${escapeHtml(label)}</span>
            ${isSuspicious ? `<span class="mini-pill mini-pill-danger">${isCritical ? '⚠ CRÍTICO' : '⚠ EXTRAÑO'}</span>` : ''}
            ${m.couponCode ? `<span class="mini-pill">${escapeHtml(m.couponCode)}</span>` : ''}
            ${m.discountValue != null ? `<span class="mini-pill">${Number(m.discountValue)}% OFF</span>` : ''}
          </div>
          <div class="movement-details">${escapeHtml(m.details)}</div>
          ${m.anomalyReason ? `<div class="movement-anomaly-note">Motivo alerta: ${escapeHtml(m.anomalyReason)}</div>` : ''}
          <div class="movement-meta mono">
            ${escapeHtml(formatDateTimeEs(m.createdAtUtc))} · Cliente: ${escapeHtml(m.customerName || '—')} · Actor: ${escapeHtml(m.actorName || m.actorType)}${m.ipAddress ? ` · IP: ${escapeHtml(m.ipAddress)}` : ''}
          </div>
        </div>
        ${showAckBtn && !m.acknowledgedAtUtc
          ? `<button type="button" class="action-chip" data-ack-alert="${m.id}">✓ Revisada</button>`
          : (isSuspicious && m.acknowledgedAtUtc ? '<span class="mini-pill">Revisada ✓</span>' : '')}
      </div>
    `;
  }

  function renderCouponAlerts(alerts) {
    if (!el.couponAlertsCard || !el.couponAlertsList) return;
    el.couponAlertsCard.hidden = alerts.length === 0;
    if (el.couponAlertsCountLabel) el.couponAlertsCountLabel.textContent = String(alerts.length);
    if (alerts.length === 0) return;

    el.couponAlertsList.innerHTML = alerts.map((m) => renderMovementRowHtml(m, true)).join('');
  }

  function renderCouponWallets(wallets) {
    if (!el.couponWalletsList) return;
    const q = (state.walletsSearch || '').trim().toLowerCase();

    const filtered = wallets.filter((w) => {
      if (!q) return true;
      const couponMatch = (w.coupons || []).some((c) =>
        `${c.code} ${c.title}`.toLowerCase().includes(q)
      );
      const acctMatch = `${w.fullName} ${w.email} ${w.phone} ${w.referralCode}`.toLowerCase().includes(q);
      return acctMatch || couponMatch;
    });

    if (filtered.length === 0) {
      el.couponWalletsList.innerHTML = '<div class="empty-state">No hay cuentas de clientes registradas que coincidan.</div>';
      return;
    }

    el.couponWalletsList.innerHTML = filtered.map((w) => {
      const coupons = w.coupons || [];
      const couponsHtml = coupons.length === 0
        ? '<p class="entity-desc" style="margin:0;">Sin cupones en su bolsa todavía.</p>'
        : `<div class="wallet-coupons-grid">
            ${coupons.map((c) => {
              const isActive = c.status === 'active';
              const statusCls = isActive
                ? 'mini-pill mini-pill-green'
                : (c.status === 'redeemed' ? 'mini-pill' : 'mini-pill mini-pill-danger');
              const expTxt = c.expiresAtUtc ? `Vence ${formatDateTimeEs(c.expiresAtUtc)}` : 'Sin vencimiento';
              return `
                <div class="admin-coupon-pill-card ${isActive ? '' : 'is-inactive'}">
                  <div class="admin-coupon-top">
                    <span class="admin-coupon-pct">${Number(c.discountValue)}% OFF</span>
                    <span class="${statusCls}">${escapeHtml(COUPON_STATUS_LABELS[c.status] || c.status)}</span>
                  </div>
                  <p class="admin-coupon-title">${escapeHtml(c.title)}</p>
                  <div class="admin-coupon-sub mono">${escapeHtml(c.code)}</div>
                  <div class="admin-coupon-sub">${isActive ? escapeHtml(expTxt) : (c.redeemedAtUtc ? `Canjeado: ${escapeHtml(formatDateTimeEs(c.redeemedAtUtc))}` : 'Inactivo')}</div>
                  ${isActive ? `
                    <div class="admin-coupon-actions">
                      <button type="button" class="action-chip action-chip-primary" data-redeem-coupon-code="${escapeHtml(c.code)}">✓ Consumir</button>
                      <button type="button" class="action-chip action-chip-danger" data-revoke-coupon="${c.id}">Anular</button>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>`;

      return `
        <article class="wallet-account-card">
          <div class="wallet-account-head">
            <div class="wallet-account-info">
              <strong>${escapeHtml(w.fullName)}</strong>
              <span>${escapeHtml(w.email)} · ${escapeHtml(w.phone)} · Ref: <strong class="mono">${escapeHtml(w.referralCode)}</strong></span>
            </div>
            <div class="wallet-account-meta">
              <span class="mini-pill mini-pill-green">${w.activeCouponsCount} activos</span>
              <span class="mini-pill">${w.redeemedCouponsCount} usados</span>
              <button type="button" class="action-chip" data-issue-for-customer="${w.customerId}">+ Dar cupón</button>
            </div>
          </div>
          ${couponsHtml}
        </article>
      `;
    }).join('');
  }

  function renderCouponMovements(movements) {
    if (!el.couponMovementsList) return;
    const f = state.movementsFilter || 'all';
    const filtered = movements.filter((m) => {
      if (f === 'suspicious') return Boolean(m.isSuspicious);
      if (f === 'issued') return m.movementType.startsWith('issued_');
      if (f === 'redeemed') return m.movementType.startsWith('redeemed_');
      if (f === 'rejected') return m.movementType.startsWith('scan_rejected_') || m.movementType === 'revoked' || m.movementType === 'referral_blocked_suspicious';
      return true;
    });

    if (filtered.length === 0) {
      el.couponMovementsList.innerHTML = '<div class="empty-state">No hay movimientos de cupones para este filtro.</div>';
      return;
    }

    el.couponMovementsList.innerHTML = filtered.map((m) => renderMovementRowHtml(m, Boolean(m.isSuspicious && !m.acknowledgedAtUtc))).join('');
  }

  // ---- Escáner QR con cámara (jsQR) + verificación y consumo atómico ----
  function stopQrCamera() {
    state.qrScanning = false;
    if (state.qrRafId) {
      cancelAnimationFrame(state.qrRafId);
      state.qrRafId = null;
    }
    if (state.qrStream) {
      state.qrStream.getTracks().forEach((t) => t.stop());
      state.qrStream = null;
    }
    if (el.qrVideo) el.qrVideo.srcObject = null;
  }

  async function startQrCamera() {
    stopQrCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (el.qrCameraStatus) el.qrCameraStatus.textContent = 'Cámara no disponible en este navegador. Usa el código manual abajo.';
      return;
    }
    if (el.qrCameraStatus) el.qrCameraStatus.textContent = 'Solicitando acceso a la cámara…';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      state.qrStream = stream;
      el.qrVideo.srcObject = stream;
      await el.qrVideo.play();
      state.qrScanning = true;
      if (el.qrCameraStatus) el.qrCameraStatus.textContent = 'Apunta la cámara al QR del cupón…';
      state.qrRafId = requestAnimationFrame(scanQrFrame);
    } catch {
      if (el.qrCameraStatus) el.qrCameraStatus.textContent = 'No se pudo abrir la cámara (permiso denegado). Ingresa el código manual abajo.';
    }
  }

  function scanQrFrame() {
    if (!state.qrScanning || !el.qrVideo || !el.qrCanvas) return;
    if (el.qrVideo.readyState === el.qrVideo.HAVE_ENOUGH_DATA && typeof window.jsQR === 'function') {
      const w = el.qrVideo.videoWidth;
      const h = el.qrVideo.videoHeight;
      if (w > 0 && h > 0) {
        el.qrCanvas.width = w;
        el.qrCanvas.height = h;
        const ctx = el.qrCanvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(el.qrVideo, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const hit = window.jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
        if (hit && hit.data) {
          state.qrScanning = false;
          if (el.qrCameraStatus) el.qrCameraStatus.textContent = 'QR detectado. Verificando autenticidad…';
          verifyScannedQr(hit.data, true);
          return;
        }
      }
    }
    state.qrRafId = requestAnimationFrame(scanQrFrame);
  }

  function openQrScanner() {
    state.qrPendingToken = '';
    if (el.manualQrInput) el.manualQrInput.value = '';
    if (el.qrScanResultBox) {
      el.qrScanResultBox.hidden = true;
      el.qrScanResultBox.innerHTML = '';
      el.qrScanResultBox.classList.remove('is-valid', 'is-invalid');
    }
    openModal('qrScannerModal');
    startQrCamera();
  }

  async function verifyScannedQr(rawToken, isCameraScan) {
    const clean = (rawToken || '').trim();
    if (!clean) return;
    state.qrPendingToken = clean;
    state.qrPendingIsCamera = isCameraScan;

    if (el.qrScanResultBox) {
      el.qrScanResultBox.hidden = false;
      el.qrScanResultBox.classList.remove('is-valid', 'is-invalid');
      el.qrScanResultBox.innerHTML = '<span class="mono">Verificando firma y estado del cupón…</span>';
    }

    try {
      const res = await API.verifyCouponQr(state.token, clean, isCameraScan);
      if (res.valid) {
        el.qrScanResultBox.classList.add('is-valid');
        el.qrScanResultBox.innerHTML = `
          <div>
            <span class="mini-pill mini-pill-green">✓ CUPÓN AUTÉNTICO Y ACTIVO</span>
            <h4 style="margin:8px 0 4px; font-size:1.05rem;">${Number(res.discountValue)}% OFF · ${escapeHtml(res.title || 'Cupón')}</h4>
            <p style="margin:0; font-size:0.86rem; color:var(--ink-secondary);">
              Cliente: <strong>${escapeHtml(res.customerName || '—')}</strong>${res.customerPhone ? ` (${escapeHtml(res.customerPhone)})` : ''} · Código: <span class="mono">${escapeHtml(res.code)}</span>
            </p>
          </div>
          <div class="qr-scan-actions">
            <button type="button" class="btn btn-primary btn-sm" data-confirm-redeem-qr="1">✓ Confirmar y eliminar cupón</button>
            <button type="button" class="btn btn-ghost btn-sm" data-rescan-qr="1">Escanear otro</button>
          </div>
        `;
      } else {
        el.qrScanResultBox.classList.add('is-invalid');
        el.qrScanResultBox.innerHTML = `
          <div>
            <span class="mini-pill mini-pill-danger">⚠ RECHAZADO · MOVIMIENTO EXTRAÑO REGISTRADO</span>
            <h4 style="margin:8px 0 4px; font-size:1rem; color:#9A3B30;">${escapeHtml(res.message || 'Cupón no válido')}</h4>
            ${res.customerName ? `<p style="margin:0; font-size:0.84rem;">Cuenta: <strong>${escapeHtml(res.customerName)}</strong> · Código: <span class="mono">${escapeHtml(res.code || '')}</span></p>` : ''}
          </div>
          <div class="qr-scan-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-rescan-qr="1">Volver a escanear</button>
          </div>
        `;
        await refreshCouponsOverview();
      }
    } catch (err) {
      el.qrScanResultBox.classList.add('is-invalid');
      el.qrScanResultBox.innerHTML = `
        <strong style="color:#9A3B30;">${escapeHtml(err.message || 'No se pudo verificar el cupón.')}</strong>
        <div class="qr-scan-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-rescan-qr="1">Reintentar</button>
        </div>
      `;
    }
  }

  async function confirmRedeemScannedQr() {
    if (!state.qrPendingToken) return;
    try {
      const res = await API.redeemCouponQr(state.token, state.qrPendingToken, state.qrPendingIsCamera);
      if (res.valid) {
        el.qrScanResultBox.classList.remove('is-invalid');
        el.qrScanResultBox.classList.add('is-valid');
        el.qrScanResultBox.innerHTML = `
          <div>
            <span class="mini-pill mini-pill-green">✓ CONSUMIDO Y ELIMINADO DE LA BOLSA</span>
            <h4 style="margin:8px 0 4px; font-size:1.05rem;">${escapeHtml(res.message)}</h4>
            ${res.isSuspicious && res.anomalyReason ? `<p class="movement-anomaly-note" style="margin:6px 0 0;">⚠ Aviso: ${escapeHtml(res.anomalyReason)}</p>` : ''}
          </div>
          <div class="qr-scan-actions">
            <button type="button" class="btn btn-primary btn-sm" data-rescan-qr="1">Escanear otro cupón</button>
            <button type="button" class="btn btn-ghost btn-sm" data-close-modal="qrScannerModal">Cerrar</button>
          </div>
        `;
        showToast(`Cupón #${res.code} consumido (${Number(res.discountValue)}% OFF)`);
        await refreshCouponsOverview();
      } else {
        el.qrScanResultBox.classList.remove('is-valid');
        el.qrScanResultBox.classList.add('is-invalid');
        el.qrScanResultBox.innerHTML = `
          <span class="mini-pill mini-pill-danger">⚠ NO SE PUDO CONSUMIR</span>
          <strong style="color:#9A3B30;">${escapeHtml(res.message || 'Cupón inválido o ya usado.')}</strong>
          <div class="qr-scan-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-rescan-qr="1">Volver a escanear</button>
          </div>
        `;
        await refreshCouponsOverview();
      }
    } catch (err) {
      showToast(err.message || 'Error al consumir el cupón.');
    }
  }

  function openIssueCouponModal(preselectedCustomerId = '') {
    const wallets = (state.couponsOverview && state.couponsOverview.wallets) || [];
    const list = wallets.length > 0
      ? wallets.map((w) => ({ id: w.customerId, fullName: w.fullName, email: w.email }))
      : state.customers;

    if (!list || list.length === 0) {
      showToast('Aún no hay cuentas de clientes registradas para emitir cupones.');
      return;
    }

    el.issueCouponCustomer.innerHTML = list.map((c) => `
      <option value="${c.id}" ${c.id === preselectedCustomerId ? 'selected' : ''}>
        ${escapeHtml(c.fullName)} (${escapeHtml(c.email)})
      </option>
    `).join('');

    const defaultPct = (state.couponsOverview && state.couponsOverview.settings && state.couponsOverview.settings.referrerDiscountPercent) || 15;
    const defaultDays = (state.couponsOverview && state.couponsOverview.settings && state.couponsOverview.settings.defaultValidityDays) ?? 60;
    el.issueCouponTitle.value = `Cupón ${defaultPct}% de descuento`;
    el.issueCouponPct.value = String(defaultPct);
    el.issueCouponDays.value = String(defaultDays);
    el.issueCouponDesc.value = '';
    el.issueCouponError.textContent = '';
    openModal('issueCouponModal');
  }

  // ---- Listeners del módulo de Cupones ----
  el.goToCouponAlertsBtn?.addEventListener('click', () => {
    switchTab('cupones');
    el.couponAlertsCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  el.settingsOpenCouponsBtn?.addEventListener('click', () => switchTab('cupones'));
  el.settingsOpenQrBtn?.addEventListener('click', openQrScanner);
  el.openQrScannerBtn?.addEventListener('click', openQrScanner);
  el.openIssueCouponBtn?.addEventListener('click', () => openIssueCouponModal(''));

  el.searchWalletsInput?.addEventListener('input', (e) => {
    state.walletsSearch = e.target.value;
    if (state.couponsOverview) renderCouponWallets(state.couponsOverview.wallets || []);
  });

  el.movementsFilterPills?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mov-filter]');
    if (!btn) return;
    state.movementsFilter = btn.getAttribute('data-mov-filter');
    el.movementsFilterPills.querySelectorAll('[data-mov-filter]').forEach((p) => {
      p.classList.toggle('is-active', p === btn);
    });
    if (state.couponsOverview) renderCouponMovements(state.couponsOverview.recentMovements || []);
  });

  el.couponSettingsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setLoading(el.saveCouponSettingsBtn, true, 'Guardando…', 'Guardar ajustes de cupones');
    try {
      await API.updateCouponSettings(state.token, {
        referralCouponsEnabled: el.cpnReferralEnabled.checked,
        referrerDiscountPercent: parseInt(el.cpnReferrerPct.value, 10) || 15,
        referredDiscountPercent: parseInt(el.cpnReferredPct.value, 10) || 15,
        defaultValidityDays: Math.max(0, parseInt(el.cpnValidityDays.value, 10) || 0),
      });
      await refreshCouponsOverview();
      showToast('Ajustes de cupones actualizados');
    } catch (err) {
      showToast(err.message || 'No se pudieron guardar los ajustes de cupones.');
    } finally {
      setLoading(el.saveCouponSettingsBtn, false, 'Guardando…', 'Guardar ajustes de cupones');
    }
  });

  el.issueCouponForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.issueCouponError.textContent = '';
    setLoading(el.issueCouponSubmitBtn, true, 'Emitiendo…', 'Emitir cupón único con QR');
    try {
      await API.issueManualCoupon(state.token, {
        customerAccountId: el.issueCouponCustomer.value,
        title: el.issueCouponTitle.value.trim(),
        description: el.issueCouponDesc.value.trim() || null,
        discountPercent: parseFloat(el.issueCouponPct.value) || 15,
        validityDays: el.issueCouponDays.value === '' ? null : parseInt(el.issueCouponDays.value, 10),
      });
      closeModal('issueCouponModal');
      await refreshCouponsOverview();
      showToast('Cupón único con QR añadido a la bolsa del cliente');
    } catch (err) {
      el.issueCouponError.textContent = err.message || 'No se pudo emitir el cupón.';
    } finally {
      setLoading(el.issueCouponSubmitBtn, false, 'Emitiendo…', 'Emitir cupón único con QR');
    }
  });

  el.manualQrForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (el.manualQrInput?.value || '').trim();
    if (!val) return;
    state.qrScanning = false;
    verifyScannedQr(val, false);
  });

  el.ackAllAlertsBtn?.addEventListener('click', async () => {
    try {
      await API.ackAllCouponAlerts(state.token);
      await refreshCouponsOverview();
      showToast('Alertas marcadas como revisadas');
    } catch (err) {
      showToast(err.message || 'No se pudieron actualizar las alertas.');
    }
  });

  document.addEventListener('click', async (event) => {
    const confirmRedeem = event.target.closest('[data-confirm-redeem-qr]');
    if (confirmRedeem) {
      confirmRedeem.disabled = true;
      await confirmRedeemScannedQr();
      return;
    }

    const rescanBtn = event.target.closest('[data-rescan-qr]');
    if (rescanBtn) {
      state.qrPendingToken = '';
      if (el.manualQrInput) el.manualQrInput.value = '';
      if (el.qrScanResultBox) el.qrScanResultBox.hidden = true;
      if (state.qrStream) {
        state.qrScanning = true;
        if (el.qrCameraStatus) el.qrCameraStatus.textContent = 'Apunta la cámara al QR del cupón…';
        state.qrRafId = requestAnimationFrame(scanQrFrame);
      } else {
        startQrCamera();
      }
      return;
    }

    const issueForBtn = event.target.closest('[data-issue-for-customer]');
    if (issueForBtn) {
      openIssueCouponModal(issueForBtn.getAttribute('data-issue-for-customer'));
      return;
    }

    const directRedeem = event.target.closest('[data-redeem-coupon-code]');
    if (directRedeem) {
      const code = directRedeem.getAttribute('data-redeem-coupon-code');
      if (!confirm(`¿Consumir y eliminar el cupón #${code} de la bolsa del cliente?`)) return;
      directRedeem.disabled = true;
      try {
        const res = await API.redeemCouponQr(state.token, code, false);
        showToast(res.message || 'Cupón consumido');
        await refreshCouponsOverview();
      } catch (err) {
        showToast(err.message || 'No se pudo consumir el cupón.');
      }
      return;
    }

    const revokeBtn = event.target.closest('[data-revoke-coupon]');
    if (revokeBtn) {
      const id = revokeBtn.getAttribute('data-revoke-coupon');
      const reason = prompt('Motivo de anulación (opcional):', 'Anulado por el administrador');
      if (reason === null) return;
      revokeBtn.disabled = true;
      try {
        await API.revokeCoupon(state.token, id, reason);
        showToast('Cupón anulado y movimiento registrado');
        await refreshCouponsOverview();
      } catch (err) {
        showToast(err.message || 'No se pudo anular el cupón.');
      }
      return;
    }

    const ackBtn = event.target.closest('[data-ack-alert]');
    if (ackBtn) {
      const movId = ackBtn.getAttribute('data-ack-alert');
      ackBtn.disabled = true;
      try {
        await API.ackCouponAlert(state.token, movId);
        await refreshCouponsOverview();
        showToast('Alerta marcada como revisada');
      } catch (err) {
        showToast(err.message || 'No se pudo actualizar la alerta.');
      }
      return;
    }

    // Sumar +1 punto/sello rápido directo desde el ranking de campaña
    const cmpPlusBtn = event.target.closest('[data-campaign-quick-plus]');
    if (cmpPlusBtn) {
      const cid = cmpPlusBtn.getAttribute('data-campaign-quick-plus');
      const custId = cmpPlusBtn.getAttribute('data-customer-id');
      const custName = cmpPlusBtn.getAttribute('data-customer-name') || 'este cliente';
      cmpPlusBtn.disabled = true;
      try {
        const res = await API.addCampaignBonus(state.token, cid, {
          customerAccountId: custId,
          amount: 1,
          note: 'Sello manual (+1) agregado por admin',
        });
        state.campaigns = await API.getCampaigns(state.token);
        await refreshCouponsOverview();
        renderAll();
        await openStandingsModal(cid);
        const extra = res && res.mintedCoupons > 0 ? ' · ¡Cupón QR de regalo emitido automáticamente!' : '';
        showToast(`+1 sello sumado a ${custName}${extra}`);
      } catch (err) {
        showToast(err.message || 'No se pudo sumar el punto.');
      }
      return;
    }

    // Descontar -1 punto de infracción directo desde el ranking de campaña
    const cmpInfBtn = event.target.closest('[data-campaign-infraction]');
    if (cmpInfBtn) {
      const cid = cmpInfBtn.getAttribute('data-campaign-infraction');
      const custId = cmpInfBtn.getAttribute('data-customer-id');
      const custName = cmpInfBtn.getAttribute('data-customer-name') || 'este cliente';
      const note = prompt(
        `¿Restar -1 punto de infracción a ${custName} en esta campaña?\nMotivo:`,
        'Infracción: cancelación mismo día o tardanza >10 min (-1 pt)'
      );
      if (note === null) return;
      cmpInfBtn.disabled = true;
      try {
        await API.addCampaignBonus(state.token, cid, {
          customerAccountId: custId,
          amount: -1,
          note: note.trim() || 'Infracción (-1 pt)',
        });
        state.campaigns = await API.getCampaigns(state.token);
        renderAll();
        await openStandingsModal(cid);
        showToast(`-1 punto de infracción aplicado a ${custName}`);
      } catch (err) {
        showToast(err.message || 'No se pudo descontar el punto.');
      }
      return;
    }

    // Descontar -1 punto de infracción desde una cita en la pestaña Citas
    const bookingInfBtn = event.target.closest('[data-booking-infraction]');
    if (bookingInfBtn) {
      const bid = bookingInfBtn.getAttribute('data-booking-infraction');
      const booking = state.bookings.find((x) => x.id === bid);
      if (!booking || !booking.customerAccountId) return;

      const eligibleCampaigns = state.campaigns.filter((c) => c.status === 'active');
      const list = eligibleCampaigns.length > 0 ? eligibleCampaigns : state.campaigns;
      if (list.length === 0) {
        showToast('No hay campañas disponibles para descontar puntos.');
        return;
      }

      el.infBookingId.value = booking.id;
      el.infCustomerId.value = booking.customerAccountId;
      el.infractionModalDesc.textContent = `Cliente: ${booking.clientName} · Cita #${booking.code} (${formatIsoPretty(booking.date)} ${API.formatTime12h(booking.startTime)}). Se descontará -1 punto normal en la campaña elegida.`;
      el.infCampaignSelect.innerHTML = list.map((c) => `
        <option value="${c.id}">${escapeHtml(c.title)} (${c.status === 'active' ? 'Activa' : c.status})</option>
      `).join('');

      const wasSameDayCancel = Boolean(booking.notes && booking.notes.includes('Cancelada por cliente el mismo día'));
      el.infReasonSelect.selectedIndex = wasSameDayCancel ? 0 : 1;

      const isStillOpen = booking.status === 'pending' || booking.status === 'confirmed';
      el.infCancelBookingRow.hidden = !isStillOpen;
      el.infCancelBookingCheck.checked = isStillOpen && !wasSameDayCancel;
      el.infractionFormError.textContent = '';
      openModal('infractionModal');
    }
  });

  async function saveFeaturedLoyaltyConfig(pctInput, daysInput, btnEl) {
    const pct = parseInt(pctInput?.value || '20', 10);
    const validityDays = parseInt(daysInput?.value ?? '30', 10);
    if (Number.isNaN(pct) || pct < 1 || pct > 100) {
      showToast('El porcentaje debe estar entre 1% y 100%.');
      return;
    }
    if (Number.isNaN(validityDays) || validityDays < 0 || validityDays > 365) {
      showToast('La vigencia del cupón debe estar entre 0 y 365 días (0 = sin vencimiento).');
      return;
    }
    setLoading(btnEl, true, 'Guardando…', 'Guardar Corte #5');
    try {
      await API.updateFeaturedLoyalty(state.token, {
        midMilestonePercent: pct,
        midMilestoneValidityDays: validityDays,
      });
      state.campaigns = await API.getCampaigns(state.token);
      renderAll();
      const vLabel = validityDays > 0 ? `${validityDays} días` : 'sin vencimiento';
      showToast(`Corte #5 actualizado: ${pct}% OFF · vigencia ${vLabel}`);
    } catch (err) {
      showToast(err.message || 'No se pudo actualizar los ajustes del Corte #5.');
    } finally {
      setLoading(btnEl, false, 'Guardando…', 'Guardar Corte #5');
    }
  }

  el.featuredLoyaltyForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveFeaturedLoyaltyConfig(el.featuredLoyaltyPct, el.featuredLoyaltyValidityDays, el.saveFeaturedLoyaltyBtn);
  });

  el.settingsSaveLoyaltyBtn?.addEventListener('click', async () => {
    await saveFeaturedLoyaltyConfig(el.settingsLoyaltyPct, el.settingsLoyaltyValidityDays, el.settingsSaveLoyaltyBtn);
  });

  el.infractionForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bid = el.infBookingId.value;
    const custId = el.infCustomerId.value;
    const cid = el.infCampaignSelect.value;
    if (!custId || !cid) return;

    el.infractionFormError.textContent = '';
    setLoading(el.infractionSubmitBtn, true, 'Aplicando…', 'Aplicar -1 punto de infracción');
    try {
      await API.addCampaignBonus(state.token, cid, {
        customerAccountId: custId,
        amount: -1,
        note: el.infReasonSelect.value || 'Infracción (-1 pt)',
      });

      if (bid && !el.infCancelBookingRow.hidden && el.infCancelBookingCheck.checked) {
        const updated = await API.updateBookingStatus(state.token, bid, 'cancelled');
        const idx = state.bookings.findIndex((b) => b.id === bid);
        if (idx >= 0) state.bookings[idx] = updated;
      }

      state.campaigns = await API.getCampaigns(state.token);
      renderAll();
      closeModal('infractionModal');
      showToast('Infracción aplicada (-1 punto en campaña)');
    } catch (err) {
      el.infractionFormError.textContent = err.message || 'No se pudo aplicar la infracción.';
    } finally {
      setLoading(el.infractionSubmitBtn, false, 'Aplicando…', 'Aplicar -1 punto de infracción');
    }
  });

  /* =========================================================================
     INICIALIZACIÓN DE SESIÓN
  ========================================================================= */
  el.blockDate.value = API.toIsoDate(new Date());

  const savedToken = sessionStorage.getItem(SESSION_KEY);
  if (savedToken) {
    API.me(savedToken)
      .then(async (user) => {
        validateOwnerBelongsToSite(user);
        state.token = savedToken;
        state.user = user;
        await loadBusinessWorkspace();
      })
      .catch(() => {
        sessionStorage.removeItem(SESSION_KEY);
      });
  }
})();
