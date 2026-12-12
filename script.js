// =====================================================
// UTILIDADES
// =====================================================
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
function poner(el, texto, error = false) {
  el.className = "estado" + (error ? " error" : "");
  el.textContent = texto;
}

// =====================================================
// NAVEGACIÓN
// =====================================================
const botones = document.querySelectorAll(".menu-btn");
const secciones = document.querySelectorAll(".seccion");

function irA(nombre) {
  botones.forEach((b) => b.classList.toggle("activo", b.dataset.seccion === nombre));
  secciones.forEach((s) => s.classList.toggle("visible", s.id === nombre));
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (cargadores[nombre]) cargadores[nombre]();
}

botones.forEach((b) => b.addEventListener("click", () => irA(b.dataset.seccion)));
document.querySelectorAll("[data-ir]").forEach((b) =>
  b.addEventListener("click", () => irA(b.dataset.ir))
);

// =====================================================
// API-FOOTBALL
// =====================================================
const API_URL = "https://v3.football.api-sports.io";

async function pedirApi(ruta, ttl = 0) {
  if (typeof API_KEY === "undefined" || !API_KEY || API_KEY.includes("PEGA")) {
    throw new Error("Falta tu clave en config.js");
  }
  const clave = "api:" + ruta;
  if (ttl) {
    try {
      const guardado = JSON.parse(sessionStorage.getItem(clave));
      if (guardado && Date.now() - guardado.t < ttl) return guardado.d;
    } catch (e) {}
  }
  const respuesta = await fetch(API_URL + ruta, { headers: { "x-apisports-key": API_KEY } });
  if (!respuesta.ok) throw new Error("Error de conexión: " + respuesta.status);
  const datos = await respuesta.json();
  if (datos.errors && Object.keys(datos.errors).length > 0) {
    throw new Error(Object.values(datos.errors).join(" | "));
  }
  if (ttl) {
    try { sessionStorage.setItem(clave, JSON.stringify({ t: Date.now(), d: datos.response })); } catch (e) {}
  }
  return datos.response;
}

// ----- Tarjeta de partido (se usa en En vivo y Calendario) -----
const ESTADOS_VIVO = ["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT"];

function estadoPartido(p) {
  const s = p.fixture.status;
  if (ESTADOS_VIVO.includes(s.short)) {
    return { vivo: true, texto: (s.elapsed ? s.elapsed + "' · " : "") + s.long };
  }
  if (["FT", "AET", "PEN"].includes(s.short)) return { vivo: false, texto: "Finalizado" };
  if (s.short === "NS" || s.short === "TBD") {
    const hora = new Date(p.fixture.date).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
    return { vivo: false, texto: "Empieza a las " + hora };
  }
  return { vivo: false, texto: s.long };
}

function tarjetaPartido(p) {
  const est = estadoPartido(p);
  const sinGoles = p.goals.home === null || p.goals.away === null;
  const marcador = sinGoles
    ? `<div class="marcador vs">VS</div>`
    : `<div class="marcador">${p.goals.home} - ${p.goals.away}</div>`;
  return `
    <article class="partido ${est.vivo ? "en-vivo" : ""}">
      <div class="partido-liga">
        <img src="${esc(p.league.logo)}" alt="">
        <span>${esc(p.league.country)} · ${esc(p.league.name)}</span>
      </div>
      <div class="partido-fila">
        <div class="equipo"><img src="${esc(p.teams.home.logo)}" alt=""><p>${esc(p.teams.home.name)}</p></div>
        ${marcador}
        <div class="equipo"><img src="${esc(p.teams.away.logo)}" alt=""><p>${esc(p.teams.away.name)}</p></div>
      </div>
      <div class="minuto">${est.vivo ? '<span class="punto-vivo"></span>' : ""}${esc(est.texto)}</div>
    </article>`;
}

// =====================================================
// EN VIVO
// =====================================================
const estadoEnVivo = $("estado-envivo");
const listaEnVivo = $("lista-envivo");
let partidosLive = [];

