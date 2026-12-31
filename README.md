# Presupuesto Personal Multi-Año (PWA + Google Sheets)

Aplicación web progresiva (**PWA**, *mobile-first* y *offline-first*) para el control de presupuesto personal quincenal, ingresos y tarjetas de crédito en pesos colombianos (**COP**), conectada a un libro de **Google Sheets** mediante **Google Apps Script**.

## Características principales

- **100% en español (Colombia):** Moneda COP sin decimales (`$1.250.000`) y fechas ISO (`YYYY-MM-DD`).
- **Multi-año y quincenal (`2026`–`2030`):** Control de ingresos detallados (nómina y ventas de plataformas como Netflix, Disney Plus, Spotify, HBO Max), cuentas/cajitas (`Nequi`, `Cuenta Nu`, `Cajita de Ahorro Nu`, `Bancolombia Ahorros`, `Bolsillo Bancolombia`, `Efectivo`), gastos, cuotas diferidas y tarjetas (`PLATINUM BBVA`, `NU CRÉDITO`, `EFECTIVO / DÉBITO`, `OTRO`).
- **Disponible para gastar vs. Cajitas y Bolsillos:** Separa automáticamente el dinero libre para gastar de lo guardado en Cajitas/Bolsillos, con botón rápido para mover ingresos entre cuentas/cajitas en cualquier momento.
- **Respeta fórmulas del Google Sheet:** Nunca sobrescribe `B` (`Año`) ni `C` (`Mes`) en `Registro_Gastos` (`ARRAYFORMULA`), crea automáticamente la pestaña `Registro_Ingresos` (1 fila por ingreso) y sincroniza sus totales hacia `Ingresos` conservando `=SUM(C{fila}:E{fila})` y el cuadro resumen lateral (`H:I`).
- **Offline-first:** Cola persistente en `localStorage`, banner de estado, sincronización automática al recuperar conexión y respaldo local en `.csv`.
- **PWA instalable:** `manifest.json` (`standalone`, `portrait`), íconos `192x192`, `512x512` y `512x512 maskable`, y Service Worker que cachea el *app shell* excluyendo `script.google.com` y `googleusercontent.com`.
- **Seguridad:** Ni el PIN secreto ni la URL del Web App se guardan en el código fuente; viven únicamente en el `localStorage` de tu dispositivo.

---

## Estructura del proyecto

```text
Presupuesto/
├── .github/workflows/deploy.yml   # Despliegue automático a GitHub Pages (rama main)
├── backend/
│   └── apps_script_backend.gs     # Backend JSON para Google Apps Script (fuera del bundle)
├── public/                        # Íconos PNG PWA (192, 512, maskable, apple-touch) y favicon.svg
├── src/
│   ├── components/                # RegisterTab, SummaryTab, SettingsTab, BottomNav, OfflineBanner, etc.
│   ├── constants/                 # Catálogos exactos de categorías, medios, meses y quincenas
│   ├── services/                  # Cliente API (CORS-safe text/plain) y persistencia localStorage
│   ├── types/                     # Tipos TypeScript
│   └── utils/                     # Formateo COP, fechas ISO y exportación CSV
├── index.html
├── vite.config.ts                 # base: './' + vite-plugin-pwa + Tailwind CSS
└── package.json
```

---

## 1. Despliegue del backend en Google Apps Script

1. Abre tu libro de **Google Sheets** (con las pestañas `Registro_Gastos`, `Ingresos` y `Configuración`).
2. Ve al menú **Extensiones → Apps Script**.
3. Reemplaza el contenido del editor con todo el código de [`backend/apps_script_backend.gs`](./backend/apps_script_backend.gs).
4. En la parte superior del archivo, reemplaza el valor de `API_TOKEN`:
   ```javascript
   var API_TOKEN = "TU-PIN-SECRETO-AQUI";
   ```
5. Guarda el proyecto (`Ctrl + S`).
6. Haz clic en **Implementar → Nueva implementación**:
   - Tipo: **Aplicación web**
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
7. Autoriza los permisos cuando Google los solicite y copia la **URL de la aplicación web** (debe terminar en `/exec`).

> **Nota sobre actualizaciones del script:** Si modificas `apps_script_backend.gs` más adelante, recuerda ir a **Implementar → Administrar implementaciones → Editar (lápiz) → Nueva versión** para que la URL `/exec` tome los cambios.

---

## 2. Desarrollo local

```bash
npm install
npm run dev
```

Para validar la compilación de producción (TypeScript + Vite + Service Worker):

```bash
npm run build
npm run preview
```

---

## 3. Despliegue automático en GitHub Pages

1. Sube este repositorio a GitHub con la rama principal llamada `main`.
2. En GitHub, ve a **Settings → Pages**.
3. En **Build and deployment → Source**, selecciona **GitHub Actions**.
4. Cada `git push` a `main` ejecutará `.github/workflows/deploy.yml`, compilará `dist/` con rutas relativas (`base: './'`) y publicará tu PWA en:
   ```text
   https://<tu-usuario>.github.io/<tu-repo>/
   ```

---

## 4. Configuración e instalación en el celular (PWA)

1. Abre la URL de GitHub Pages en **Chrome (Android)** o **Safari (iOS)**.
2. Entra a la pestaña **Ajustes**:
   - Pega la **URL del Web App (`/exec`)**.
   - Ingresa tu **PIN secreto** (`API_TOKEN`).
   - Pulsa **Guardar** y luego **Probar conexión** para verificar el nombre de tu libro y sus pestañas.
3. **Instalar como app nativa:**
   - **Android (Chrome):** Toca el menú `⋮` → **Instalar aplicación** (o el banner automático de instalación).
   - **iPhone (Safari):** Toca el botón **Compartir** → **Agregar a pantalla de inicio**.
