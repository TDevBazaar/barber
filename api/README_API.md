# BookingPlatform API (.NET 10 — Multi-Tenant)

API Headless Multi-Tenant para **cualquier negocio de citas y servicios** (barberías, salones, spas, clínicas, estudios, etc.) con soporte multi-profesional por local y **consola privada SuperAdmin servida directamente por la propia API**.

## 1. Arrancar en local (EF Core + SQLite)

```powershell
cd api\BookingPlatform.Api
dotnet run
```

- **API base:** `http://localhost:5150`
- **Panel privado SuperAdmin (servido por la API):** `http://localhost:5150/superadmin`  
  *(Puedes cambiar esa ruta a una ruta privada personalizada mediante `"SuperAdminUiRoute"` en `appsettings.json`, por ejemplo `"/control-interno"`).*
- **Swagger (solo desarrollo):** `http://localhost:5150/swagger`

Al iniciar por primera vez crea automáticamente `booking-platform.db` con:
- **SuperAdmin (solo entra en `http://localhost:5150/superadmin`):**
  - Correo: `superadmin@plataforma.local`
  - Contraseña: `SuperAdmin123!`
- **Negocio inicial `3n1k-barber` (entra en el `admin.html` de su web):**
  - Correo: `admin@3n1kbarber.local`
  - Contraseña: `3N1K2026!`

*(Cambia estas contraseñas y `Jwt:SecretKey` en `appsettings.json` o variables de entorno antes de pasar a producción).*

## 2. Separación de seguridad entre tus clientes y tú

- **Webs de clientes (`index.html` + `admin.html`):** únicamente conocen `/api/public/{slug}/*`, `/api/auth/login` y `/api/admin/*`. **No exponen ni mencionan ningún endpoint de SuperAdmin**, y además validan que la cuenta iniciada pertenezca al `TENANT_SLUG` de ese sitio.
- **Tu consola SuperAdmin (`http://localhost:5150/superadmin`):** vive exclusivamente dentro de la API .NET, no aparece en Swagger y solo acepta usuarios con rol `SuperAdmin`.

## 3. Crear un nuevo cliente

1. Entra a **`http://localhost:5150/superadmin`** con tu cuenta SuperAdmin.
2. Pulsa **+ Nuevo negocio cliente**, define su `slug` (ej. `studio-nails`) y las credenciales iniciales del dueño.
3. En el frontend personalizado del nuevo cliente, solo configura `js/config.js`:
   ```js
   window.APP_CONFIG = {
     API_BASE_URL: 'https://tu-api-produccion.com',
     TENANT_SLUG: 'studio-nails',
   };
   ```

## 4. Pasar a PostgreSQL en Supabase (Producción)

La API ya incluye `Npgsql.EntityFrameworkCore.PostgreSQL`. Para migrar de SQLite a Supabase:

1. En **Supabase → Project Settings → Database → Connection string (Session pooler)**.
2. En `appsettings.json` (o variables de entorno):
   - Cambia `"DatabaseProvider": "PostgreSQL"`
   - Pega la cadena en `ConnectionStrings:PostgreSQL` con `SSL Mode=Require;Trust Server Certificate=true`.
3. Arranca la API y se crearán las tablas y semilla automáticamente.
