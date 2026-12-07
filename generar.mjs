// Generador del sitio inversionestinoco.com
// Lee los productos del catálogo en Supabase y escribe páginas HTML ya armadas
// (Google y Bing las leen sin depender de JavaScript), el mapa del sitio y robots.txt.
//   node _generador/generar.mjs            → datos reales desde Supabase
//   node _generador/generar.mjs --prueba   → datos de prueba (_generador/prueba/productos.json)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const GEN = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(GEN, "..");
const CFG = JSON.parse(fs.readFileSync(path.join(GEN, "sitio.json"), "utf8"));
const PRUEBA = process.argv.includes("--prueba");
if (PRUEBA && fs.existsSync(path.join(GEN, "prueba", "sitio-prueba.json"))) Object.assign(CFG, JSON.parse(fs.readFileSync(path.join(GEN, "prueba", "sitio-prueba.json"), "utf8")));
const DOM = CFG.dominio.replace(/\/$/, "");
const HOY = new Date().toISOString().slice(0, 10);
const MANIFIESTO = path.join(GEN, "publicado.json");

// ───────── utilidades ─────────
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slug = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ñ/g, "n").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "producto";
const recortar = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…"; };
const lempiras = (n) => "L " + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);
const waLink = (num, txt) => "https://wa.me/" + num + (txt ? "?text=" + encodeURIComponent(txt) : "");
const ICO_WA = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>';
const ICO_LISTA = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4h10a2 2 0 0 1 2 2v14l-3-2-2 2-2-2-2 2-2-2-3 2V6a2 2 0 0 1 2-2Zm1 4v2h8V8H8Zm0 4v2h6v-2H8Z"/></svg>';

const EMP = CFG.empresas;
const TIENDA = CFG.allsupplier.tienda_url;   // All Supplier HN vende en su tienda en línea (KFco)
const AS_PROPIA = !!CFG.allsupplier.pagina_propia;
const AS_URL = AS_PROPIA ? `/${CFG.allsupplier.ruta}/` : TIENDA;   // a dónde llevan la tarjeta, el menú y el pie
const externo = (u) => (String(u).startsWith("http") ? ' rel="noopener" target="_blank"' : "");
const porMarca = {};
for (const k of Object.keys(EMP)) porMarca[EMP[k].marca_bd] = { clave: k, ...EMP[k] };

// ───────── productos ─────────
async function cargarProductos() {
  if (PRUEBA) return JSON.parse(fs.readFileSync(path.join(GEN, "prueba", "productos.json"), "utf8"));
  const filas = [];
  for (let desde = 0; ; desde += 1000) {
    const r = await fetch(`${CFG.supabase.url}/rest/v1/catalogo_productos?select=*&order=orden.asc,created_at.desc&offset=${desde}&limit=1000`, {
      headers: { apikey: CFG.supabase.clave_publica, Authorization: "Bearer " + CFG.supabase.clave_publica },
    });
    if (!r.ok) throw new Error("Supabase respondió " + r.status + ": " + (await r.text()).slice(0, 300));
    const l = await r.json();
    filas.push(...l);
    if (l.length < 1000) break;
  }
  return filas;
}

// Las etiquetas de la tienda son muchas y desordenadas: se agrupan en pocas categorías fijas.
const CATS_AS = [
  ["Calzado", /calzado|tenis|zapat|sandalia|bota/i],
  ["Ropa", /camisa|sueter|su[eé]ter|chaqueta|abrigo|pantal|moda|ropa|gorra/i],
  ["Billar", /billar/i],
  ["Deportes y pesca", /senderismo|pesca|hamaca|buceo|camping|deportiv/i],
  ["Herramientas", /herramienta|soldadora|electrodo|taladro/i],
];
function categoriaAS(tags, titulo) {
  for (const [nombre, re] of CATS_AS) if (tags.some((t) => re.test(t))) return nombre;
  for (const [nombre, re] of CATS_AS) if (re.test(titulo)) return nombre;
  return "Accesorios";
}

// Productos de All Supplier HN leídos de su tienda (Shopify). Si falla, la página sale sin la lista.
async function cargarAllSupplier() {
  const A = CFG.allsupplier;
  if (!AS_PROPIA) return [];
  try {
    let l;
    if (PRUEBA) l = JSON.parse(fs.readFileSync(path.join(GEN, "prueba", "allsupplier.json"), "utf8")).products;
    else {
      const r = await fetch(A.productos_json, { headers: { "User-Agent": "inversionestinoco.com" } });
      if (!r.ok) throw new Error("respondió " + r.status);
      l = (await r.json()).products || [];
    }
    const base = new URL(A.tienda_url).origin;
    return l.filter((p) => p.images?.length && p.variants?.some((v) => v.available)).map((p) => {
      const tags = (p.tags || []).map(String);
      return {
        titulo: String(p.title).replace(/\s+[A-Z]\d{3}$/, "").replace(/^OUTLET\s*\d*\s*\/?\s*/i, "").replace(/\s*\/\s*-?\s*/g, " · ").replace(/[\s·-]+$/, "").replace(/\s{2,}/g, " ").trim(),
        url: `${base}/products/${p.handle}`,
        img: p.images[0].src + (p.images[0].src.includes("?") ? "&" : "?") + "width=600",
        cat: categoriaAS(tags, p.title),
        oferta: tags.some((t) => /liquidaci|outlet/i.test(t)) || /outlet/i.test(p.title),
      };
    });
  } catch (e) {
    console.log("Aviso: no se pudieron leer los productos de " + A.nombre + " (" + e.message + "). La página sale sin la lista.");
    return [];
  }
}