async function cargarEnVivo(forzar = false) {
  poner(estadoEnVivo, "Cargando partidos en vivo...");
  listaEnVivo.innerHTML = "";
  try {
    partidosLive = await pedirApi("/fixtures?live=all&timezone=America/Lima", forzar ? 0 : 60000);
    renderEnVivo();
  } catch (e) {
    poner(estadoEnVivo, "No se pudieron cargar los datos: " + e.message, true);
  }
}

function renderEnVivo() {
  const q = $("buscar-live").value.toLowerCase().trim();
  const lista = partidosLive.filter((p) =>
    !q || [p.teams.home.name, p.teams.away.name, p.league.name, p.league.country].join(" ").toLowerCase().includes(q)
  );
  if (partidosLive.length === 0) {
    poner(estadoEnVivo, "No hay partidos en vivo en este momento. Mira el Calendario para los próximos.");
  } else if (lista.length === 0) {
    poner(estadoEnVivo, "Ningún partido coincide con tu búsqueda.");
  } else {
    poner(estadoEnVivo, lista.length + " partidos en vivo");
  }
  listaEnVivo.innerHTML = lista.map(tarjetaPartido).join("");
}

$("btn-actualizar").addEventListener("click", () => cargarEnVivo(true));
$("buscar-live").addEventListener("input", renderEnVivo);

// =====================================================
// CALENDARIO
// =====================================================
const calFecha = $("cal-fecha");
const calLiga = $("cal-liga");
const calEquipo = $("cal-equipo");
const estadoCal = $("estado-cal");
const listaCal = $("lista-cal");
const DESTACADAS = [281, 39, 140, 135, 78, 61, 13, 11, 2, 3, 1, 9, 10];
let partidosCal = [];

function fechaLocal(desplazar = 0) {
  const d = new Date();
  d.setDate(d.getDate() + desplazar);
  return d.toLocaleDateString("en-CA"); // formato AAAA-MM-DD
}
calFecha.value = fechaLocal(0);

async function cargarCalendario() {
  const fecha = calFecha.value || fechaLocal(0);
  poner(estadoCal, "Cargando partidos del " + fecha + "...");
  listaCal.innerHTML = "";
  try {
    partidosCal = await pedirApi(`/fixtures?date=${fecha}&timezone=America/Lima`, 120000);
    llenarLigasCal();
    renderCalendario();
  } catch (e) {
    poner(estadoCal, "No se pudieron cargar los datos: " + e.message, true);
  }
}

function llenarLigasCal() {
  const actual = calLiga.value;
  const mapa = new Map();
  partidosCal.forEach((p) => mapa.set(p.league.id, p.league.country + " · " + p.league.name));
  const orden = [...mapa.entries()].sort((a, b) => {
    const ia = DESTACADAS.indexOf(a[0]), ib = DESTACADAS.indexOf(b[0]);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a[1].localeCompare(b[1]);
  });
  calLiga.innerHTML = '<option value="">Todas las competiciones</option>' +
    orden.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("");
  if (mapa.has(Number(actual))) calLiga.value = actual;
}

function renderCalendario() {
  const liga = calLiga.value;
  const q = calEquipo.value.toLowerCase().trim();
  let lista = partidosCal.filter((p) =>
    (!liga || String(p.league.id) === liga) &&
    (!q || (p.teams.home.name + " " + p.teams.away.name).toLowerCase().includes(q))
  );
  lista.sort((a, b) => {
    const ia = DESTACADAS.indexOf(a.league.id), ib = DESTACADAS.indexOf(b.league.id);
    const pa = ia === -1 ? 99 : ia, pb = ib === -1 ? 99 : ib;
    return pa - pb || new Date(a.fixture.date) - new Date(b.fixture.date);
  });
  if (partidosCal.length === 0) {
    poner(estadoCal, "No hay partidos registrados para esa fecha.");
  } else if (lista.length === 0) {
    poner(estadoCal, "Ningún partido coincide con tus filtros.");
  } else {
    poner(estadoCal, lista.length + " partidos" + (lista.length > 150 ? " (mostrando los primeros 150)" : ""));
  }
  listaCal.innerHTML = lista.slice(0, 150).map(tarjetaPartido).join("");
}

