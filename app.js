// app.js (sin romper nada)
// - Home -> Nuevo Cliente (vista)
// - Fecha automática
// - ID cliente "provisional" que solo avanza al guardar (storage)
// - Guardar en Google Sheets (Apps Script Web App)
// - Presupuesto: ID + fecha + cargar clientes + especialidades dinámicas
// - Especialidades: eliminar + contraer/expandir (acordeón) + cálculos + resumen
// - Presupuesto: guardar en Sheets + overlay + historial + ver/editar + limpiar formulario al guardar

document.addEventListener("DOMContentLoaded", () => {
  // URL de tu Web App (Apps Script)
  const GOOGLE_SHEETS_WEBAPP_URL =
    "https://script.google.com/macros/s/AKfycbzkLImo-LoUFLBMOe5ANCrqXkdmNqtw1cJeEZt6sHo6dOOMB7ofQbzqXKSv0XhejVet/exec";

  // ----------------------------
  // Overlay global (reutilizable)
  // ----------------------------
  const loadingOverlay = document.getElementById("loadingOverlay");
  const loadingText = document.getElementById("loadingText");

  function showLoading(message) {
    if (loadingText && typeof message === "string") loadingText.textContent = message;
    if (loadingOverlay) loadingOverlay.classList.remove("hidden");
  }
  function hideLoading() {
    if (loadingOverlay) loadingOverlay.classList.add("hidden");
  }

  // ----------------------------
  // STORAGE seguro (si localStorage falla, usa sessionStorage)
  // ----------------------------
  const storage = (() => {
    try {
      const k = "__storage_test__";
      localStorage.setItem(k, "1");
      localStorage.removeItem(k);
      return localStorage;
    } catch (e) {
      return sessionStorage;
    }
  })();

  // ----------------------------
  // HELPERS: IDs (storage)
  // ----------------------------
  function pad(num, size = 3) {
    return String(num).padStart(size, "0");
  }

  // -------- CLIENTES --------
  function formatClienteId(n) {
    return `CLT-${pad(n, 3)}`;
  }

  function getDraftClienteId() {
    const draft = storage.getItem("cliente_id_draft");
    if (draft) return draft;

    const lastSaved = parseInt(storage.getItem("cliente_id_last_saved") || "0", 10);
    const next = lastSaved + 1;
    const nextId = formatClienteId(next);

    storage.setItem("cliente_id_draft", nextId);
    return nextId;
  }

  function commitDraftClienteId() {
    const draft = storage.getItem("cliente_id_draft");
    if (!draft) return null;

    const parts = draft.split("-");
    const n = parseInt(parts[1], 10);
    if (!Number.isFinite(n)) return draft;

    storage.setItem("cliente_id_last_saved", String(n));
    storage.removeItem("cliente_id_draft");
    return draft;
  }

  // -------- PRESUPUESTOS --------
  function formatPresupuestoId(n) {
    const anio = new Date().getFullYear();
    return `#PRE-${anio}-${pad(n, 3)}`;
  }

  function getDraftPresupuestoId() {
    const draft = storage.getItem("presupuesto_id_draft");
    if (draft) return draft;

    const lastSaved = parseInt(storage.getItem("presupuesto_id_last_saved") || "0", 10);
    const next = lastSaved + 1;
    const nextId = formatPresupuestoId(next);

    storage.setItem("presupuesto_id_draft", nextId);
    return nextId;
  }

  function commitDraftPresupuestoId() {
    const draft = storage.getItem("presupuesto_id_draft");
    if (!draft) return null;

    const parts = draft.split("-");
    const n = parseInt(parts[parts.length - 1], 10);
    if (!Number.isFinite(n)) return draft;

    storage.setItem("presupuesto_id_last_saved", String(n));
    storage.removeItem("presupuesto_id_draft");
    return draft;
  }

  // ----------------------------
  // SISTEMA DE VISTAS (1 HTML)
  // ----------------------------
  const viewHome = document.getElementById("view-home");
  const viewNuevoCliente = document.getElementById("view-nuevo-cliente");
  const viewPresupuesto = document.getElementById("view-presupuesto");

  function showView(view) {
    if (viewHome) viewHome.classList.add("hidden");
    if (viewNuevoCliente) viewNuevoCliente.classList.add("hidden");
    if (viewPresupuesto) viewPresupuesto.classList.add("hidden");

    if (view) view.classList.remove("hidden");
    window.scrollTo(0, 0);
  }

  // ----------------------------
  // FECHA
  // ----------------------------
  function getFechaHoy_ddmmyyyy() {
    const hoy = new Date();
    const dd = String(hoy.getDate()).padStart(2, "0");
    const mm = String(hoy.getMonth() + 1).padStart(2, "0");
    const yyyy = hoy.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function setFechaRegistro() {
    const fechaEl = document.getElementById("fechaRegistro");
    if (!fechaEl) return;
    fechaEl.textContent = getFechaHoy_ddmmyyyy();
  }

  // ----------------------------
  // RENDER METADATA (UI)
  // ----------------------------
  function renderClienteDraftId() {
    const clienteIdEl = document.getElementById("clienteId");
    if (!clienteIdEl) return;
    clienteIdEl.textContent = getDraftClienteId();
  }

  function renderPresupuestoMeta(opts = {}) {
    const presupuestoIdEl = document.getElementById("presupuestoId");
    const presupuestoFechaEl = document.getElementById("presupuestoFecha");

    if (presupuestoIdEl) presupuestoIdEl.textContent = opts.id || getDraftPresupuestoId();
    if (presupuestoFechaEl) presupuestoFechaEl.textContent = opts.fecha || getFechaHoy_ddmmyyyy();
  }

  // ----------------------------
  // Cargar clientes en dropdown (Sheets -> doGet)
  // ----------------------------
  async function cargarClientesEnDropdown() {
    const select = document.getElementById("selectClientePresupuesto");
    if (!select) return;

    select.innerHTML = '<option disabled value="" selected>Seleccione un cliente...</option>';

    try {
      const res = await fetch(`${GOOGLE_SHEETS_WEBAPP_URL}?type=clientes`, {
        method: "GET",
        redirect: "follow",
      });

      const rawText = await res.text();
      let data = null;
      try { data = JSON.parse(rawText); } catch (_) {}

      if (!res.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || `No se pudieron cargar clientes. Respuesta: ${rawText}`);
      }

      const clientes = Array.isArray(data.clientes) ? data.clientes : [];

      clientes.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.cliente_id;
        opt.textContent = `${c.cliente_id} - ${c.nombre}`;
        select.appendChild(opt);
      });
    } catch (err) {
      console.error("Error cargando clientes:", err);
      // mantiene placeholder sin romper UI
    }
  }

  // ----------------------------
  // BOTONES HOME
  // ----------------------------
  const btnNuevoCliente = document.getElementById("btnNuevoCliente");
  const btnCrearPresupuesto = document.getElementById("btnCrearPresupuesto");

  if (btnNuevoCliente) {
    btnNuevoCliente.addEventListener("click", () => {
      console.log("Ir a: Añadir nuevo cliente");

      if (viewNuevoCliente) {
        showView(viewNuevoCliente);
        setFechaRegistro();
        renderClienteDraftId();
      }
    });
  }

  // ----------------------------
  // PRESUPUESTO: estado actual (new/edit/view)
  // ----------------------------
  let presupuestoModo = "new"; // "new" | "edit" | "view"
  let presupuestoEditingId = null;

  function setPresupuestoModo(modo) {
    presupuestoModo = modo;
    const isRO = modo === "view";

    const btnGuardar = document.getElementById("btnGuardarPresupuesto");
    if (btnGuardar) btnGuardar.disabled = isRO;

    // deshabilitar inputs/selects en presupuesto
    const scope = viewPresupuesto || document;
    const inputs = scope.querySelectorAll("#view-presupuesto input, #view-presupuesto select, #view-presupuesto textarea");
    inputs.forEach((el) => {
      if (el.id === "presupuestoId" || el.id === "presupuestoFecha") return;
      if (isRO) el.setAttribute("disabled", "disabled");
      else el.removeAttribute("disabled");
    });

    // ocultar botones de agregar/eliminar/toggle en modo view
    const toggles = scope.querySelectorAll("#view-presupuesto .btnAddOtro, #view-presupuesto .btnRemoveOtro, #view-presupuesto #btnAddEspecialidad, #view-presupuesto .btnEliminarEspecialidad");
    toggles.forEach((b) => {
      if (isRO) b.classList.add("hidden");
      else b.classList.remove("hidden");
    });
  }

  // ----------------------------
  // PRESUPUESTO: Cálculos en tiempo real (subtotales + total + resumen)
  // ----------------------------
  function toNumber(v) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }

  function formatMoney(n) {
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function actualizarTotalesPresupuesto() {
    const container = document.getElementById("especialidadesContainer");
    if (!container) return;

    const bloques = container.querySelectorAll(".especialidad-block");
    const totalEl = document.getElementById("totalPresupuesto");
    const resumenEl = document.getElementById("resumenEspecialidades");

    let totalGeneral = 0;

    if (resumenEl) resumenEl.innerHTML = "";

    bloques.forEach((bloque) => {
      const nombreInput = bloque.querySelector(".input-nombre-especialidad");
      const nombre = (nombreInput?.value || "").trim(); // si está vacío, NO mostrar nada en resumen

      // montos principales (incluye otros)
      const montos = bloque.querySelectorAll(".input-monto");
      let subtotal = 0;
      montos.forEach((inp) => { subtotal += toNumber(inp.value); });

      // subtotal visual del bloque
      const subtotalEl = bloque.querySelector(".subtotal-especialidad-val");
      if (subtotalEl) subtotalEl.textContent = `$${formatMoney(subtotal)}`;

      totalGeneral += subtotal;

      // RESUMEN (panel derecho):
      // - Si el bloque NO tiene nombre, no listamos nada (requisito)
      if (resumenEl && nombre) {
        const item = document.createElement("div");
        item.className = "py-3 border-b border-white/5";

        // Recolectar líneas de montos con labels:
        // Mano de Obra / Materiales / Equipo + otros (nombre (Otros))
        const lineas = [];

        montos.forEach((inp) => {
          const campo = (inp.getAttribute("data-campo") || "").trim();
          const val = toNumber(inp.value);

          if (campo === "Otros") {
            const row = inp.closest(".otroRow");
            const nombreOtro = (row?.querySelector(".input-otro-nombre")?.value || "").trim();
            // "Otros" SIEMPRE entre paréntesis, y el nombre debe mostrarse si existe
            const label = nombreOtro ? `${nombreOtro} (Otros)` : "(Otros)";
            // si ambos vacíos (sin nombre y sin monto), omitimos línea
            if (!nombreOtro && val === 0) return;
            lineas.push({ label, val });
            return;
          }

          // campos principales: si val 0 y no quieres mostrarlos, se pueden ocultar
          if (val === 0) return;
          lineas.push({ label: campo || "Monto", val });
        });

        const lineasHTML = lineas.length
          ? lineas.map(x => `
              <div class="flex items-center justify-between gap-3 text-xs">
                <span class="text-slate-400">${x.label}</span>
                <span class="text-slate-200 font-semibold">$${formatMoney(x.val)}</span>
              </div>
            `).join("")
          : `<div class="text-xs text-slate-500">Sin montos</div>`;

        item.innerHTML = `
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <p class="font-black text-slate-200 truncate mb-2">${nombre}</p>
              <div class="space-y-1">
                ${lineasHTML}
                <div class="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-3 text-xs">
                  <span class="text-slate-400">Subtotal</span>
                  <span class="font-black text-white">$${formatMoney(subtotal)}</span>
                </div>
              </div>
            </div>
          </div>
        `;
        resumenEl.appendChild(item);
      }
    });

    if (totalEl) totalEl.textContent = `$${formatMoney(totalGeneral)}`;
  }

  // ----------------------------
  // PANTALLA PRESUPUESTO: Especialidades dinámicas + acordeón + "Otros" dinámicos
  // ----------------------------
  const btnAddEspecialidad = document.getElementById("btnAddEspecialidad");
  const especialidadesContainer = document.getElementById("especialidadesContainer");
  const tplEspecialidad = document.getElementById("tplEspecialidad");

  function setEspecialidadCollapsed(block, collapsed) {
    if (!block) return;

    const body = block.querySelector(".especialidadBody");
    const inputNombre = block.querySelector(".especialidadNombre");
    const titleCollapsed = block.querySelector(".especialidadTituloCollapsed");
    const icon = block.querySelector(".iconToggle");

    const nombre = (inputNombre?.value || "").trim();

    block.setAttribute("data-collapsed", collapsed ? "true" : "false");

    if (collapsed) {
      if (body) body.classList.add("hidden");

      // si no hay nombre, NO mostrar nada
      if (titleCollapsed) {
        if (nombre) {
          titleCollapsed.textContent = nombre;
          titleCollapsed.classList.remove("hidden");
        } else {
          titleCollapsed.textContent = "";
          titleCollapsed.classList.add("hidden");
        }
      }

      if (inputNombre) inputNombre.classList.add("hidden");
      if (icon) icon.textContent = "expand_more";
    } else {
      if (body) body.classList.remove("hidden");
      if (titleCollapsed) titleCollapsed.classList.add("hidden");
      if (inputNombre) inputNombre.classList.remove("hidden");
      if (icon) icon.textContent = "expand_less";
    }
  }

  function conectarEventosEspecialidad(block) {
    if (!block) return;

    const btnEliminar = block.querySelector(".btnEliminarEspecialidad");
    if (btnEliminar) {
      btnEliminar.addEventListener("click", () => {
        block.remove();
        setTimeout(actualizarTotalesPresupuesto, 0);
      });
    }

    const btnToggle = block.querySelector(".btnToggleEspecialidad");
    if (btnToggle) {
      btnToggle.addEventListener("click", () => {
        const isCollapsed = block.getAttribute("data-collapsed") === "true";
        setEspecialidadCollapsed(block, !isCollapsed);
      });
    }

    // Actualiza título si el usuario escribe nombre mientras está colapsado
    const inputNombre = block.querySelector(".especialidadNombre");
    if (inputNombre) {
      inputNombre.addEventListener("input", () => {
        const isCollapsed = block.getAttribute("data-collapsed") === "true";
        if (!isCollapsed) return;

        const titleCollapsed = block.querySelector(".especialidadTituloCollapsed");
        if (titleCollapsed) {
          const nombre = (inputNombre.value || "").trim();
          if (nombre) {
            titleCollapsed.textContent = nombre;
            titleCollapsed.classList.remove("hidden");
          } else {
            titleCollapsed.textContent = "";
            titleCollapsed.classList.add("hidden");
          }
        }
      });
    }

    // Estado inicial: expandido
    setEspecialidadCollapsed(block, false);
  }

  function crearBloqueEspecialidad(desdeDatos = null) {
    if (!tplEspecialidad) return null;

    const frag = tplEspecialidad.content.cloneNode(true);
    const block =
      frag.querySelector("[data-especialidad]") ||
      frag.querySelector(".especialidad-block") ||
      frag.firstElementChild;

    if (block) {
      conectarEventosEspecialidad(block);

      // si viene data (para Editar/Ver), poblar valores
      if (desdeDatos) {
        const nombreInp = block.querySelector(".especialidadNombre");
        if (nombreInp) nombreInp.value = desdeDatos.nombre || "";

        const setMonto = (campo, val) => {
          const inp = block.querySelector(`.input-monto[data-campo="${campo}"]`);
          if (inp) inp.value = String(val ?? "");
        };
        setMonto("Mano de Obra", desdeDatos.mano_obra || 0);
        setMonto("Materiales", desdeDatos.materiales || 0);
        setMonto("Equipo", desdeDatos.equipo || 0);

        // Otros
        const otrosContainer = block.querySelector(".otrosContainer");
        const row0 = otrosContainer?.querySelector(".otroRow");
        const otros = Array.isArray(desdeDatos.otros) ? desdeDatos.otros : [];

        if (otrosContainer && row0) {
          // limpiar y reconstruir
          otrosContainer.innerHTML = "";
          const toRow = (o) => {
            const r = row0.cloneNode(true);
            const n = r.querySelector(".input-otro-nombre");
            const m = r.querySelector('.input-monto[data-campo="Otros"]');
            if (n) n.value = o.nombre || "";
            if (m) m.value = String(o.monto ?? "");
            return r;
          };
          if (otros.length) {
            otros.forEach(o => otrosContainer.appendChild(toRow(o)));
          } else {
            // dejar 1 fila vacía
            otrosContainer.appendChild(toRow({ nombre: "", monto: "" }));
          }
        }
      }
    }

    return frag;
  }

  if (btnAddEspecialidad && especialidadesContainer) {
    btnAddEspecialidad.addEventListener("click", () => {
      const bloque = crearBloqueEspecialidad();
      if (bloque) especialidadesContainer.appendChild(bloque);
      actualizarTotalesPresupuesto();
    });
  }

  // Delegación: Otros (add/remove) + recalcular
  if (especialidadesContainer) {
    especialidadesContainer.addEventListener("click", (e) => {
      const btnAdd = e.target.closest(".btnAddOtro");
      if (btnAdd) {
        const bloque = btnAdd.closest(".especialidad-block");
        const otrosContainer = bloque?.querySelector(".otrosContainer");
        const primeraFila = otrosContainer?.querySelector(".otroRow");
        if (!otrosContainer || !primeraFila) return;

        const nueva = primeraFila.cloneNode(true);
        const inpNombre = nueva.querySelector(".input-otro-nombre");
        const inpMonto = nueva.querySelector('.input-monto[data-campo="Otros"]');
        if (inpNombre) inpNombre.value = "";
        if (inpMonto) inpMonto.value = "";

        otrosContainer.appendChild(nueva);
        actualizarTotalesPresupuesto();
        return;
      }

      const btnRemove = e.target.closest(".btnRemoveOtro");
      if (btnRemove) {
        const row = btnRemove.closest(".otroRow");
        const otrosContainer = btnRemove.closest(".otrosContainer");
        if (!row || !otrosContainer) return;

        const filas = otrosContainer.querySelectorAll(".otroRow");
        if (filas.length <= 1) {
          // solo limpia
          const inpNombre = row.querySelector(".input-otro-nombre");
          const inpMonto = row.querySelector('.input-monto[data-campo="Otros"]');
          if (inpNombre) inpNombre.value = "";
          if (inpMonto) inpMonto.value = "";
        } else {
          row.remove();
        }
        actualizarTotalesPresupuesto();
      }
    });

    // Recalcula cuando se escribe en montos o nombre
    especialidadesContainer.addEventListener("input", (e) => {
      const t = e.target;
      if (!t) return;
      if (t.classList.contains("input-monto") || t.classList.contains("input-nombre-especialidad") || t.classList.contains("input-otro-nombre")) {
        actualizarTotalesPresupuesto();
      }
    });
  }

  // ----------------------------
  // PRESUPUESTO: recopilar data desde UI
  // ----------------------------
  function getClienteSeleccionado() {
    const sel = document.getElementById("selectClientePresupuesto");
    if (!sel) return { cliente_id: "", cliente_nombre: "" };

    const cliente_id = sel.value || "";
    let cliente_nombre = "";

    const opt = sel.selectedOptions && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : "";
    if (opt) {
      // formato "CLT-001 - Nombre"
      const parts = opt.split(" - ");
      if (parts.length >= 2) cliente_nombre = parts.slice(1).join(" - ").trim();
    }

    return { cliente_id, cliente_nombre };
  }

  function leerEspecialidadesDesdeUI() {
    const container = document.getElementById("especialidadesContainer");
    if (!container) return [];

    const bloques = container.querySelectorAll(".especialidad-block");
    const out = [];

    bloques.forEach((b) => {
      const nombre = (b.querySelector(".especialidadNombre")?.value || "").trim();

      const mano = toNumber(b.querySelector('.input-monto[data-campo="Mano de Obra"]')?.value);
      const mat = toNumber(b.querySelector('.input-monto[data-campo="Materiales"]')?.value);
      const eq = toNumber(b.querySelector('.input-monto[data-campo="Equipo"]')?.value);

      const otros = [];
      b.querySelectorAll(".otrosContainer .otroRow").forEach((r) => {
        const n = (r.querySelector(".input-otro-nombre")?.value || "").trim();
        const m = toNumber(r.querySelector('.input-monto[data-campo="Otros"]')?.value);
        if (n || m) otros.push({ nombre: n, monto: m });
      });

      const subtotal = mano + mat + eq + otros.reduce((acc, x) => acc + toNumber(x.monto), 0);

      out.push({
        nombre,
        mano_obra: mano,
        materiales: mat,
        equipo: eq,
        otros,
        subtotal
      });
    });

    return out;
  }

  function limpiarFormularioPresupuesto() {
    // vuelve a modo NEW
    presupuestoEditingId = null;
    setPresupuestoModo("new");

    // meta nueva
    renderPresupuestoMeta({ id: getDraftPresupuestoId(), fecha: getFechaHoy_ddmmyyyy() });

    // inputs bloque 2
    const sel = document.getElementById("selectClientePresupuesto");
    if (sel) sel.value = "";

    const tipo = document.getElementById("tipoObraPresupuesto");
    if (tipo) tipo.value = "";

    const ubi = document.getElementById("ubicacionPresupuesto");
    if (ubi) ubi.value = "";

    // especialidades
    const container = document.getElementById("especialidadesContainer");
    if (container) container.innerHTML = "";

    // totales/resumen
    const totalEl = document.getElementById("totalPresupuesto");
    if (totalEl) totalEl.textContent = "$0.00";

    const resumenEl = document.getElementById("resumenEspecialidades");
    if (resumenEl) resumenEl.innerHTML = "";
  }

  // ----------------------------
  // PRESUPUESTO: Guardar (create/update)
  // ----------------------------
  const btnGuardarPresupuesto = document.getElementById("btnGuardarPresupuesto");

  async function guardarPresupuesto() {
    if (presupuestoModo === "view") return;

    // Asegura totales al día
    actualizarTotalesPresupuesto();

    const presupuesto_id =
      presupuestoModo === "edit" && presupuestoEditingId ? presupuestoEditingId : getDraftPresupuestoId();

    const fecha = document.getElementById("presupuestoFecha")?.textContent?.trim() || getFechaHoy_ddmmyyyy();
    const { cliente_id, cliente_nombre } = getClienteSeleccionado();
    const tipo_obra = document.getElementById("tipoObraPresupuesto")?.value?.trim() || "";
    const ubicacion = document.getElementById("ubicacionPresupuesto")?.value?.trim() || "";

    const especialidades = leerEspecialidadesDesdeUI();
    const total = especialidades.reduce((acc, x) => acc + toNumber(x.subtotal), 0);

    const payload = {
      type: "presupuesto",
      mode: presupuestoModo === "edit" ? "update" : "create",
      presupuesto_id,
      fecha,
      cliente_id,
      cliente_nombre,
      tipo_obra,
      ubicacion,
      total,
      especialidades_json: JSON.stringify(especialidades),
      estado: "Guardado",
    };

    try {
      showLoading("Guardando presupuesto…");

      const res = await fetch(GOOGLE_SHEETS_WEBAPP_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        redirect: "follow",
      });

      const rawText = await res.text();
      let data = null;
      try { data = JSON.parse(rawText); } catch (_) {}

      if (!res.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || `HTTP ${res.status}. Respuesta: ${rawText}`);
      }

      // Si fue creación, consumimos draft
      if (payload.mode === "create") {
        commitDraftPresupuestoId();
        getDraftPresupuestoId(); // crea siguiente draft
      }

      // Recargar historial y limpiar formulario
      await cargarHistorialPresupuestos();
      limpiarFormularioPresupuesto();
      alert("Presupuesto guardado correctamente.");
    } catch (err) {
      console.error(err);
      alert("Error guardando presupuesto: " + (err.message || err));
    } finally {
      hideLoading();
    }
  }

  if (btnGuardarPresupuesto) {
    btnGuardarPresupuesto.addEventListener("click", guardarPresupuesto);
  }

  // ----------------------------
  // HISTORIAL: cargar y renderizar
  // ----------------------------
  async function cargarHistorialPresupuestos() {
    const tbody = document.getElementById("historialPresupuestosBody");
    if (!tbody) return;

    try {
      const res = await fetch(`${GOOGLE_SHEETS_WEBAPP_URL}?type=presupuestos`, { method: "GET", redirect: "follow" });
      const raw = await res.text();
      let data = null;
      try { data = JSON.parse(raw); } catch (_) {}

      if (!res.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || `No se pudo cargar historial. Respuesta: ${raw}`);
      }

      const rows = Array.isArray(data.presupuestos) ? data.presupuestos : [];
      tbody.innerHTML = "";

      rows
        .slice()
        .reverse() // más recientes primero
        .forEach((p) => {
          const id = String(p.presupuesto_id || "").trim();
          const fecha = String(p.fecha || "").trim();
          const cliente = String(p.cliente_nombre || "").trim() || String(p.cliente_id || "").trim();
          const tipo = String(p.tipo_obra || "").trim();
          const total = Number(p.total || 0);
          const estado = String(p.estado || "Guardado").trim();

          let especialidades = [];
          try { especialidades = JSON.parse(p.especialidades_json || "[]"); } catch (_) { especialidades = []; }

          // Render especialidades + data (líneas) + subtotal por especialidad
          const espHTML = (especialidades || []).map((e) => {
            const nom = (e.nombre || "").trim();
            if (!nom) return ""; // si no tiene nombre, no mostrar
            const lineas = [];

            if (Number(e.mano_obra || 0)) lineas.push(`Mano de Obra: $${formatMoney(Number(e.mano_obra || 0))}`);
            if (Number(e.materiales || 0)) lineas.push(`Materiales: $${formatMoney(Number(e.materiales || 0))}`);
            if (Number(e.equipo || 0)) lineas.push(`Equipo: $${formatMoney(Number(e.equipo || 0))}`);

            const otros = Array.isArray(e.otros) ? e.otros : [];
            otros.forEach((o) => {
              const on = (o.nombre || "").trim();
              const om = Number(o.monto || 0);
              if (!on && !om) return;
              lineas.push(`${on ? on + " " : ""}(Otros): $${formatMoney(om)}`);
            });

            const sub = Number(e.subtotal || 0);

            return `
              <div class="mb-2">
                <div class="font-bold text-slate-200 text-xs">${nom}</div>
                ${lineas.length ? `<div class="text-[11px] text-slate-400 leading-relaxed">${lineas.join(" · ")}</div>` : ""}
                <div class="text-[11px] text-slate-300 mt-1"><span class="text-slate-500">Subtotal:</span> $${formatMoney(sub)}</div>
              </div>
            `;
          }).join("");

          const tr = document.createElement("tr");
          tr.className = "hover:bg-white/5";

          tr.innerHTML = `
            <td class="px-6 py-4 align-top">
              <div class="font-bold text-slate-200">${id}</div>
              <div class="text-[11px] text-slate-500">${fecha}</div>
            </td>
            <td class="px-6 py-4 align-top text-slate-300">${cliente}</td>
            <td class="px-6 py-4 align-top text-slate-300">${tipo}</td>
            <td class="px-6 py-4 align-top text-right font-bold text-slate-200">$${formatMoney(total)}</td>
            <td class="px-6 py-4 align-top">
              <div class="max-w-[520px]">
                ${espHTML || `<span class="text-[11px] text-slate-600">—</span>`}
              </div>
            </td>
            <td class="px-6 py-4 align-top text-center">
              <span class="inline-flex items-center px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-white/5 border border-border-dark text-slate-300">${estado}</span>
            </td>
            <td class="px-6 py-4 align-top text-right">
              <div class="inline-flex items-center gap-2">
                <button type="button" class="btnVerPresupuesto px-3 py-1 rounded border border-border-dark text-xs hover:bg-border-dark" data-id="${id}">Ver</button>
                <button type="button" class="btnEditarPresupuesto px-3 py-1 rounded bg-primary/20 text-primary border border-primary/30 text-xs hover:bg-primary/30" data-id="${id}">Editar</button>
              </div>
            </td>
          `;

          tbody.appendChild(tr);
        });
    } catch (err) {
      console.error(err);
      // si falla, no rompemos UI
    }
  }

  async function cargarPresupuestoPorId(presupuesto_id) {
    const res = await fetch(`${GOOGLE_SHEETS_WEBAPP_URL}?type=presupuesto&id=${encodeURIComponent(presupuesto_id)}`, {
      method: "GET",
      redirect: "follow",
    });
    const raw = await res.text();
    let data = null;
    try { data = JSON.parse(raw); } catch (_) {}
    if (!res.ok || !data || data.ok === false) throw new Error((data && data.error) || raw);
    return data.presupuesto;
  }

  async function abrirPresupuestoEnFormulario(presupuesto_id, modo) {
    showLoading("Cargando presupuesto…");
    try {
      // entrar a vista
      if (viewPresupuesto) showView(viewPresupuesto);

      // cargar dropdown clientes primero para poder setear el value
      await cargarClientesEnDropdown();

      const p = await cargarPresupuestoPorId(presupuesto_id);

      presupuestoEditingId = String(p.presupuesto_id || "").trim() || presupuesto_id;
      renderPresupuestoMeta({ id: presupuestoEditingId, fecha: String(p.fecha || "").trim() });

      // set fields
      const sel = document.getElementById("selectClientePresupuesto");
      if (sel) sel.value = String(p.cliente_id || "").trim();

      const tipo = document.getElementById("tipoObraPresupuesto");
      if (tipo) tipo.value = String(p.tipo_obra || "").trim();

      const ubi = document.getElementById("ubicacionPresupuesto");
      if (ubi) ubi.value = String(p.ubicacion || "").trim();

      // especialidades
      if (especialidadesContainer) especialidadesContainer.innerHTML = "";
      let especialidades = [];
      try { especialidades = JSON.parse(p.especialidades_json || "[]"); } catch (_) {}

      (especialidades || []).forEach((e) => {
        const frag = crearBloqueEspecialidad(e);
        if (frag && especialidadesContainer) especialidadesContainer.appendChild(frag);
      });

      actualizarTotalesPresupuesto();
      setPresupuestoModo(modo);
    } finally {
      hideLoading();
    }
  }

  // Delegación acciones historial
  const historialBody = document.getElementById("historialPresupuestosBody");
  if (historialBody) {
    historialBody.addEventListener("click", async (e) => {
      const btnVer = e.target.closest(".btnVerPresupuesto");
      if (btnVer) {
        const id = btnVer.getAttribute("data-id");
        if (id) {
          try {
            await abrirPresupuestoEnFormulario(id, "view");
          } catch (err) {
            console.error(err);
            alert("No se pudo abrir el presupuesto.");
          }
        }
        return;
      }

      const btnEdit = e.target.closest(".btnEditarPresupuesto");
      if (btnEdit) {
        const id = btnEdit.getAttribute("data-id");
        if (id) {
          try {
            await abrirPresupuestoEnFormulario(id, "edit");
          } catch (err) {
            console.error(err);
            alert("No se pudo cargar para editar.");
          }
        }
      }
    });
  }

  // ----------------------------
  // BOTONES "VOLVER" / CANCELAR
  // ----------------------------
  const btnCancelar = document.getElementById("btnCancelar");
  const btnVolverPresupuesto = document.getElementById("btnVolverPresupuesto");

  if (btnCancelar) {
    btnCancelar.addEventListener("click", () => {
      console.log("Cancelar nuevo cliente");
      if (viewHome) showView(viewHome);
    });
  }

  if (btnVolverPresupuesto) {
    btnVolverPresupuesto.addEventListener("click", () => {
      console.log("Volver desde presupuesto");
      if (viewHome) showView(viewHome);
      // no consumimos draft presupuesto
    });
  }

  // ----------------------------
  // GUARDAR CLIENTE (Sheets)
  // ----------------------------
  const formNuevoCliente = document.getElementById("formNuevoCliente");

  if (formNuevoCliente) {
    formNuevoCliente.addEventListener("submit", async (e) => {
      e.preventDefault();

      const cliente_id = getDraftClienteId();
      const nombre = document.getElementById("nombre")?.value?.trim() || "";
      const direccion = document.getElementById("direccion")?.value?.trim() || "";
      const telefono = document.getElementById("telefono")?.value?.trim() || "";
      const correo = document.getElementById("correo")?.value?.trim() || "";
      const fecha = getFechaHoy_ddmmyyyy();

      if (!nombre) {
        alert("Falta el nombre del cliente.");
        return;
      }

      const payload = { cliente_id, nombre, direccion, telefono, correo, fecha };

      try {
        showLoading("Guardando cliente…");

        const res = await fetch(GOOGLE_SHEETS_WEBAPP_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(payload),
          redirect: "follow",
        });

        const rawText = await res.text();
        let data = null;
        try { data = JSON.parse(rawText); } catch (_) {}

        if (!res.ok) {
          throw new Error((data && data.error) || `HTTP ${res.status}. Respuesta: ${rawText}`);
        }
        if (data && data.ok === false) {
          throw new Error(data.error || "No se pudo guardar en Sheets.");
        }

        const finalId = commitDraftClienteId();
        getDraftClienteId();

        alert(`Cliente guardado. ID: ${finalId}`);
        formNuevoCliente.reset();
        if (viewHome) showView(viewHome);
      } catch (err) {
        console.error(err);
        alert("Error guardando en Google Sheets: " + (err.message || err));
      } finally {
        hideLoading();
      }
    });
  }

  // ----------------------------
  // Entrar a vista Presupuesto desde Home
  // ----------------------------
  if (btnCrearPresupuesto) {
    btnCrearPresupuesto.addEventListener("click", async () => {
      console.log("Ir a: Crear presupuesto");

      if (viewPresupuesto) {
        showView(viewPresupuesto);

        // NEW
        presupuestoEditingId = null;
        setPresupuestoModo("new");
        renderPresupuestoMeta();
        await cargarClientesEnDropdown();

        // cargar historial y limpiar (por si vienes de editar)
        await cargarHistorialPresupuestos();
        limpiarFormularioPresupuesto();
      }
    });
  }

  // ----------------------------
  // Estado inicial: mostrar Home
  // ----------------------------
  if (viewHome) showView(viewHome);
});