function paginaAllSupplier(lista) {
  const A = CFG.allsupplier, ruta = AS_URL;
  const cats = [...CATS_AS.map((c) => c[0]), "Accesorios"].filter((c) => lista.some((p) => p.cat === c));
  const irTienda = `<a class="btnosc" href="${esc(TIENDA)}" rel="noopener" target="_blank">Comprar en la tienda en línea ↗</a>`;
  return cabeza({ titulo: `${A.nombre} · Productos traídos del exterior en Honduras`, desc: recortar(A.descripcion + " Compre en línea en su tienda oficial.", 158), ruta, img: A.logo,
      schema: [{ "@context": "https://schema.org", "@type": "OnlineStore", name: A.nombre, url: DOM + ruta, logo: DOM + A.logo, description: A.descripcion, sameAs: [TIENDA].filter(Boolean), parentOrganization: { "@id": DOM + "/#grupo" } },
        migas([["Inicio", "/"], [A.nombre, ruta]])] }) +
    encabezado("allsupplier") + `
<div class="cab" style="background:linear-gradient(120deg,${A.color},#0b2545 80%)"><div class="wrap">
  <img class="lg" src="${A.logo}" alt="Logo de ${esc(A.nombre)}" width="96" height="96">
  <div>${migasHtml([["Inicio", "/"], [A.nombre, ruta]])}<h1>${esc(A.nombre)}</h1><p>${esc(A.descripcion)}</p>
  <div class="botones" style="margin-top:16px">${irTienda.replace("btnosc", "cta")}</div></div>
</div></div>
<section><div class="wrap">
  <h2 class="oculto">Productos de ${esc(A.nombre)}</h2>
  ${lista.length ? `<p class="sub">Precios, tallas y existencias en la tienda en línea. Toque un producto para comprarlo allí.</p>
  <div class="chips" data-filtros="#gridAS" role="group" aria-label="Filtrar por categoría">
    <button type="button" class="chip" data-filtro="*" aria-pressed="true">Todo (${lista.length})</button>
    ${cats.map((c) => `<button type="button" class="chip" data-filtro="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join("")}
  </div>
  <div class="grid" id="gridAS">${lista.map((p) => `<article class="card" data-cat="${esc(p.cat)}" style="--c:${A.color}"><a class="im" href="${esc(p.url)}" rel="noopener" target="_blank"><img src="${esc(p.img)}" alt="${esc(p.titulo)} — ${esc(A.nombre)}" loading="lazy" decoding="async" width="400" height="300">${p.oferta ? '<span class="badge oferta">Liquidación</span>' : ""}</a><div class="d"><small>${esc(p.cat)}</small><h3><a href="${esc(p.url)}" rel="noopener" target="_blank">${esc(p.titulo)}</a></h3><a class="add" style="text-align:center" href="${esc(p.url)}" rel="noopener" target="_blank">Ver precio y comprar ↗</a></div></article>`).join("")}</div>` :
  `<p class="sub">Vea todos los productos, precios y existencias en la tienda en línea.</p>`}
  <div class="botones" style="margin-top:26px">${irTienda}</div>
</div></section>` + pie(A.whatsapp, `Hola, quisiera información de productos de ${A.nombre}.`);
}

function guardarFotoIncrustada(dataUrl, id, i) {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i.exec(dataUrl);
  if (!m) return null;
  const ext = m[1].toLowerCase() === "png" ? "png" : m[1].toLowerCase() === "webp" ? "webp" : "jpg";
  const rel = `recursos/productos/${slug(id)}-${i + 1}.${ext}`;
  fs.mkdirSync(path.join(RAIZ, "recursos/productos"), { recursive: true });
  fs.writeFileSync(path.join(RAIZ, rel), Buffer.from(m[2], "base64"));
  generados.add(rel);
  return "/" + rel;
}

function normalizar(filas) {
  const usados = new Set();
  const lista = [];
  for (const f of filas) {
    const e = porMarca[f.brand];
    if (!e || !f.title) continue;
    const fotos = (f.images || []).map((u, i) => (String(u).startsWith("data:") ? guardarFotoIncrustada(u, f.id, i) : u)).filter(Boolean);
    if (!fotos.length) continue;
    lista.push({
      id: String(f.id), emp: e, titulo: String(f.title).replace(/\s+/g, " ").trim(), cat: (f.category || "General").trim(),
      precio: f.price != null && Number(f.price) > 0 ? Number(f.price) : null,
      medida: f.size || "", material: f.material || "", color: f.color || "", disp: f.avail || "Disponible",
      descr: (f.descr || "").trim(), fotos, orden: f.orden || 0,
      act: (f.updated_at || f.created_at || HOY).slice(0, 10),
    });
  }
  distinguirRepetidos(lista);
  for (const p of lista) {
    let s = slug(p.titulo), base = s, n = 2;
    while (usados.has(p.emp.ruta + "/" + s)) s = base + "-" + n++;
    usados.add(p.emp.ruta + "/" + s);
    p.url = `/${p.emp.ruta}/${s}/`;
  }
  return lista;
}

// Google toma como duplicadas las páginas con el mismo título. Si dos productos de la misma empresa
// se llaman igual, se les agrega lo que los diferencia (material, color o medidas) y, si no hay, «Modelo N».
function distinguirRepetidos(lista) {
  const clave = (p) => p.emp.ruta + "|" + p.titulo.toLowerCase();
  const grupos = {};
  for (const p of lista) (grupos[clave(p)] ||= []).push(p);
  for (const g of Object.values(grupos)) {
    if (g.length < 2) continue;
    for (const p of g) {
      const extra = ["material", "color", "medida"].filter((k) => p[k] && !g.every((o) => String(o[k]).toLowerCase() === String(p[k]).toLowerCase())).map((k) => p[k]);
      p.titulo = extra.length ? `${p.titulo} · ${extra.join(" · ")}` : p.titulo;
    }
    const cuenta = {};
    for (const p of g) cuenta[p.titulo.toLowerCase()] = (cuenta[p.titulo.toLowerCase()] || 0) + 1;
    let n = 1;
    for (const p of g) if (cuenta[p.titulo.toLowerCase()] > 1) p.titulo = `${p.titulo} · Modelo ${n++}`;
  }
}

// ───────── piezas comunes ─────────
const generados = new Set();
let CSS_V = "", JS_V = "";

function cabeza({ titulo, desc, ruta, img, noindex, schema }) {
  const can = DOM + ruta;
  const imagen = img ? (img.startsWith("http") ? img : DOM + img) : DOM + "/recursos/img/compartir.jpg";
  return `<!doctype html>
<html lang="es-HN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : `<link rel="canonical" href="${can}">`}
<meta name="theme-color" content="#0b2545">
<link rel="icon" href="/recursos/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/recursos/img/favicon-180.png">
<link rel="preload" href="/recursos/fuentes/manrope-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/recursos/fuentes/fraunces-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/recursos/estilos.css?v=${CSS_V}">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_HN">
<meta property="og:site_name" content="${esc(CFG.grupo.nombre)}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${can}">
<meta property="og:image" content="${esc(imagen)}">
<meta name="twitter:card" content="summary_large_image">
${(schema || []).map((s) => `<script type="application/ld+json">${JSON.stringify(s).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
<a class="saltar" href="#contenido">Saltar al contenido</a>`;
}

function encabezado(activo) {
  const it = [["/#empresas", "Empresas", "empresas"], [`/${EMP.zacapa.ruta}/`, "Muebles", "zacapa"], [`/${EMP.vitra.ruta}/`, "Ventanas", "vitra"],
    [`/${CFG.farmacias.ruta}/`, "Farmacias", "farmacias"], [AS_URL, AS_PROPIA ? "Tienda" : "Tienda ↗", "allsupplier"], ["/nosotros/", "Nosotros", "nosotros"], ["#contacto", "Contacto", "contacto"]];
  return `<header class="top"><div class="wrap">
  <a class="marca" href="/"><img src="/recursos/img/logo-rt.jpg" alt="${esc(CFG.grupo.nombre)}" width="80" height="44"><span>${esc(CFG.grupo.nombre.toUpperCase())}<small>${esc(CFG.grupo.lema)}</small></span></a>
  <nav class="menu" aria-label="Principal">${it.map(([h, t, k]) => `<a href="${h}"${k === activo ? ' aria-current="page"' : ""}${h.startsWith("http") ? ' rel="noopener" target="_blank"' : ""}>${t}</a>`).join("")}</nav>
  <a class="cta" href="/cotizacion/">${ICO_LISTA}Mi cotización <b data-cot-n>0</b></a>
</div></header>
<main id="contenido">`;
}

function pie(waNum, waTxt) {
  const g = CFG.grupo;
  const redes = [g.facebook && `<a href="${esc(g.facebook)}" rel="noopener">Facebook</a>`, g.instagram && `<a href="${esc(g.instagram)}" rel="noopener">Instagram</a>`].filter(Boolean).join(" · ");
  return `</main>
<footer id="contacto"><div class="wrap">
  <div><b>${esc(g.razon_social)}</b>Muebles Zacapa · Vitra House · ${esc(CFG.farmacias.nombre)} · ${esc(CFG.allsupplier.nombre)}</div>
  <div><b>WhatsApp</b><a href="${waLink(g.whatsapp)}" rel="noopener">+${g.whatsapp.replace(/^504(\d{4})(\d{4})$/, "504 $1-$2")}</a></div>
  <div><b>Correo</b><a href="mailto:${esc(g.correo)}">${esc(g.correo)}</a></div>
  <div><b>Empresas</b><a href="/nosotros/">Quiénes somos</a><br><a href="/${EMP.zacapa.ruta}/">Muebles Zacapa</a><br><a href="/${EMP.vitra.ruta}/">Vitra House</a><br><a href="/${CFG.farmacias.ruta}/">${esc(CFG.farmacias.nombre)}</a><br><a href="${esc(AS_URL)}"${externo(AS_URL)}>${esc(CFG.allsupplier.nombre)}${AS_PROPIA ? "" : " ↗"}</a>${redes ? "<br>" + redes : ""}</div>
  <div class="min">© ${new Date().getFullYear()} ${esc(g.razon_social)} · Honduras</div>
</div></footer>
<div class="flota">
  <a class="lc" href="/cotizacion/">${ICO_LISTA}<span class="l">Mi cotización</span> <b data-cot-n>0</b></a>
  <a class="wa" href="${waLink(waNum || g.whatsapp, waTxt || "Hola, quisiera información.")}" rel="noopener" aria-label="Escribir por WhatsApp">${ICO_WA}<span>WhatsApp</span></a>
</div>
<script>window.SITIO=${JSON.stringify({ dominio: DOM, waGrupo: g.whatsapp, wa: Object.fromEntries(Object.values(EMP).map((e) => [e.marca_bd, e.whatsapp || g.whatsapp])), sb: { url: CFG.supabase.url, key: CFG.supabase.clave_publica } })};</script>
<script src="/recursos/app.js?v=${JS_V}" defer></script>
</body>
</html>
`;
}

const precioTxt = (p) => (p.emp.precio_desde ? "Desde " : "") + lempiras(p.precio);
const disponibilidad = (d) => `<span class="est ${d === "Disponible" ? "" : d === "Agotado" ? "ag" : "sp"}">● ${esc(d)}</span>`;
const botonAgregar = (p, cls = "add", txt) =>
  `<button type="button" class="${cls}" data-add data-id="${esc(p.id)}" data-empresa="${esc(p.emp.marca_bd)}" data-titulo="${esc(p.titulo)}" data-cat="${esc(p.cat)}" data-img="${esc(p.fotos[0])}" data-url="${esc(p.url)}"${txt ? ` data-txt="${esc(txt)}"` : ""} aria-pressed="false">${txt || '<span class="lg">＋ Agregar a cotización</span><span class="ct">＋ Cotizar</span>'}</button>`;

function tarjeta(p, conMarca) {
  return `<article class="card" data-cat="${esc(p.cat)}" style="--c:${p.emp.color}">
  <a class="im" href="${p.url}"><img src="${esc(p.fotos[0])}" alt="${esc(p.titulo + " — " + p.emp.nombre)}" loading="lazy" decoding="async" width="400" height="300">${conMarca ? `<span class="badge">${esc(p.emp.nombre)}</span>` : ""}</a>
  <div class="d"><small>${esc(p.cat)}</small><h3><a href="${p.url}">${esc(p.titulo)}</a></h3>${p.precio ? `<span class="precio">${precioTxt(p)}</span>` : ""}${disponibilidad(p.disp)}${botonAgregar(p)}</div>
</article>`;
}

const migas = (l) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: l.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: DOM + u })) });
const migasHtml = (l, claro) => `<nav class="migas${claro ? " claro" : ""}" aria-label="Ruta">${l.map(([n, u], i) => (i < l.length - 1 ? `<a href="${u}">${esc(n)}</a> › ` : esc(n))).join("")}</nav>`;

