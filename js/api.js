/**
 * Cliente HTTP del Frontend Cliente (Sitio público + Cuenta Cliente + Panel del Dueño)
 * Expone únicamente endpoints públicos (/api/public/*), clientes (/api/customer/*),
 * autenticación (/api/auth/*) y gestión del propio negocio (/api/admin/*).
 */

window.PlatformAPI = (() => {
  'use strict';

  function getBaseUrl() {
    const raw = (window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL) || 'http://localhost:5150';
    return raw.replace(/\/+$/, '');
  }

  async function request(path, { method = 'GET', body = null, token = null } = {}) {
    const headers = {};
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;

    let response;
    try {
      response = await fetch(`${getBaseUrl()}${path}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
      });
    } catch {
      const err = new Error('No se pudo conectar con el servidor de la API (.NET). Verifica que esté encendido.');
      err.code = 'NETWORK_ERROR';
      throw err;
    }

    let data = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await response.json();
    }

    if (!response.ok) {
      const err = new Error(
        (data && (data.error || data.title)) || `Error del servidor (${response.status}).`
      );
      err.status = response.status;
      err.code = (data && data.code) || `HTTP_${response.status}`;
      err.data = data;
      throw err;
    }

    return data;
  }

  /* =========================================================================
     UTILIDADES DE FECHAS Y HORARIOS
  ========================================================================= */
  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseIsoDate(iso) {
    const [y, m, d] = String(iso || '').split('-').map(Number);
    return new Date(y || 2026, (m || 1) - 1, d || 1);
  }

  function timeToMinutes(hhmm) {
    const [h, m] = String(hhmm || '09:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function minutesToTime(totalMinutes) {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function formatTime12h(time24) {
    if (!time24) return '—';
    const [hStr, mStr] = String(time24).split(':');
    const hour = parseInt(hStr, 10);
    if (Number.isNaN(hour)) return time24;
    const suffix = hour >= 12 ? 'PM' : 'AM';
    const hour12 = hour % 12 || 12;
    return `${String(hour12).padStart(2, '0')}:${mStr || '00'} ${suffix}`;
  }

  function generateSlots(schedule, intervalMinutes) {
    const start = timeToMinutes(schedule.openTime);
    const end = timeToMinutes(schedule.closeTime);
    const step = Math.max(10, parseInt(intervalMinutes, 10) || 45);
    const breakEnabled = Boolean(schedule.breakEnabled);
    const breakStart = breakEnabled ? timeToMinutes(schedule.breakStart) : -1;
    const breakEnd = breakEnabled ? timeToMinutes(schedule.breakEnd) : -1;

    if (end <= start) return [];
    const slots = [];
    for (let t = start; t < end; t += step) {
      if (breakEnabled && breakEnd > breakStart && t >= breakStart && t < breakEnd) {
        continue;
      }
      slots.push(minutesToTime(t));
    }
    return slots;
  }

  function groupSlotsByPeriod(slots) {
    const morning = slots.filter((t) => timeToMinutes(t) < 12 * 60);
    const afternoon = slots.filter((t) => timeToMinutes(t) >= 12 * 60);
    const groups = [];
    if (morning.length) groups.push({ label: 'Mañana', slots: morning });
    if (afternoon.length) groups.push({ label: 'Tarde', slots: afternoon });
    return groups;
  }

  function isSlotTooSoonToday(isoDate, time24, minNoticeMinutes) {
    const now = new Date();
    if (isoDate !== toIsoDate(now)) return false;
    const nowMinutes = now.getHours() * 60 + now.getMinutes() + (parseInt(minNoticeMinutes, 10) || 0);
    return timeToMinutes(time24) <= nowMinutes;
  }

  function cleanPhoneForWhatsApp(phone) {
    let digits = String(phone || '').replace(/[^\d]/g, '');
    if (digits.length === 8 && digits.startsWith('5')) {
      digits = '53' + digits;
    }
    return digits;
  }

  function formatMoney(amount, currency = 'CUP') {
    const n = Number(amount) || 0;
    const formatted = Number.isInteger(n) ? String(n) : n.toFixed(2);
    return `${formatted} ${currency}`;
  }

  function formatMetricScore(score, metricType, currency = 'CUP') {
    const n = Number(score) || 0;
    if (metricType === 'spend') return formatMoney(n, currency);
    if (metricType === 'referrals') return `${n} ${n === 1 ? 'acompañante' : 'acompañantes'}`;
    return `${n} ${n === 1 ? 'visita' : 'visitas'}`;
  }

  /* =========================================================================
     ENDPOINTS PÚBLICOS Y CUENTAS DE CLIENTES
  ========================================================================= */
  const getPublicBootstrap = (slug, customerToken = null) =>
    request(`/api/public/${encodeURIComponent(slug)}/bootstrap`, { token: customerToken });

  const getPublicCampaigns = (slug, customerToken = null) =>
    request(`/api/public/${encodeURIComponent(slug)}/campaigns`, { token: customerToken });

  const createPublicBooking = (slug, payload, customerToken = null) =>
    request(`/api/public/${encodeURIComponent(slug)}/bookings`, {
      method: 'POST',
      body: payload,
      token: customerToken,
    });

  const getPublicBookingStatus = (slug, code) =>
    request(`/api/public/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(code)}`);

  const cancelPublicBooking = (slug, code, payload = {}, customerToken = null) =>
    request(`/api/public/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(code)}/cancel`, {
      method: 'POST',
      body: payload,
      token: customerToken,
    });

  const getPushVapidKey = (slug) =>
    request(`/api/public/${encodeURIComponent(slug)}/push/vapid-key`);

  const subscribePush = (slug, payload) =>
    request(`/api/public/${encodeURIComponent(slug)}/push/subscribe`, {
      method: 'POST',
      body: payload,
    });

  const unsubscribePush = (slug, payload) =>
    request(`/api/public/${encodeURIComponent(slug)}/push/unsubscribe`, {
      method: 'POST',
      body: payload,
    });

  const sendTestPush = (slug, payload) =>
    request(`/api/public/${encodeURIComponent(slug)}/push/test`, {
      method: 'POST',
      body: payload,
    });

  const customerRegister = (slug, payload) =>
    request(`/api/public/${encodeURIComponent(slug)}/customers/register`, {
      method: 'POST',
      body: payload,
    });

  const customerLogin = (slug, payload) =>
    request(`/api/public/${encodeURIComponent(slug)}/customers/login`, {
      method: 'POST',
      body: payload,
    });

  const customerMe = (customerToken) =>
    request('/api/customer/me', { token: customerToken });

  const enrollCampaign = (customerToken, campaignId) =>
    request(`/api/customer/campaigns/${campaignId}/enroll`, {
      method: 'POST',
      token: customerToken,
    });

  /* =========================================================================
     AUTENTICACIÓN DEL DUEÑO
  ========================================================================= */
  const login = (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });

  const me = (token) => request('/api/auth/me', { token });

  /* =========================================================================
     PANEL DEL NEGOCIO (JWT Owner)
  ========================================================================= */
  const getBusiness = (token) => request('/api/admin/business', { token });
  const updateBusiness = (token, payload) => request('/api/admin/business', { method: 'PUT', body: payload, token });

  const getServices = (token) => request('/api/admin/services', { token });
  const createService = (token, payload) => request('/api/admin/services', { method: 'POST', body: payload, token });
  const updateService = (token, id, payload) => request(`/api/admin/services/${id}`, { method: 'PUT', body: payload, token });
  const deleteService = (token, id) => request(`/api/admin/services/${id}`, { method: 'DELETE', token });

  const getStaff = (token) => request('/api/admin/staff', { token });
  const createStaff = (token, payload) => request('/api/admin/staff', { method: 'POST', body: payload, token });
  const updateStaff = (token, id, payload) => request(`/api/admin/staff/${id}`, { method: 'PUT', body: payload, token });
  const deleteStaff = (token, id) => request(`/api/admin/staff/${id}`, { method: 'DELETE', token });

  const getBookings = (token, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/admin/bookings${suffix}`, { token });
  };
  const createManualBooking = (token, payload) => request('/api/admin/bookings', { method: 'POST', body: payload, token });
  const updateBookingStatus = (token, id, status) => request(`/api/admin/bookings/${id}/status`, { method: 'PATCH', body: { status }, token });
  const deleteBooking = (token, id) => request(`/api/admin/bookings/${id}`, { method: 'DELETE', token });

  const getBlocks = (token) => request('/api/admin/blocks', { token });
  const createBlock = (token, payload) => request('/api/admin/blocks', { method: 'POST', body: payload, token });
  const deleteBlock = (token, id) => request(`/api/admin/blocks/${id}`, { method: 'DELETE', token });

  const getCampaigns = (token) => request('/api/admin/campaigns', { token });
  const createCampaign = (token, payload) => request('/api/admin/campaigns', { method: 'POST', body: payload, token });
  const updateCampaign = (token, id, payload) => request(`/api/admin/campaigns/${id}`, { method: 'PUT', body: payload, token });
  const updateFeaturedLoyalty = (token, payload) => request('/api/admin/campaigns/featured-loyalty', { method: 'PUT', body: payload, token });
  const deleteCampaign = (token, id) => request(`/api/admin/campaigns/${id}`, { method: 'DELETE', token });
  const getCampaignStandings = (token, id) => request(`/api/admin/campaigns/${id}/standings`, { token });
  const addCampaignBonus = (token, id, payload) => request(`/api/admin/campaigns/${id}/bonus`, { method: 'POST', body: payload, token });
  const toggleRewardClaimed = (token, campaignId, customerId, claimed) =>
    request(`/api/admin/campaigns/${campaignId}/participants/${customerId}/claim`, {
      method: 'PATCH',
      body: { claimed },
      token,
    });
  const getAdminCustomers = (token) => request('/api/admin/customers', { token });

  const getCustomerCoupons = (customerToken) => request('/api/customer/coupons', { token: customerToken });
  const getAdminCouponsOverview = (token) => request('/api/admin/coupons/overview', { token });
  const updateCouponSettings = (token, payload) =>
    request('/api/admin/coupons/settings', { method: 'PUT', body: payload, token });
  const issueManualCoupon = (token, payload) =>
    request('/api/admin/coupons/issue', { method: 'POST', body: payload, token });
  const verifyCouponQr = (token, qrOrCode, isCameraScan = true) =>
    request('/api/admin/coupons/verify-qr', { method: 'POST', body: { qrOrCode, isCameraScan }, token });
  const redeemCouponQr = (token, qrOrCode, isCameraScan = true) =>
    request('/api/admin/coupons/redeem-qr', { method: 'POST', body: { qrOrCode, isCameraScan }, token });
  const revokeCoupon = (token, id, reason = '') =>
    request(`/api/admin/coupons/${id}/revoke`, { method: 'POST', body: { reason }, token });
  const ackCouponAlert = (token, movementId) =>
    request(`/api/admin/coupons/alerts/${movementId}/ack`, { method: 'PATCH', token });
  const ackAllCouponAlerts = (token) =>
    request('/api/admin/coupons/alerts/ack-all', { method: 'POST', token });

  return {
    getBaseUrl,
    toIsoDate,
    parseIsoDate,
    timeToMinutes,
    minutesToTime,
    formatTime12h,
    generateSlots,
    groupSlotsByPeriod,
    isSlotTooSoonToday,
    cleanPhoneForWhatsApp,
    formatMoney,
    formatMetricScore,
    getPublicBootstrap,
    getPublicCampaigns,
    createPublicBooking,
    getPublicBookingStatus,
    cancelPublicBooking,
    getPushVapidKey,
    subscribePush,
    unsubscribePush,
    sendTestPush,
    customerRegister,
    customerLogin,
    customerMe,
    enrollCampaign,
    login,
    me,
    getBusiness,
    updateBusiness,
    getServices,
    createService,
    updateService,
    deleteService,
    getStaff,
    createStaff,
    updateStaff,
    deleteStaff,
    getBookings,
    createManualBooking,
    updateBookingStatus,
    deleteBooking,
    getBlocks,
    createBlock,
    deleteBlock,
    getCampaigns,
    createCampaign,
    updateCampaign,
    updateFeaturedLoyalty,
    deleteCampaign,
    getCampaignStandings,
    addCampaignBonus,
    toggleRewardClaimed,
    getAdminCustomers,
    getCustomerCoupons,
    getAdminCouponsOverview,
    updateCouponSettings,
    issueManualCoupon,
    verifyCouponQr,
    redeemCouponQr,
    revokeCoupon,
    ackCouponAlert,
    ackAllCouponAlerts,
  };
})();