calFecha.addEventListener("change", cargarCalendario);
$("cal-ayer").addEventListener("click", () => { calFecha.value = fechaLocal(-1); cargarCalendario(); });
$("cal-hoy").addEventListener("click", () => { calFecha.value = fechaLocal(0); cargarCalendario(); });
$("cal-manana").addEventListener("click", () => { calFecha.value = fechaLocal(1); cargarCalendario(); });
calLiga.addEventListener("change", renderCalendario);
calEquipo.addEventListener("input", renderCalendario);

// =====================================================
// TABLAS Y ESTADÍSTICAS
// =====================================================
const selLiga = $("sel-liga");
const selTemp = $("sel-temp");
const estadoTablas = $("estado-tablas");
const contTablas = $("cont-tablas");
let modoTabla = "posiciones";

function clasePos(desc) {
  const d = (desc || "").toLowerCase();
  if (d.includes("relegation")) return "baja";
  if (d.includes("champions") || d.includes("libertadores") || d.includes("promotion")) return "alta";
  if (d.includes("europa") || d.includes("sudamericana") || d.includes("conference")) return "media";
  return "";
}

function tablaHtml(grupo) {
  const filas = grupo.map((r) => {
    const dg = r.goalsDiff > 0 ? "+" + r.goalsDiff : r.goalsDiff;
    return `
      <tr>
        <td class="pos ${clasePos(r.description)}" title="${esc(r.description || "")}">${r.rank}</td>
        <td class="col-equipo"><div class="celda-equipo"><img src="${esc(r.team.logo)}" alt="">${esc(r.team.name)}</div></td>
        <td>${r.all.played}</td><td>${r.all.win}</td><td>${r.all.draw}</td><td>${r.all.lose}</td>
        <td>${r.all.goals.for}</td><td>${r.all.goals.against}</td><td>${dg}</td>
        <td class="pts">${r.points}</td>
      </tr>`;
  }).join("");
  return `
    ${grupo[0] && grupo[0].group ? `<div class="grupo-titulo">${esc(grupo[0].group)}</div>` : ""}
    <div class="tabla-wrap"><table>
      <thead><tr>
        <th>#</th><th class="col-equipo">Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th>
        <th>GF</th><th>GC</th><th>DG</th><th>Pts</th>
      </tr></thead>
      <tbody>${filas}</tbody>
    </table></div>`;
}

function jugadoresHtml(lista, tipo) {
  return `<ol class="lista-jugadores">` + lista.slice(0, 20).map((p, i) => {
    const st = p.statistics[0];
    const valor = tipo === "goleadores" ? st.goals.total : st.goals.assists;
    return `
      <li class="jugador">
        <span class="rank">${i + 1}</span>
        <img class="foto" src="${esc(p.player.photo)}" alt="">
        <div>
          <div class="nombre">${esc(p.player.name)}</div>
          <div class="club"><img src="${esc(st.team.logo)}" alt="">${esc(st.team.name)}</div>
        </div>
        <span class="valor">${valor ?? 0}</span>
      </li>`;
  }).join("") + `</ol>`;
}

async function cargarTablas() {
  const liga = selLiga.value, temp = selTemp.value;
  poner(estadoTablas, "Cargando...");
  contTablas.innerHTML = "";
  try {
    if (modoTabla === "posiciones") {
      const r = await pedirApi(`/standings?league=${liga}&season=${temp}`, 1800000);
      if (!r.length) { poner(estadoTablas, "No hay tabla disponible para esa competición y temporada."); return; }
      poner(estadoTablas, r[0].league.name + " · Temporada " + temp);
      contTablas.innerHTML = r[0].league.standings.map(tablaHtml).join("");
    } else {
      const ruta = modoTabla === "goleadores" ? "topscorers" : "topassists";
      const r = await pedirApi(`/players/${ruta}?league=${liga}&season=${temp}`, 1800000);
      if (!r.length) { poner(estadoTablas, "No hay estadísticas disponibles para esa competición y temporada."); return; }
      poner(estadoTablas, (modoTabla === "goleadores" ? "Máximos goleadores" : "Máximos asistentes") + " · Temporada " + temp);
      contTablas.innerHTML = jugadoresHtml(r, modoTabla);
    }
  } catch (e) {
    poner(estadoTablas, "No se pudieron cargar los datos: " + e.message, true);
  }
}