function orgGrupo() {
  const g = CFG.grupo;
  return {
    "@context": "https://schema.org", "@type": "Organization", "@id": DOM + "/#grupo", name: g.razon_social, alternateName: g.nombre, url: DOM + "/",
    logo: DOM + "/recursos/img/logo-tinoco.jpg", email: g.correo, telephone: "+" + g.whatsapp,
    sameAs: [g.facebook, g.instagram].filter(Boolean),
    subOrganization: [
      ...Object.values(EMP).map((e) => ({ "@type": "Organization", name: e.nombre, url: `${DOM}/${e.ruta}/` })),
      { "@type": "Organization", name: CFG.farmacias.nombre, url: `${DOM}/${CFG.farmacias.ruta}/` },
      { "@type": "OnlineStore", name: CFG.allsupplier.nombre, url: AS_PROPIA ? DOM + AS_URL : TIENDA },
    ],
  };
}


// ───────── Quiénes somos, confianza y reseñas (datos en sitio.json › nosotros; lo vacío no se muestra) ─────────
const NOS = CFG.nosotros || {};
const lleno = (v) => v != null && String(v).trim() !== "";
function franjaConfianza(conEnlace) {
  const d = (NOS.datos || []).filter((x) => lleno(x.valor));
  if (!d.length) return "";
  return `<section class="confianza"><div class="wrap"><h2 class="oculto">Por qué elegirnos</h2>
  <ul>${d.map((x) => `<li><b>${esc(x.valor)}</b><span>${esc(x.texto || "")}</span></li>`).join("")}</ul>
  ${conEnlace ? '<a class="vertodo" href="/nosotros/">Conozca quiénes somos →</a>' : ""}
</div></section>`;
}
const estrellas = (n) => { n = Math.max(1, Math.min(5, Math.round(+n || 5))); return `<span class="estrellas" aria-label="${n} de 5 estrellas">${"★".repeat(n)}<span aria-hidden="true">${"★".repeat(5 - n)}</span></span>`; };
function seccionResenas(max) {
  const r = (NOS.resenas || []).filter((x) => lleno(x.texto) && lleno(x.nombre));
  const g = NOS.resenas_google;
  if (!r.length && !g) return "";
  const l = max ? r.slice(0, max) : r;
  return `<section class="resenas"><div class="wrap">
  <div class="kicker osc">Reseñas</div><h2>Lo que dicen nuestros clientes</h2>
  ${l.length ? `<div class="res-grid">${l.map((x) => `<figure class="res">${lleno(x.foto) ? `<button type="button" class="res-foto" data-zoom='${esc(JSON.stringify([x.foto]))}' data-i="0" aria-label="Ampliar foto del trabajo"><img src="${esc(x.foto)}" alt="Trabajo entregado a ${esc(x.nombre)}" loading="lazy" width="400" height="260"></button>` : ""}
    ${estrellas(x.estrellas)}<blockquote>«${esc(x.texto)}»</blockquote>
    <figcaption><b>${esc(x.nombre)}</b>${lleno(x.ciudad) ? " · " + esc(x.ciudad) : ""}${lleno(x.empresa) ? `<small>${esc(x.empresa)}</small>` : ""}</figcaption></figure>`).join("")}</div>` : ""}
  <div class="botones" style="margin-top:22px">${max && r.length > max ? '<a class="btnosc" href="/nosotros/#resenas">Ver todas las reseñas</a>' : ""}${g ? `<a class="btnosc" href="${esc(g)}" rel="noopener" target="_blank">Ver y dejar reseñas en Google ↗</a>` : ""}</div>
</div></section>`;
}
function paginaNosotros() {
  const ruta = "/nosotros/", G = CFG.grupo;
  const hist = (NOS.historia || []).filter(lleno);
  const base = `${G.razon_social} es un grupo de empresas hondureñas: Muebles Zacapa, que fabrica muebles y carpintería fina en madera; Vitra House, que fabrica e instala ventanas, puertas y trabajos en vidrio y PVC; ${CFG.farmacias.nombre}, con sucursales en Copán; y ${CFG.allsupplier.nombre}, tienda en línea de productos traídos del exterior.`;
  const equipo = (NOS.equipo || []).filter((x) => lleno(x.nombre));
  const taller = (NOS.fotos_taller || []).filter(lleno);
  const redes = [G.facebook && ["Facebook", G.facebook], G.instagram && ["Instagram", G.instagram], G.tiktok && ["TikTok", G.tiktok]].filter(Boolean);
  return cabeza({ titulo: `Quiénes somos · ${G.nombre}`, desc: recortar(base, 158), ruta, img: taller[0] || undefined,
      schema: [orgGrupo(), migas([["Inicio", "/"], ["Quiénes somos", ruta]])] }) +
    encabezado("nosotros") + `
<div class="cab"><div class="wrap">
  <img class="lg" src="/recursos/img/logo-rt.jpg" alt="Logo de ${esc(G.nombre)}" width="96" height="96">
  <div>${migasHtml([["Inicio", "/"], ["Quiénes somos", ruta]])}<h1>Quiénes somos</h1><p>${esc(G.razon_social)}</p></div>
</div></div>
<section><div class="wrap historia">
  <div><h2>Nuestra historia</h2>${(hist.length ? hist : [base]).map((x) => `<p>${esc(x)}</p>`).join("")}</div>
  ${lleno(NOS.foto_principal) ? `<button type="button" class="hist-foto" data-zoom='${esc(JSON.stringify([NOS.foto_principal]))}' data-i="0" aria-label="Ampliar foto"><img src="${esc(NOS.foto_principal)}" alt="${esc(G.nombre)}" loading="lazy" width="560" height="420"></button>` : ""}
</div></section>
${franjaConfianza(false)}
${equipo.length ? `<section><div class="wrap"><div class="kicker osc">Equipo</div><h2>Las personas detrás de cada trabajo</h2>
  <div class="equipo">${equipo.map((x) => `<div class="persona">${lleno(x.foto) ? `<img src="${esc(x.foto)}" alt="${esc(x.nombre)}" loading="lazy" width="160" height="160">` : `<span class="inicial" aria-hidden="true">${esc(x.nombre.trim()[0] || "")}</span>`}<h3>${esc(x.nombre)}</h3>${lleno(x.cargo) ? `<p class="cargo">${esc(x.cargo)}</p>` : ""}${lleno(x.descripcion) ? `<p>${esc(x.descripcion)}</p>` : ""}</div>`).join("")}</div></div></section>` : ""}
${taller.length ? `<section style="padding-top:0"><div class="wrap"><div class="kicker osc">Nuestro taller</div><h2>Donde se hace cada pieza</h2>
  <div class="taller">${taller.map((f, i) => `<button type="button" data-zoom='${esc(JSON.stringify(taller))}' data-i="${i}" aria-label="Ampliar foto ${i + 1} del taller"><img src="${esc(f)}" alt="Taller — foto ${i + 1}" loading="lazy" width="400" height="300"></button>`).join("")}</div></div></section>` : ""}
<div id="resenas">${seccionResenas(0)}</div>
<section class="pasos"><div class="wrap"><h2>Nuestras empresas</h2>
  <div class="botones"><a class="btnosc" href="/${EMP.zacapa.ruta}/">Muebles Zacapa</a><a class="btnosc" href="/${EMP.vitra.ruta}/">Vitra House</a><a class="btnosc" href="/${CFG.farmacias.ruta}/">${esc(CFG.farmacias.nombre)}</a><a class="btnosc" href="${esc(AS_URL)}"${externo(AS_URL)}>${esc(CFG.allsupplier.nombre)}</a></div>
  ${redes.length ? `<p class="sub" style="margin-top:20px">Síganos en ${redes.map(([n, u]) => `<a href="${esc(u)}" rel="noopener" target="_blank"><u>${n}</u></a>`).join(" · ")}.</p>` : ""}
</div></section>` + pie();
}

