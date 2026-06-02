// js/config.js
//
// URL base del backend (Azure Function App "nominas-extras").
//
// EN PROD con Static Web App "linked" a la Function (recomendado):
//   - Dejar API_BASE_URL vacio. El path /api/run lo proxiea la SWA y reenvia
//     el X-MS-CLIENT-PRINCIPAL del usuario autenticado al backend.
//   - NO hace falta key de Function ni CORS.
//
// EN PROD con Function expuesta directa (no recomendado, requiere CORS y key):
//   window.API_BASE_URL = 'https://nominas-extras.azurewebsites.net';
//
// EN DEV LOCAL:
//   - func start corre la Function en http://localhost:7072 (host.json).
//   - El front se sirve con `python -m http.server 5173` desde esta carpeta.
//   - En este caso descomenta la linea de abajo para apuntar al backend local.
//
//   window.API_BASE_URL = 'http://localhost:7072';
//

window.API_BASE_URL = '';