selLiga.addEventListener("change", cargarTablas);
selTemp.addEventListener("change", cargarTablas);
document.querySelectorAll("#pestanas-tabla .pestana").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll("#pestanas-tabla .pestana").forEach((x) => x.classList.remove("activa"));
    b.classList.add("activa");
    modoTabla = b.dataset.modo;
    cargarTablas();
  })
);

// =====================================================
// NOTICIAS (Google News vía rss2json)
// =====================================================
const estadoNoticias = $("estado-noticias");
const listaNoticias = $("lista-noticias");
let consultaNoticias = "fútbol peruano Liga 1";

function textoPlano(html) {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  return (doc.body.textContent || "").trim();
}

async function cargarNoticias() {
  poner(estadoNoticias, "Cargando noticias...");
  listaNoticias.innerHTML = "";
  const rss = "https://news.google.com/rss/search?q=" + encodeURIComponent(consultaNoticias) +
              "&hl=es-419&gl=PE&ceid=PE:es-419";
  const url = "https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(rss);
  const clave = "noticias:" + consultaNoticias;
  try {
    let items;
    const guardado = JSON.parse(sessionStorage.getItem(clave) || "null");
    if (guardado && Date.now() - guardado.t < 600000) {
      items = guardado.d;
    } else {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("Error de conexión: " + resp.status);
      const datos = await resp.json();
      if (datos.status !== "ok") throw new Error(datos.message || "El servicio de noticias no respondió");
      items = datos.items;
      try { sessionStorage.setItem(clave, JSON.stringify({ t: Date.now(), d: items })); } catch (e) {}
    }
    if (!items.length) { poner(estadoNoticias, "No se encontraron noticias."); return; }
    poner(estadoNoticias, items.length + " noticias");
    listaNoticias.innerHTML = items.slice(0, 24).map(tarjetaNoticia).join("");
  } catch (e) {
    poner(estadoNoticias, "No se pudieron cargar las noticias: " + e.message, true);
  }
}

function tarjetaNoticia(it) {
  if (!/^https?:\/\//.test(it.link || "")) return "";
  const partes = (it.title || "").split(" - ");
  const fuente = partes.length > 1 ? partes.pop() : "Fuente original";
  const titulo = partes.join(" - ");
  let fecha = "";
  const d = new Date((it.pubDate || "").replace(" ", "T") + "Z");
  if (!isNaN(d)) fecha = d.toLocaleDateString("es-PE", { day: "numeric", month: "short" });
  const imgUrl = it.thumbnail || (it.enclosure && it.enclosure.link) || "";
  const img = /^https?:\/\//.test(imgUrl)
    ? `<img src="${esc(imgUrl)}" alt="" loading="lazy" onerror="this.parentNode.textContent='⚽'">`
    : "⚽";
  let resumen = textoPlano(it.description);
  if (!resumen || resumen.startsWith(titulo.slice(0, 30))) resumen = "";
  return `
    <a class="noticia" href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">
      <div class="noticia-img">${img}</div>
      <div class="noticia-cuerpo">
        <div class="noticia-meta"><span>${esc(fuente)}</span><span>${esc(fecha)}</span></div>
        <h3>${esc(titulo)}</h3>
        ${resumen ? `<p>${esc(resumen.slice(0, 140))}${resumen.length > 140 ? "..." : ""}</p>` : ""}
        <span class="leer">Leer en la fuente →</span>
      </div>
    </a>`;
}

document.querySelectorAll("#pestanas-noticias .pestana").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll("#pestanas-noticias .pestana").forEach((x) => x.classList.remove("activa"));
    b.classList.add("activa");
    consultaNoticias = b.dataset.q;
    cargarNoticias();
  })
);