// ───────── páginas ─────────
function paginaInicio(prods) {
  const dest = [];
  for (const k of ["zacapa", "vitra"]) dest.push(...prods.filter((p) => p.emp.clave === k).slice(0, 4));
  const tarjetasEmp = [
    ...Object.values(EMP).map((e) => `<a class="emp" style="--c:${e.color}" href="/${e.ruta}/"><img class="foto" src="${e.portada}" alt="${esc(e.portada_alt || "Trabajo de " + e.nombre)}" width="400" height="300" loading="lazy"${e.portada_pos ? ` style="object-position:${esc(e.portada_pos)}"` : ""}><div class="t"><h3>${esc(e.nombre)}</h3><p>${esc(e.lema)}.</p><span class="ver">Ver catálogo</span></div></a>`),
    `<a class="emp" style="--c:${CFG.farmacias.color}" href="/${CFG.farmacias.ruta}/">${CFG.farmacias.logo ? `<img class="foto logo" src="${CFG.farmacias.logo}" alt="${esc(CFG.farmacias.nombre)}" width="400" height="300" loading="lazy">` : '<div class="cruz" aria-hidden="true">✚</div>'}<div class="t"><h3>${esc(CFG.farmacias.nombre)}</h3><p>${esc(CFG.farmacias.descripcion)}</p><span class="ver">Ver sucursales</span></div></a>`,
    `<a class="emp" style="--c:${CFG.allsupplier.color}" href="${esc(AS_URL)}"${externo(AS_URL)}><img class="foto logo" src="${CFG.allsupplier.logo}" alt="${esc(CFG.allsupplier.nombre)}" width="400" height="300" loading="lazy"><div class="t"><h3>${esc(CFG.allsupplier.nombre)}</h3><p>${esc(CFG.allsupplier.descripcion)}</p><span class="ver">${AS_PROPIA ? "Ver productos" : "Ir a la tienda en línea ↗"}</span></div></a>`,
  ].join("");
  const desc = `Catálogo oficial de Muebles Zacapa y Vitra House: muebles a la medida, ventanas y puertas de PVC y vidrio en Honduras. Cotice por WhatsApp.`;
  return cabeza({ titulo: `Muebles Zacapa y Vitra House · Catálogo oficial · ${CFG.grupo.nombre}`, desc: recortar(desc, 158), ruta: "/",
      schema: [orgGrupo(), { "@context": "https://schema.org", "@type": "WebSite", name: CFG.grupo.nombre, url: DOM + "/", inLanguage: "es-HN", publisher: { "@id": DOM + "/#grupo" } }] }) +
    encabezado("") + `
<section class="hero"><div class="wrap">
  <div>
    <div class="kicker">${esc(CFG.grupo.nombre)}</div>
    <h1>Muebles y ventanas <em>a la medida</em> para su hogar y su negocio.</h1>
    <p>Catálogo oficial de <b>Muebles Zacapa</b> y <b>Vitra House</b>, empresas del grupo ${esc(CFG.grupo.nombre)}. Elija sus productos y pida su cotización por WhatsApp.</p>
    <div class="acciones"><a class="cta" href="/${EMP.zacapa.ruta}/">Ver muebles</a><a class="cta" href="/${EMP.vitra.ruta}/">Ver ventanas y vidrio</a><a class="btn2" href="${waLink(CFG.grupo.whatsapp, "Hola, quisiera información.")}" rel="noopener">Hablar por WhatsApp</a></div>
  </div>
  <div class="mosaico">
    <img class="m1" src="${EMP.zacapa.portada_hero || "/recursos/img/portada-m11.jpg"}" alt="Trabajo de ${esc(EMP.zacapa.nombre)}" width="480" height="600" fetchpriority="high">
    <img class="m2" src="${EMP.vitra.portada_hero || "/recursos/img/portada-v3.jpg"}" alt="Trabajo de ${esc(EMP.vitra.nombre)}" width="360" height="600">
    <img class="m3" src="${EMP.zacapa.portada || "/recursos/img/portada-m22.jpg"}" alt="Mueble de ${esc(EMP.zacapa.nombre)}" width="360" height="300" loading="lazy">
    <div class="sello"><picture><source srcset="/recursos/img/logo-tinoco.webp" type="image/webp"><img src="/recursos/img/logo-tinoco.jpg" alt="Logo de ${esc(CFG.grupo.razon_social)}" width="150" height="100"></picture><span>Trabajos reales<br>hechos en Honduras</span></div>
  </div>
</div></section>
<div class="wrap"><h2 class="oculto">Nuestras empresas</h2><div class="empresas" id="empresas">${tarjetasEmp}</div></div>
${franjaConfianza(true)}
<section><div class="wrap">
  <div class="kicker osc">Catálogo</div><h2>Trabajos y productos</h2>
  <p class="sub">Muebles y ventanas fabricados a la medida. Agregue lo que le interesa a su cotización y envíela por WhatsApp en un solo mensaje.</p>
  <div class="grid">${dest.map((p) => tarjeta(p, true)).join("")}</div>
  <a class="vertodo" href="/${EMP.zacapa.ruta}/">Ver todos los muebles →</a> &nbsp; <a class="vertodo" href="/${EMP.vitra.ruta}/">Ver ventanas y vidrio →</a>
</div></section>
${seccionResenas(3)}
${seccionPasos()}
` + pie();
}

