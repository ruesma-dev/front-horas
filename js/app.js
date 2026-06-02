// js/app.js
//
// Logica del front de Nóminas Extras. Construido con Alpine.js (reactividad
// declarativa en HTML) + JSZip (empaquetado ZIP en cliente).
//
// Convencion: el endpoint del backend se resuelve via window.API_BASE_URL
// (config.js). En produccion con Static Web Apps "linked" a la Function, basta
// con /api/run (la SWA proxiea sin CORS y reenvia el JWT de Azure AD).

function nominasApp() {
  return {
    // ---- Estado de UI ----
    user: null,                         // info del principal Azure AD
    isProdHost: false,                  // true si estamos en *.azurestaticapps.net
    phase: 'form',                      // 'form' | 'running' | 'done'
    error: '',
    dragTarget: null,                   // 'templates' | 'overrides' | null

    // ---- Inputs ----
    year: new Date().getFullYear(),
    month: (new Date().getMonth() + 1),  // 1..12
    templates: [],                      // File[]
    overrides: null,                    // File | null

    months: [
      'Enero','Febrero','Marzo','Abril','Mayo','Junio',
      'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'
    ],

    // ---- Run state ----
    startedAt: null,
    elapsedTxt: '',
    elapsedTimer: null,

    // ---- Resultado ----
    result: null,
    activeTab: 'summary',
    search: '',
    page: 1,
    pageSize: 50,

    tabs: [
      { key: 'summary',            label: 'Resumen' },
      { key: 'detail',             label: 'Detalle' },
      { key: 'matches_dni',        label: 'Match DNI' },
      { key: 'matches_nombre',     label: 'Match Nombre' },
      { key: 'unmatched_sigrid',   label: 'Sin plantilla' },
      { key: 'unmatched_template', label: 'Sin HE' },
      { key: 'ambiguous',          label: 'Ambiguos' },
      { key: 'overrides_resolved', label: 'Overrides OK' },
      { key: 'overrides_anomalies',label: 'Overrides anomalías' },
    ],

    // ============================================================
    init() {
      this.isProdHost = this.isProd();
      this.fetchUser();
      // pedir permiso de notificaciones de forma proactiva pero no agresiva
      if ('Notification' in window && Notification.permission === 'default') {
        // se pedira al lanzar; aqui solo se pre-comprueba.
      }
    },

    async fetchUser() {
      // Static Web Apps expone /.auth/me con la sesion.
      // En dev local (sin SWA) este endpoint no existe; no lo llamamos para no
      // ensuciar la consola del navegador con un 404.
      if (!this.isProd()) {
        this.user = null;
        return;
      }
      try {
        const r = await fetch('/.auth/me', { credentials: 'include' });
        if (r.ok) {
          const j = await r.json();
          this.user = (j.clientPrincipal) || null;
          if (!this.user) {
            window.location.href = '/.auth/login/aad?post_login_redirect_uri=/';
          }
        }
      } catch (e) {
        // silencio
      }
    },

    isProd() {
      // Heuristica simple: si servimos desde *.azurestaticapps.net asumimos prod.
      return /\.azurestaticapps\.net$/.test(window.location.hostname);
    },

    // ============================================================
    // Helpers UI
    // ============================================================
    periodPreview() {
      if (!this.year || !this.month) return '';
      const prevMonth = this.month === 1 ? 12 : this.month - 1;
      const prevYear  = this.month === 1 ? this.year - 1 : this.year;
      return `(${String(16).padStart(2,'0')}/${String(prevMonth).padStart(2,'0')}/${prevYear} → 15/${String(this.month).padStart(2,'0')}/${this.year})`;
    },

    prettySize(n) {
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
      return (n / 1024 / 1024).toFixed(1) + ' MB';
    },

    onDrop(ev, kind) {
      this.dragTarget = null;
      const files = Array.from(ev.dataTransfer.files || []).filter(
        f => f.name.toLowerCase().endsWith('.xlsx')
      );
      this.acceptFiles(files, kind);
    },

    onPick(ev, kind) {
      const files = Array.from(ev.target.files || []);
      this.acceptFiles(files, kind);
      ev.target.value = '';  // reset para permitir volver a subir el mismo
    },

    acceptFiles(files, kind) {
      if (kind === 'templates') {
        // Anadir sin duplicados por nombre
        const existing = new Set(this.templates.map(f => f.name));
        for (const f of files) {
          if (!existing.has(f.name)) this.templates.push(f);
        }
      } else if (kind === 'overrides') {
        this.overrides = files[0] || null;
      }
    },

    canRun() {
      return this.templates.length > 0 && !!this.year && this.month >= 1 && this.month <= 12;
    },

    // ============================================================
    // Limpiar todo (pantalla inicial)
    // ============================================================
    hasAnythingToClear() {
      return this.templates.length > 0 || this.overrides !== null || !!this.error;
    },

    clearAll() {
      // Confirmacion solo si hay 2+ ficheros: para 1 click suelto sin
      // querer (que tiraria solo 1 fichero) no merece la pena interrumpir.
      const total = this.templates.length + (this.overrides ? 1 : 0);
      if (total >= 2) {
        const ok = confirm(
          `¿Limpiar los ${total} ficheros cargados?\n\n` +
          `Se borrarán: ${this.templates.length} plantilla(s)` +
          (this.overrides ? ' y el excel de overrides' : '') + '.\n' +
          `El periodo (año/mes) se conserva.`
        );
        if (!ok) return;
      }
      this.templates = [];
      this.overrides = null;
      this.error = '';
      // El periodo (year, month) NO se toca: es eleccion del usuario.
    },

    // ============================================================
    // Run
    // ============================================================
    async run() {
      if (!this.canRun()) return;
      this.error = '';
      this.phase = 'running';
      this.startedAt = Date.now();
      this._startElapsed();

      // Notificaciones del navegador (opt-in si la pestaña esta sin foco al acabar)
      if ('Notification' in window && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch (e) {}
      }

      const fd = new FormData();
      fd.append('year', String(this.year));
      fd.append('month', String(this.month));
      for (const f of this.templates) fd.append('templates', f, f.name);
      if (this.overrides) fd.append('overrides', this.overrides, this.overrides.name);

      try {
        const apiUrl = (window.API_BASE_URL || '') + '/api/run';
        const res = await fetch(apiUrl, {
          method: 'POST',
          body: fd,
          credentials: 'include',  // envia cookie de SWA -> backend recibe X-MS-CLIENT-PRINCIPAL
        });
        if (!res.ok) {
          let detail = '';
          try { const j = await res.json(); detail = j.error || j.detail || ''; } catch {}
          throw new Error(`HTTP ${res.status}${detail ? ': ' + detail : ''}`);
        }
        this.result = await res.json();
        this.phase = 'done';
        this.activeTab = 'summary';
        this.page = 1;
        this.search = '';
        this._notifyDone();
      } catch (e) {
        this.error = e.message || String(e);
        this.phase = 'form';
      } finally {
        this._stopElapsed();
      }
    },

    _startElapsed() {
      this.elapsedTxt = '0s';
      this.elapsedTimer = setInterval(() => {
        const s = Math.floor((Date.now() - this.startedAt) / 1000);
        this.elapsedTxt = `${s}s`;
      }, 500);
    },

    _stopElapsed() {
      if (this.elapsedTimer) clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    },

    _notifyDone() {
      if (!('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      if (document.hasFocus()) return;
      try {
        const n = new Notification('Nóminas Extras', {
          body: 'El proceso ha terminado. Pulsa para ver los resultados.',
          icon: '/assets/icon.png',
        });
        n.onclick = () => { window.focus(); n.close(); };
      } catch (e) {}
    },

    reset() {
      this.phase = 'form';
      this.result = null;
      this.error = '';
      this.search = '';
      this.page = 1;
    },

    // ============================================================
    // Visor de tablas
    // ============================================================
    rowCount(tabKey) {
      if (!this.result) return 0;
      const arr = this.result.tables[tabKey] || [];
      return arr.length;
    },

    columnsOfActive() {
      if (!this.result) return [];
      const arr = this.result.tables[this.activeTab] || [];
      if (arr.length === 0) return [];
      return Object.keys(arr[0]);
    },

    filteredRows() {
      if (!this.result) return [];
      const arr = this.result.tables[this.activeTab] || [];
      const q = (this.search || '').trim().toLowerCase();
      if (!q) return arr;
      return arr.filter(row =>
        Object.values(row).some(v =>
          String(v ?? '').toLowerCase().includes(q)
        )
      );
    },

    visibleRows() {
      const arr = this.filteredRows();
      const start = (this.page - 1) * this.pageSize;
      return arr.slice(start, start + this.pageSize);
    },

    numPages() {
      return Math.max(1, Math.ceil(this.filteredRows().length / this.pageSize));
    },

    formatCell(v) {
      if (v === null || v === undefined) return '';
      if (typeof v === 'number') {
        if (Number.isInteger(v)) return v.toLocaleString('es-ES');
        return v.toLocaleString('es-ES', { maximumFractionDigits: 4 });
      }
      return String(v);
    },

    statChips() {
      if (!this.result) return [];
      const s = this.result.stats;
      return [
        { label: 'Partes HE',        value: s.partes_he_total },
        { label: 'Trabajadores',     value: s.trabajadores_sigrid },
        { label: 'Match DNI',        value: s.matches_dni,        color: 'text-emerald-600' },
        { label: 'Match Nombre',     value: s.matches_nombre,     color: 'text-emerald-600' },
        // Sin plantilla: trabajadores Sigrid con HE que NO encuentran su fila Cegid.
        // Es riesgo real (esas horas se perderan si no se gestionan). En amber.
        { label: 'Sin plantilla',    value: s.sin_match_sigrid || 0,   color: 'text-amber-600' },
        // Sin HE: filas Cegid sin horas extra este mes. Es informativo, no riesgo.
        // En accent (gris) para no llamar la atencion.
        { label: 'Sin HE',           value: s.sin_match_template || 0, color: 'text-accent-500' },
        { label: 'Plantillas',       value: s.plantillas_generadas,    color: 'text-brand-600' },
      ];
    },

    // ============================================================
    // Descargas
    // ============================================================
    downloadLabelForActive() {
      // Algunos tabs corresponden a un xlsx descargable directo
      const map = {
        summary: 'resumen.xlsx',
        detail:  'detalle.xlsx',
      };
      // Las hojas de reconciliacion conviven en reconciliacion.xlsx
      const reconcTabs = ['matches_dni','matches_nombre','unmatched_sigrid',
                          'unmatched_template','ambiguous',
                          'overrides_resolved','overrides_anomalies'];
      if (reconcTabs.includes(this.activeTab)) return 'reconciliacion.xlsx';
      return map[this.activeTab] || '';
    },

    downloadHrefForActive() {
      if (!this.result) return '#';
      const name = this.downloadLabelForActive();
      if (!name) return '#';
      const b64 = this.result.files_b64[name];
      if (!b64) return '#';
      return `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${b64}`;
    },

    async downloadAll() {
      if (!this.result) return;
      const zip = new JSZip();
      for (const [name, b64] of Object.entries(this.result.files_b64)) {
        zip.file(name, b64, { base64: true });
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const y = this.result.period.year;
      const m = String(this.result.period.month).padStart(2, '0');
      a.download = `nominas_extras_${y}_${m}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },
  };
}