// Qué se carga al entrar a cada sección
const cargadores = {
  envivo: () => cargarEnVivo(),
  calendario: cargarCalendario,
  tablas: cargarTablas,
  noticias: cargarNoticias
};

// =====================================================
// JUEGO DE PENALES (INICIO)
// =====================================================
const cv = $("juego");
const ctx = cv.getContext("2d");
const W = 800, H = 450;
const ARCO = { l: 250, r: 550, t: 95, b: 250 };
const BALON0 = { x: 400, y: 395, r: 22 };

let estadoJ = "idle";            // idle | tiro | resultado
let ball = { ...BALON0, rot: 0 };
let keeper = { x: 400, dive: 0, dir: 1, lean: 0 };
let shot = null, wobble = 0, mouse = null;
let goles = 0, tiros = 0, atajadas = 0;
let tReloj = 0, ultimo = performance.now(), msgTimer, opcionesMostradas = false;

const lerp = (a, b, t) => a + (b - a) * t;

function actualizarMarcadorJuego() {
  $("j-goles").textContent = goles;
  $("j-tiros").textContent = tiros;
  $("j-atajadas").textContent = atajadas;
}

function mostrarMensaje(texto, tipo) {
  const m = $("j-mensaje");
  m.textContent = texto;
  m.className = "j-mensaje " + tipo;
  void m.offsetWidth;
  m.classList.add("show");
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => m.classList.remove("show"), 1450);
}

