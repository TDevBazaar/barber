/**
 * Configuración del Frontend — Plataforma Multi-Tenant (.NET 10)
 * ---------------------------------------------------------------------------
 * Cuando crees un frontend personalizado para otro cliente, solo debes
 * cambiar TENANT_SLUG al identificador del negocio correspondiente.
 */

window.APP_CONFIG = {
  // URL base de la API .NET 10 en producción (Somee)
  API_BASE_URL: 'https://gestionbiss.somee.com',

  // Identificador único (slug) de este negocio cliente
  TENANT_SLUG: '3n1k-barber',
};
