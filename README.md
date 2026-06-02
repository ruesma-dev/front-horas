# nominas-extras-front

Front web para el microservicio `nominas-extras`. UI donde el usuario elige
periodo, sube las plantillas Cegid y opcionalmente el Excel de overrides,
lanza el proceso, y consulta el resultado en un visor con pestañas.

## Stack

- HTML estático + Tailwind CSS (via CDN, sin build step).
- Alpine.js para reactividad ligera.
- JSZip para empaquetar todos los xlsx en un ZIP descargable.
- `dev_server.py` (stdlib) para desarrollo local con proxy a la Function.
- En prod: Azure Static Web Apps (Free) + Function App linked + Azure AD.

## Estructura

```
nominas-extras-front/
├── index.html                  # UI completa
├── staticwebapp.config.json    # auth + routing + reglas SWA (solo prod)
├── dev_server.py               # servidor de desarrollo local
├── js/
│   ├── config.js               # URL del backend
│   └── app.js                  # logica Alpine + fetch + visor
├── css/
│   └── styles.css              # tweaks ligeros sobre Tailwind
├── assets/
│   └── ruesma-logo.svg         # logo corporativo
└── README.md
```

## Correr en local (Windows / PyCharm)

Necesitas DOS terminales abiertas en paralelo.

### Terminal 1 — Backend (la Function)

Requisito previo una sola vez:
1. Instalar **Azure Functions Core Tools v4** (`npm i -g azure-functions-core-tools@4`).
2. Sobre el proyecto `nominas-extras`, descomprimir el patch ZIP correspondiente
   (`nominas_extras_http_trigger.zip`). Quedan añadidos:
   `function_app.py`, `host.json`, `local.settings.json.example`,
   `application/pipeline_runner.py`, `.funcignore`, y `requirements.txt` actualizado.
3. Crear/refrescar el venv:
   ```powershell
   cd C:\Users\pgris\PycharmProjects\nominas-extras
   .venv\Scripts\activate
   pip install -r requirements.txt
   ```
4. Copiar `local.settings.json.example` -> `local.settings.json` y poner en
   `SIGRID_API_FUNCTION_KEY` el valor real.

Para arrancar el backend cada día:
```powershell
cd C:\Users\pgris\PycharmProjects\nominas-extras
.venv\Scripts\activate
func start --port 7072
```

Si todo va bien verás:
```
Functions:
        health: [GET] http://localhost:7072/api/health
        run:    [POST] http://localhost:7072/api/run
```

### Terminal 2 — Front (este proyecto)

```powershell
cd C:\Users\pgris\PycharmProjects\nominas-extras-front
python dev_server.py
```

Verás:
```
 Front:    http://localhost:5173/
 API proxy: /api/* -> http://localhost:7072/api/*
```

Abre **http://localhost:5173** en el navegador. El proxy ya se encarga de
reenviar las llamadas `/api/*` al backend → no hay CORS, no hace falta tocar
`config.js`.

### Probar que todo funciona

1. Selecciona año/mes.
2. Arrastra una plantilla Cegid (.xlsx) a la zona de plantillas.
3. (Opcional) Arrastra el excel de overrides.
4. Pulsa "Lanzar proceso". El spinner gira mientras la Function corre el
   pipeline; al acabar verás el visor con las 9 pestañas y el botón
   "Descargar todo (ZIP)".

## Configuración alternativa (sin dev_server)

Si prefieres usar el `http.server` de Python para el front sin proxy:

```powershell
cd nominas-extras-front
python -m http.server 5173
```

Entonces edita `js/config.js`:
```js
window.API_BASE_URL = 'http://localhost:7072';
```

Y asegúrate de que `local.settings.json` del backend tiene `"CORS": "*"`
en la sección `Host`. Es ligeramente más latoso porque el navegador hace
preflight CORS; por eso recomiendo `dev_server.py`.

## Despliegue a Azure (más adelante)

Cuando estés listo para subirlo:

1. **Backend (Function App)** ya está como Azure Function. Publicar:
   ```powershell
   az login
   func azure functionapp publish nominas-extras --python
   ```
2. **Front (Static Web App)** - Crear recurso en plan **Free**:
   - Build presets: Custom (App location `/`, Api location vacío,
     Output location vacío).
3. **Azure AD**:
   - App registration nueva, Single tenant.
   - Redirect URI: `https://<TU_SWA>.azurestaticapps.net/.auth/login/aad/callback`
   - Anotar Application (client) ID, Directory (tenant) ID, y un client secret.
   - En la SWA → Configuration → añadir:
     - `AZURE_CLIENT_ID` = Application (client) ID
     - `AZURE_CLIENT_SECRET` = el secret
   - En `staticwebapp.config.json` sustituir `<TENANT_ID>` por el Directory ID.
4. **Link de la Function**: en la SWA → APIs → Link → seleccionar `nominas-extras`.
5. En la Function App → Configuration → cambiar `AUTH_DISABLED=false`.

A partir de ese momento:
- El acceso al front exige login Azure AD.
- La Function deja de ser accesible directamente desde Internet.
- Las llamadas /api/* del front se proxian (igual que en local con dev_server).

## Personalización visual

Paleta corporativa Ruesma (extraída del logo SVG oficial):
- **brand** = granate `#9F2842` (color principal)
- **accent** = gris `#7B868C` (acento secundario)

La escala completa 50..900 está en `index.html` dentro de `tailwind.config`.
Para cambiar la paleta basta con editar ese bloque.