function mostrarOpciones() {
  if (opcionesMostradas) return;
  opcionesMostradas = true;
  const o = $("opciones");
  o.classList.remove("oculto");
  o.classList.add("aparece");
  setTimeout(() => o.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
}
$("btn-saltar").addEventListener("click", mostrarOpciones);

function tirar(tx, ty) {
  estadoJ = "tiro";
  tiros++;
  actualizarMarcadorJuego();
  const dentro = tx > ARCO.l + 6 && tx < ARCO.r - 6 && ty > ARCO.t + 6 && ty < ARCO.b;
  let kt = tx + (Math.random() * 2 - 1) * 120;           // el arquero a veces se equivoca
  if (Math.random() < 0.25) kt = 300 + Math.random() * 200; // y a veces adivina al azar
  kt = Math.max(310, Math.min(490, kt));
  const nx = (tx - kt) / 72, ny = (ty - 175) / 100;
  const ataja = dentro && nx * nx + ny * ny < 1;
  shot = { t: 0, dur: 0.6, sx: BALON0.x, sy: BALON0.y, tx, ty, k0: keeper.x, kt, dentro, ataja, t2: 0, vx: 0, vy: 0 };
}

function resolver() {
  estadoJ = "resultado";
  shot.t2 = 0;
  if (shot.dentro && !shot.ataja) {
    goles++;
    wobble = 1;
    mostrarMensaje("¡GOOOL!", "gol");
    setTimeout(mostrarOpciones, 1000);
  } else if (shot.ataja) {
    atajadas++;
    shot.vx = (shot.tx - keeper.x >= 0 ? 1 : -1) * (120 + Math.random() * 80);
    shot.vy = 120;
    mostrarMensaje("¡ATAJÓ!", "ataja");
  } else {
    mostrarMensaje("¡AFUERA!", "afuera");
  }
  actualizarMarcadorJuego();
}

function actualizar(dt) {
  wobble = Math.max(0, wobble - dt * 0.8);

  if (estadoJ === "idle") {
    const objetivo = 400 + Math.sin(tReloj * 1.7) * 75;
    keeper.x += (objetivo - keeper.x) * Math.min(1, dt * 6);
    keeper.dive += (0 - keeper.dive) * Math.min(1, dt * 8);
    keeper.lean += (0 - keeper.lean) * Math.min(1, dt * 8);
  }

  if (estadoJ === "tiro") {
    shot.t += dt;
    const u = Math.min(1, shot.t / shot.dur);
    ball.x = lerp(shot.sx, shot.tx, u);
    ball.y = lerp(shot.sy, shot.ty, u) - Math.sin(Math.PI * u) * 35;
    ball.r = lerp(22, 11, u);
    ball.rot += dt * 14;

    const kp = Math.min(1, shot.t / 0.4);
    const e = 1 - Math.pow(1 - kp, 3);
    keeper.x = lerp(shot.k0, shot.kt, e);
    keeper.dive = e;
    keeper.dir = shot.kt >= shot.k0 ? 1 : -1;
    keeper.lean = keeper.dir * 0.45 * e;

    if (u >= 1) resolver();
  }

  if (estadoJ === "resultado") {
    shot.t2 += dt;
    ball.rot += dt * 4;
    if (shot.dentro && !shot.ataja) {
      ball.y = Math.min(shot.ty + 30, ball.y + 60 * dt);
    } else if (shot.ataja) {
      shot.vy += 400 * dt;
      ball.x += shot.vx * dt;
      ball.y += shot.vy * dt;
      ball.r += dt * 8;
    } else {
      ball.y -= 40 * dt;
    }
    if (shot.t2 > 1.6) {
      estadoJ = "idle";
      ball = { ...BALON0, rot: 0 };
    }
  }
}

// ----- Dibujo -----
function dibujarFondo() {
  const cielo = ctx.createLinearGradient(0, 0, 0, 250);
  cielo.addColorStop(0, "#030818");
  cielo.addColorStop(1, "#0b2250");
  ctx.fillStyle = cielo;
  ctx.fillRect(0, 0, W, 250);

  [[90, 40], [710, 40]].forEach(([x, y]) => {
    const g = ctx.createRadialGradient(x, y, 2, x, y, 170);
    g.addColorStop(0, "rgba(0,212,255,0.6)");
    g.addColorStop(1, "rgba(0,212,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - 170, y - 170, 340, 340);
  });

  // público
  for (let i = 0; i < 160; i++) {
    const x = i * 5 + 2, y = 215 + ((i * 37) % 22);
    ctx.fillStyle = i % 3 === 0 ? "rgba(0,255,136,0.35)" : i % 3 === 1 ? "rgba(0,212,255,0.3)" : "rgba(255,255,255,0.22)";
    ctx.fillRect(x, y, 3, 3);
  }

  // césped
  const cesped = ctx.createLinearGradient(0, 245, 0, H);
  cesped.addColorStop(0, "#0b6b3a");
  cesped.addColorStop(1, "#06401f");
  ctx.fillStyle = cesped;
  ctx.fillRect(0, 245, W, H - 245);
  for (let i = 0; i < 10; i += 2) {
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fillRect(0, 245 + i * 20.5, W, 20.5);
  }

  // líneas del área
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(200, 250); ctx.lineTo(110, 365); ctx.lineTo(690, 365); ctx.lineTo(600, 250);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath(); ctx.ellipse(400, 395, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
}

function dibujarRed() {
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.fillRect(ARCO.l, ARCO.t, ARCO.r - ARCO.l, ARCO.b - ARCO.t);
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 1;
  let i = 0;
  for (let x = ARCO.l; x <= ARCO.r; x += 15, i++) {
    const off = wobble * Math.sin(tReloj * 30 + i * 0.6) * 7;
    ctx.beginPath(); ctx.moveTo(x + off, ARCO.t); ctx.lineTo(x + off, ARCO.b); ctx.stroke();
  }
  i = 0;
  for (let y = ARCO.t; y <= ARCO.b; y += 15, i++) {
    const off = wobble * Math.sin(tReloj * 30 + i * 0.6) * 7;
    ctx.beginPath(); ctx.moveTo(ARCO.l, y + off); ctx.lineTo(ARCO.r, y + off); ctx.stroke();
  }
}

function dibujarPalos() {
  ctx.save();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.shadowColor = "#00ff88";
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(ARCO.l, ARCO.b); ctx.lineTo(ARCO.l, ARCO.t); ctx.lineTo(ARCO.r, ARCO.t); ctx.lineTo(ARCO.r, ARCO.b);
  ctx.stroke();
  ctx.restore();
}

function dibujarArquero() {
  ctx.save();
  ctx.translate(keeper.x, ARCO.b - 5 - keeper.dive * 22);
  ctx.rotate(keeper.lean);
  ctx.lineCap = "round";

  // piernas
  ctx.fillStyle = "#0a1633";
  ctx.fillRect(-18, -50, 14, 50);
  ctx.fillRect(4, -50, 14, 50);
  ctx.fillStyle = "#00d4ff";
  ctx.fillRect(-20, -8, 18, 8);
  ctx.fillRect(2, -8, 18, 8);

  // brazos
  const phi = 0.55 + keeper.dive * 2.0;
  const sy = -100, brazo = 50;
  [-1, 1].forEach((lado) => {
    const sx = lado * 24;
    const ex = sx + lado * Math.sin(phi) * brazo;
    const ey = sy + Math.cos(phi) * brazo;
    ctx.strokeStyle = "#00ff88";
    ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath(); ctx.arc(ex, ey, 10, 0, Math.PI * 2); ctx.fill();
  });

  // torso
  ctx.fillStyle = "#00ff88";
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-25, -112, 50, 66, 12); else ctx.rect(-25, -112, 50, 66);
  ctx.fill();
  ctx.fillStyle = "rgba(2,16,24,0.7)";
  ctx.font = "800 22px Orbitron, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("1", 0, -70);

  // cabeza
  ctx.fillStyle = "#f2c9a0";
  ctx.beginPath(); ctx.arc(0, -127, 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1b1b1b";
  ctx.beginPath(); ctx.arc(0, -132, 14, Math.PI, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function dibujarBalon() {
  // sombra
  if (estadoJ === "idle") {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(ball.x, ball.y + ball.r * 0.85, ball.r * 0.9, ball.r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(ball.rot);
  const g = ctx.createRadialGradient(-ball.r * 0.3, -ball.r * 0.3, 2, 0, 0, ball.r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#b9c4d6");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, ball.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#101820";
  ctx.beginPath(); ctx.arc(0, 0, ball.r * 0.32, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i * 72 * Math.PI) / 180;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * ball.r * 0.75, Math.sin(a) * ball.r * 0.75, ball.r * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function dibujarPuntería() {
  if (estadoJ !== "idle" || !mouse) return;
  ctx.save();
  ctx.strokeStyle = "#00d4ff";
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(mouse.x - 22, mouse.y); ctx.lineTo(mouse.x - 8, mouse.y);
  ctx.moveTo(mouse.x + 8, mouse.y); ctx.lineTo(mouse.x + 22, mouse.y);
  ctx.moveTo(mouse.x, mouse.y - 22); ctx.lineTo(mouse.x, mouse.y - 8);
  ctx.moveTo(mouse.x, mouse.y + 8); ctx.lineTo(mouse.x, mouse.y + 22);
  ctx.stroke();
  ctx.restore();
}

function dibujar() {
  ctx.clearRect(0, 0, W, H);
  dibujarFondo();
  dibujarRed();
  dibujarArquero();
  dibujarPalos();
  dibujarBalon();
  dibujarPuntería();
}

// ----- Controles -----
function posicion(e) {
  const r = cv.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
}
cv.addEventListener("pointermove", (e) => { mouse = posicion(e); });
cv.addEventListener("pointerleave", () => { mouse = null; });
cv.addEventListener("pointerdown", (e) => {
  if (estadoJ !== "idle") return;
  const p = posicion(e);
  mouse = p;
  if (p.x < 150 || p.x > 650 || p.y < 40 || p.y > ARCO.b + 40) {
    mostrarMensaje("Apunta al arco 🎯", "info");
    return;
  }
  tirar(p.x, p.y);
});

// ----- Bucle de animación -----
function bucle(ahora) {
  const dt = Math.min(0.05, (ahora - ultimo) / 1000);
  ultimo = ahora;
  if ($("inicio").classList.contains("visible")) {
    tReloj += dt;
    actualizar(dt);
    dibujar();
  }
  requestAnimationFrame(bucle);
}
requestAnimationFrame(bucle);