function seccionPasos() {
  return `<section class="pasos"><div class="wrap">
  <h2 style="margin-bottom:26px">Cotizar muebles y ventanas es fácil</h2>
  <div class="g">
    <div class="paso"><b>1</b><h3>Elija</h3><p>Toque «Agregar a cotización» en los productos que le gustan.</p></div>
    <div class="paso"><b>2</b><h3>Cuéntenos</h3><p>Escriba su nombre, su ubicación y las medidas aproximadas.</p></div>
    <div class="paso"><b>3</b><h3>Reciba su precio</h3><p>Su solicitud llega por WhatsApp y le respondemos con la cotización formal.</p></div>
  </div>
</div></section>`;
}

function consultaMapa(s, negocio = CFG.farmacias.nombre) { return s.coordenadas || [negocio, s.direccion, s.ciudad, s.departamento, "Honduras"].filter(Boolean).join(", "); }
// Tarjeta de un local: dirección, horario, botones Cómo llegar / Waze / WhatsApp y mapa (se carga al llegar a él).
function tarjetaLocal(s, negocio, wa, conMapa, titulo) {
  const q = consultaMapa(s, negocio);
  const ir = s.mapa || "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  const waze = s.coordenadas ? "https://waze.com/ul?ll=" + encodeURIComponent(s.coordenadas) + "&navigate=yes" : "https://waze.com/ul?q=" + encodeURIComponent(q) + "&navigate=yes";
  const lugar = [s.direccion, s.ciudad, s.departamento].filter(Boolean).join(", ");
  return `<div class="suc"><div class="info">
      <h3>${esc(titulo || s.ciudad)}</h3><p>${esc(lugar)}</p>${s.referencia ? `<p>${esc(s.referencia)}</p>` : ""}
      ${s.horario ? `<p>🕒 ${esc(s.horario)}</p>` : ""}${s.telefono ? `<p>☎ <a href="tel:${esc(s.telefono.replace(/[^\d+]/g, ""))}">${esc(s.telefono)}</a></p>` : ""}
      <div class="bt"><a class="g" href="${esc(ir)}" rel="noopener">📍 Cómo llegar</a><a class="wz" href="${esc(waze)}" rel="noopener">Waze</a>${wa ? `<a href="${waLink(wa, "Hola, quisiera consultar en " + negocio + (s.ciudad ? " de " + s.ciudad : "") + ".")}" rel="noopener">WhatsApp</a>` : ""}</div></div>
      ${conMapa ? `<div class="mapa" data-src="https://www.google.com/maps?q=${encodeURIComponent(q)}&amp;z=16&amp;output=embed" data-titulo="Mapa de ${esc(s.nombre || negocio)}"><span class="ph">Cargando mapa…</span></div>` : ""}</div>`;
}
// Afiche o promoción de la empresa (opcional, "promo" en sitio.json).
function seccionPromo(e) {
  const p = e.promo;
  if (!p || !p.img) return "";
  const wa = e.whatsapp || CFG.grupo.whatsapp;
  const lista = (t, cls) => t?.length ? `<ul class="${cls}">${t.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  return `<section class="promo" style="--c:${e.color}"><div class="wrap">
  <button type="button" class="afiche" data-zoom="${esc(JSON.stringify([p.img]))}" aria-label="Ampliar afiche de ${esc(e.nombre)}"><picture>${p.img_webp ? `<source srcset="${esc(p.img_webp)}" type="image/webp">` : ""}<img src="${esc(p.img)}" alt="${esc(p.alt || "Afiche de " + e.nombre)}" width="1000" height="1000" fetchpriority="high"></picture></button>
  <div class="txt">
    ${p.kicker ? `<div class="kicker osc">${esc(p.kicker)}</div>` : ""}<h2>${esc(p.titulo || e.lema)}</h2>
    ${p.texto ? `<p class="sub">${esc(p.texto)}</p>` : ""}
    ${lista(p.beneficios, "benef")}${lista(p.tipos, "tipos")}
    <div class="acciones"><a class="cta wa" href="${waLink(wa, "Hola, quisiera cotizar ventanas o puertas con " + e.nombre + ".")}" rel="noopener">Cotizar por WhatsApp</a><a class="btn2 osc" href="#gridProd">Ver trabajos</a></div>
    ${p.zona ? `<p class="zona">📍 ${esc(p.zona)}</p>` : ""}
  </div>
</div></section>`;
}
function seccionUbicacion(e) {
  const u = e.ubicacion;
  if (!u) return "";
  return `<section class="farm ubic" id="ubicacion" style="--c:${e.color}"><div class="wrap">
  <div class="kicker">Ubicación</div><h2>Visítenos</h2>
  <p class="sub">Toque «Cómo llegar» y Google Maps o Waze le marcan la ruta.</p>
  <div class="sucs uno">${tarjetaLocal(u, e.nombre, e.whatsapp || CFG.grupo.whatsapp, true, u.titulo || e.nombre)}</div>
</div></section>`;
}
function seccionFarmacias(completa) {
  const F = CFG.farmacias;
  const sucs = F.sucursales.map((s) => tarjetaLocal(s, F.nombre, s.whatsapp || F.whatsapp, completa)).join("");
  return `<section class="farm" id="farmacias"><div class="wrap">
  <div class="kicker">${completa ? "Sucursales" : "Farmacias"}</div><h2>${completa ? "Nuestras sucursales" : esc(F.nombre)}</h2>
  <p class="sub">${completa ? "" : esc(F.descripcion) + " "}${F.sucursales.length} sucursales en Copán. Toque «Cómo llegar» y Google Maps o Waze le marcan la ruta.</p>
  ${completa ? `<ul class="srv">${F.servicios.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  <div class="sucs">${sucs}</div>
  ${completa ? "" : `<a class="vertodo" href="/${F.ruta}/">Ver sucursales y mapas →</a>`}
</div></section>`;
}

function paginaEmpresa(e, prods) {
  const cats = [...new Set(prods.map((p) => p.cat))];
  const ruta = `/${e.ruta}/`;
  const titulo = `${e.nombre} · ${e.lema} en Honduras`;
  const desc = recortar(`${e.descripcion} Vea ${prods.length} trabajos y pida su cotización por WhatsApp.`, 158);
  return cabeza({ titulo, desc, ruta, img: e.promo?.img || prods[0]?.fotos[0],
      schema: [{ "@context": "https://schema.org", "@type": e.ubicacion ? e.tipo_schema || "LocalBusiness" : "Organization", name: e.nombre, url: DOM + ruta, logo: DOM + e.logo, ...(e.ubicacion ? { image: DOM + e.logo } : {}), description: e.descripcion, telephone: "+" + (e.whatsapp || CFG.grupo.whatsapp), parentOrganization: { "@id": DOM + "/#grupo" },
        ...(e.ubicacion ? { address: { "@type": "PostalAddress", ...(e.ubicacion.direccion ? { streetAddress: e.ubicacion.direccion } : {}), addressLocality: e.ubicacion.ciudad, addressRegion: e.ubicacion.departamento, addressCountry: "HN" },
          ...(e.ubicacion.coordenadas ? { geo: { "@type": "GeoCoordinates", latitude: +e.ubicacion.coordenadas.split(",")[0], longitude: +e.ubicacion.coordenadas.split(",")[1] } } : {}),
          ...(e.ubicacion.mapa ? { hasMap: e.ubicacion.mapa } : {}) } : {}) },
        migas([["Inicio", "/"], [e.nombre, ruta]])] }) +
    encabezado(e.clave) + `
<div class="cab" style="background:linear-gradient(120deg,${e.color},#0b2545 85%)"><div class="wrap">
  <img class="lg" src="${e.logo}" alt="Logo de ${esc(e.nombre)}" width="96" height="96">
  <div>${migasHtml([["Inicio", "/"], [e.nombre, ruta]])}<h1>${esc(e.nombre)}</h1><p>${esc(e.descripcion)}</p></div>
</div></div>
${seccionPromo(e)}
<section><div class="wrap">
  <h2 class="oculto">Catálogo de ${esc(e.nombre)}</h2>
  <div class="chips" data-filtros="#gridProd" role="group" aria-label="Filtrar por categoría">
    <button type="button" class="chip" data-filtro="*" aria-pressed="true">Todo (${prods.length})</button>
    ${cats.map((c) => `<button type="button" class="chip" data-filtro="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join("")}
  </div>
  <div class="grid" id="gridProd">${prods.map((p) => tarjeta(p, false)).join("")}</div>
</div></section>
${seccionUbicacion(e)}
${seccionPasos()}` + pie(e.whatsapp, `Hola, quisiera información de ${e.nombre}.`);
}

function paginaProducto(p, hermanos) {
  const e = p.emp;
  const rel = hermanos.filter((x) => x !== p && x.cat === p.cat).concat(hermanos.filter((x) => x !== p && x.cat !== p.cat)).slice(0, 4);
  const datos = [["Categoría", p.cat], ["Disponibilidad", p.disp], p.precio && ["Precio", precioTxt(p)], p.medida && ["Medidas", p.medida], p.material && ["Material", p.material], p.color && ["Color", p.color]].filter(Boolean);
  const desc = recortar(p.descr || `${p.titulo}: ${p.cat.toLowerCase()} de ${e.nombre}, fabricado a la medida en Honduras. ${p.disp}. Pida su cotización por WhatsApp.`, 158);
  const L = [["Inicio", "/"], [e.nombre, `/${e.ruta}/`], [p.titulo, p.url]];
  const consulta = `Hola, me interesa «${p.titulo}» de ${e.nombre}. ¿Me pueden dar precio? ${DOM}${p.url}`;
  return cabeza({ titulo: `${p.titulo} · ${e.nombre}`, desc, ruta: p.url, img: p.fotos[0], schema: [migas(L)] }) +
    encabezado(e.clave) + `
<div class="wrap">${migasHtml(L, true)}
<div class="prod">
  <div class="galeria">
    <button type="button" class="grande" data-zoom='${esc(JSON.stringify(p.fotos))}' data-i="0" aria-label="Ampliar foto de ${esc(p.titulo)}"><span class="fondo" aria-hidden="true" style="background-image:url('${esc(p.fotos[0])}')"></span><img src="${esc(p.fotos[0])}" alt="${esc(p.titulo)} — ${esc(e.nombre)}" width="900" height="675" fetchpriority="high"><span class="lupa" aria-hidden="true">🔍 Toque para ampliar</span></button>
    ${p.fotos.length > 1 ? `<div class="miniaturas">${p.fotos.map((f, i) => `<button type="button" data-src="${esc(f)}" data-alt="${esc(p.titulo)} — foto ${i + 1}" aria-label="Ver foto ${i + 1}" aria-current="${i === 0}"><img src="${esc(f)}" alt="" loading="lazy" width="78" height="62"></button>`).join("")}</div>` : ""}
  </div>
  <div class="ficha">
    <div class="kicker osc">${esc(e.nombre)}</div>
    <h1>${esc(p.titulo)}</h1>
    ${disponibilidad(p.disp)}
    <ul class="datos">${datos.map(([a, b]) => `<li><span>${a}</span><b>${esc(b)}</b></li>`).join("")}</ul>
    ${p.precio && e.precio_desde ? '<p class="nota">El precio final depende de las medidas, el material y el acabado que elija.</p>' : ""}
    ${p.descr ? `<p class="desc">${esc(p.descr)}</p>` : `<p class="desc">Fabricado a la medida por ${esc(e.nombre)}. Las medidas, el acabado y el precio se ajustan a su espacio: pida su cotización sin compromiso.</p>`}
    <div class="botones">${botonAgregar(p, "btnosc", "＋ Agregar a mi cotización")}<a class="btnwa" href="${waLink(e.whatsapp || CFG.grupo.whatsapp, consulta)}" rel="noopener">${ICO_WA}Preguntar por WhatsApp</a></div>
  </div>
</div></div>
${rel.length ? `<section style="padding-top:0"><div class="wrap"><h2>También le puede interesar</h2><div class="grid" style="margin-top:18px">${rel.map((x) => tarjeta(x, false)).join("")}</div></div></section>` : ""}` +
    pie(e.whatsapp, consulta);
}

function paginaFarmacias() {
  const F = CFG.farmacias, ruta = `/${F.ruta}/`;
  const sch = F.sucursales.map((s) => ({
    "@context": "https://schema.org", "@type": "Pharmacy", name: s.nombre, url: DOM + ruta, image: DOM + (F.logo || "/recursos/img/compartir.jpg"),
    address: { "@type": "PostalAddress", streetAddress: s.direccion, addressLocality: s.ciudad, addressRegion: s.departamento, addressCountry: "HN" },
    ...(s.telefono ? { telephone: s.telefono } : {}),
    ...(s.coordenadas ? { geo: { "@type": "GeoCoordinates", latitude: +s.coordenadas.split(",")[0], longitude: +s.coordenadas.split(",")[1] } } : {}),
    ...(s.mapa ? { hasMap: s.mapa } : {}),
    parentOrganization: { "@id": DOM + "/#grupo" },
  }));
  const desc = recortar(`${F.nombre}: farmacias en ${F.sucursales.map((s) => s.ciudad).join(" y ")}, Copán. Direcciones, cómo llegar y consultas por WhatsApp.`, 158);
  return cabeza({ titulo: `${F.nombre} · Farmacias en ${F.sucursales.map((s) => s.ciudad).join(" y ")}, Copán`, desc, ruta, img: F.logo || undefined, schema: [...sch, migas([["Inicio", "/"], [F.nombre, ruta]])] }) +
    encabezado("farmacias") + `
${F.banner ? `<div class="banner"><img src="${F.banner}" alt="${esc(F.nombre)} — ${esc(F.lema || "")}" width="1536" height="423" fetchpriority="high"></div>` : ""}
<div class="cab" style="background:linear-gradient(120deg,#1d6b35,#0b2545 85%)"><div class="wrap">
  ${F.banner ? "" : F.logo ? `<img class="lg" src="${F.logo}" alt="Logo de ${esc(F.nombre)}" width="96" height="96">` : '<div class="lg" aria-hidden="true" style="width:96px;height:96px;border-radius:18px;background:#fff;color:#0f8a5f;display:grid;place-items:center;font-size:56px;flex:none">✚</div>'}
  <div>${migasHtml([["Inicio", "/"], [F.nombre, ruta]])}<h1>${esc(F.nombre)}</h1><p>${F.lema ? "<b>" + esc(F.lema) + ".</b> " : ""}${esc(F.descripcion)}</p></div>
</div></div>
${seccionFarmacias(true)}` + pie(F.whatsapp || CFG.grupo.whatsapp, `Hola, quisiera consultar en ${F.nombre}.`);
}

function paginaCotizacion() {
  return cabeza({ titulo: `Mi cotización · ${CFG.grupo.nombre}`, desc: "Revise los productos elegidos y envíe su solicitud de cotización por WhatsApp.", ruta: "/cotizacion/", noindex: true }) +
    encabezado("") + `
<div class="wrap">${migasHtml([["Inicio", "/"], ["Mi cotización", "/cotizacion/"]], true)}
<h1 style="font-size:clamp(28px,3.6vw,40px);margin:12px 0 0">Mi cotización</h1>
<div class="cot">
  <div><div class="lista" id="cotLista"></div></div>
  <form class="form" id="cotForm" novalidate>
    <label for="cotEmpresa">¿A qué empresa?</label>
    <select id="cotEmpresa">${Object.values(EMP).map((e) => `<option value="${esc(e.marca_bd)}">${esc(e.nombre)}</option>`).join("")}</select>
    <label for="cotNombre">Su nombre *</label><input id="cotNombre" autocomplete="name" maxlength="120" required>
    <label for="cotTel">Teléfono</label><input id="cotTel" type="tel" autocomplete="tel" maxlength="40">
    <label for="cotUbi">Ciudad o colonia</label><input id="cotUbi" autocomplete="address-level2" maxlength="200">
    <label for="cotDet">Medidas y detalles</label><textarea id="cotDet" maxlength="2000" placeholder="Ej.: cocina de 3 m de largo, color nogal…"></textarea>
    <button class="btnwa" type="submit" style="width:100%;justify-content:center;margin-top:16px;border:0;cursor:pointer">${ICO_WA}Enviar por WhatsApp</button>
    <p class="aviso" id="cotAviso">Se abrirá WhatsApp con su solicitud lista para enviar.</p>
  </form>
</div></div>` + pie();
}

function pagina404() {
  return cabeza({ titulo: `Página no encontrada · ${CFG.grupo.nombre}`, desc: "La página que busca no existe o cambió de dirección.", ruta: "/404.html", noindex: true }) +
    encabezado("") + `
<section><div class="wrap" style="text-align:center;max-width:640px">
  <h1>No encontramos esa página</h1>
  <p class="sub" style="margin:0 auto 24px">Puede que el producto haya cambiado de nombre. Busque en nuestros catálogos:</p>
  <div class="acciones" style="justify-content:center"><a class="cta" href="/${EMP.zacapa.ruta}/">Muebles Zacapa</a><a class="cta" href="/${EMP.vitra.ruta}/">Vitra House</a><a class="cta" href="/">Inicio</a></div>
</div></section>` + pie();
}

// ───────── escritura con fecha de cambio real ─────────
const antes = fs.existsSync(MANIFIESTO) ? JSON.parse(fs.readFileSync(MANIFIESTO, "utf8")) : { archivos: {}, paginas: {} };
const paginas = {};
function escribir(rel, contenido) {
  const abs = path.join(RAIZ, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (!fs.existsSync(abs) || fs.readFileSync(abs, "utf8") !== contenido) fs.writeFileSync(abs, contenido);
  generados.add(rel);
}
function pagina(ruta, html, indexable = true) {
  const rel = ruta === "/404.html" ? "404.html" : path.join(ruta.replace(/^\//, ""), "index.html");
  escribir(rel, html);
  if (indexable) {
    const h = hash(html.replace(/© \d{4}/, ""));
    const previo = antes.paginas[ruta];
    paginas[ruta] = { hash: h, lastmod: previo && previo.hash === h ? previo.lastmod : HOY };
  }
}

async function main() {
  const filas = await cargarProductos();
  const prods = normalizar(filas);
  if (!prods.length) throw new Error("No se encontraron productos; no se publica nada para no dejar el sitio vacío.");

  for (const f of ["estilos.css", "app.js"]) {
    const src = fs.readFileSync(path.join(GEN, "plantilla", f), "utf8");
    escribir("recursos/" + f, src);
    if (f === "estilos.css") CSS_V = hash(src); else JS_V = hash(src);
  }

  pagina("/", paginaInicio(prods));
  for (const e of Object.values(EMP)) {
    const lp = prods.filter((p) => p.emp.marca_bd === e.marca_bd);
    pagina(`/${e.ruta}/`, paginaEmpresa(porMarca[e.marca_bd], lp));
    for (const p of lp) pagina(p.url, paginaProducto(p, lp));
  }
  pagina(`/${CFG.farmacias.ruta}/`, paginaFarmacias());
  pagina("/nosotros/", paginaNosotros());
  if (AS_PROPIA) pagina(AS_URL, paginaAllSupplier(await cargarAllSupplier()));
  pagina("/cotizacion/", paginaCotizacion(), false);
  pagina("/404.html", pagina404(), false);

  const urls = Object.entries(paginas).sort(([a], [b]) => (a === "/" ? -1 : b === "/" ? 1 : a.localeCompare(b)));
  escribir("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `  <url><loc>${DOM}${u}</loc><lastmod>${d.lastmod}</lastmod></url>`).join("\n")}\n</urlset>\n`);
  escribir("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${DOM}/sitemap.xml\n`);
  escribir("CNAME", DOM.replace(/^https?:\/\//, "") + "\n");

  // Borra páginas viejas (por ejemplo, de un producto que cambió de nombre o se eliminó)
  for (const rel of Object.keys(antes.archivos || {})) {
    if (!generados.has(rel) && fs.existsSync(path.join(RAIZ, rel))) {
      fs.unlinkSync(path.join(RAIZ, rel));
      let d = path.dirname(path.join(RAIZ, rel));
      while (d.startsWith(RAIZ) && d !== RAIZ && fs.readdirSync(d).length === 0) { fs.rmdirSync(d); d = path.dirname(d); }
    }
  }
  fs.writeFileSync(MANIFIESTO, JSON.stringify({ archivos: Object.fromEntries([...generados].sort().map((r) => [r, 1])), paginas }, null, 1) + "\n");
  console.log(`Listo: ${prods.length} productos, ${Object.keys(paginas).length} páginas en el mapa del sitio.`);
}

main().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
