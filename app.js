/* AR Geo · Cubo georreferenciado
 * - Carga coordenadas desde locations.json (o desde un archivo que elija el usuario)
 * - Muestra un cubo en cada coordenada usando AR.js (GPS) + A-Frame
 */

const RUTA_JSON = "locations.json";
const TAMANO_POR_DEFECTO = 5;      // metros (arista del cubo)
const COLOR_POR_DEFECTO = "#ffd23f";

const el = {
  inicio: document.getElementById("inicio"),
  btnIniciar: document.getElementById("btn-iniciar"),
  inputJson: document.getElementById("input-json"),
  jsonEstado: document.getElementById("json-estado"),
  error: document.getElementById("error"),
  hud: document.getElementById("hud"),
  hudGps: document.getElementById("hud-gps"),
  hudCercano: document.getElementById("hud-cercano"),
};

let ubicaciones = [];          // lista validada
let archivoSubido = null;      // datos del JSON elegido por el usuario (si hay)

/* ---------- Utilidades ---------- */

function mostrarError(msg) {
  el.error.textContent = msg;
  el.error.hidden = !msg;
}

/** Acepta { locations: [...] } o directamente [...] */
function validarUbicaciones(datos) {
  const lista = Array.isArray(datos) ? datos : datos && datos.locations;
  if (!Array.isArray(lista) || lista.length === 0) {
    throw new Error("El JSON debe contener una lista \"locations\" con al menos un punto.");
  }
  return lista.map((p, i) => {
    const lat = Number(p.lat ?? p.latitude);
    const lng = Number(p.lng ?? p.lon ?? p.longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error(`Punto ${i + 1}: coordenadas inválidas (lat/lng).`);
    }
    return {
      id: p.id ?? `punto-${i + 1}`,
      nombre: p.nombre ?? p.name ?? `Punto ${i + 1}`,
      lat,
      lng,
      tamano: Number(p.tamano ?? p.size) > 0 ? Number(p.tamano ?? p.size) : TAMANO_POR_DEFECTO,
      color: p.color ?? COLOR_POR_DEFECTO,
    };
  });
}

/** Distancia en metros (fórmula de Haversine) */
function distanciaM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function formatearDistancia(m) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

/* ---------- Carga del JSON ---------- */

async function cargarUbicaciones() {
  if (archivoSubido) return validarUbicaciones(archivoSubido);
  const resp = await fetch(RUTA_JSON, { cache: "no-store" });
  if (!resp.ok) throw new Error(`No se pudo leer ${RUTA_JSON} (HTTP ${resp.status}).`);
  return validarUbicaciones(await resp.json());
}

el.inputJson.addEventListener("change", async (ev) => {
  const archivo = ev.target.files[0];
  if (!archivo) return;
  try {
    archivoSubido = JSON.parse(await archivo.text());
    const n = validarUbicaciones(archivoSubido).length;
    el.jsonEstado.textContent = `${archivo.name}: ${n} punto(s) cargado(s).`;
    mostrarError("");
  } catch (e) {
    archivoSubido = null;
    el.jsonEstado.textContent = "Por defecto se usa locations.json.";
    mostrarError(`Archivo no válido: ${e.message}`);
  }
});

/* ---------- Escena AR ---------- */

function crearCubo(p) {
  const cubo = document.createElement("a-box");
  cubo.setAttribute("gps-entity-place", `latitude: ${p.lat}; longitude: ${p.lng};`);
  cubo.setAttribute("scale", `${p.tamano} ${p.tamano} ${p.tamano}`);
  cubo.setAttribute("material", `color: ${p.color}; opacity: 0.92; shader: flat`);
  cubo.setAttribute("animation", "property: rotation; to: 0 360 0; loop: true; dur: 9000; easing: linear");
  cubo.setAttribute("data-id", p.id);

  const etiqueta = document.createElement("a-text");
  etiqueta.setAttribute("value", p.nombre);
  etiqueta.setAttribute("align", "center");
  etiqueta.setAttribute("color", "#ffffff");
  etiqueta.setAttribute("width", "6");
  etiqueta.setAttribute("position", "0 0.85 0");
  etiqueta.setAttribute("look-at", "[gps-camera]");
  cubo.appendChild(etiqueta);
  return cubo;
}

function crearEscena(lista) {
  const escena = document.createElement("a-scene");
  escena.setAttribute("vr-mode-ui", "enabled: false");
  escena.setAttribute("embedded", "");
  escena.setAttribute("renderer", "antialias: true; alpha: true");
  escena.setAttribute("arjs", "sourceType: webcam; videoTexture: true; debugUIEnabled: false;");

  const camara = document.createElement("a-camera");
  camara.setAttribute("gps-camera", "gpsMinDistance: 2; positionMinAccuracy: 50;");
  camara.setAttribute("rotation-reader", "");
  escena.appendChild(camara);

  lista.forEach((p) => escena.appendChild(crearCubo(p)));
  document.body.appendChild(escena);
  return escena;
}

/* ---------- HUD (posición y distancia al cubo más cercano) ---------- */

function activarHud(escena) {
  el.hud.hidden = false;
  escena.addEventListener("gps-camera-update-position", (ev) => {
    const { latitude, longitude } = ev.detail.position;
    el.hudGps.textContent = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

    const cercano = ubicaciones
      .map((p) => ({ p, d: distanciaM(latitude, longitude, p.lat, p.lng) }))
      .sort((a, b) => a.d - b.d)[0];
    el.hudCercano.textContent = `${cercano.p.nombre} · ${formatearDistancia(cercano.d)}`;
  });
}

/* ---------- Inicio ---------- */

/** Pide el permiso de GPS antes de arrancar para dar un error claro si se niega */
function pedirGps() {
  return new Promise((resolver, rechazar) => {
    if (!("geolocation" in navigator)) {
      rechazar(new Error("Este navegador no soporta geolocalización."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => resolver(),
      () => rechazar(new Error("Necesitas permitir el acceso a la ubicación para usar la AR.")),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });
}

/** iOS exige pedir permiso a los sensores de orientación tras un toque */
async function pedirOrientacion() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") {
    const r = await DOE.requestPermission();
    if (r !== "granted") throw new Error("Necesitas permitir el acceso a los sensores de movimiento.");
  }
}

el.btnIniciar.addEventListener("click", async () => {
  mostrarError("");
  el.btnIniciar.disabled = true;
  el.btnIniciar.textContent = "Preparando…";
  try {
    if (!window.isSecureContext) {
      throw new Error("La cámara y el GPS requieren HTTPS (o localhost).");
    }
    await pedirOrientacion();
    await pedirGps();
    ubicaciones = await cargarUbicaciones();

    el.inicio.hidden = true;
    const escena = crearEscena(ubicaciones);
    activarHud(escena);
  } catch (e) {
    mostrarError(e.message);
    el.btnIniciar.disabled = false;
    el.btnIniciar.textContent = "Iniciar AR";
  }
});
