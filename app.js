/* inversionestinoco.com · lista de cotización, filtros, galería y mapas */
(function () {
  "use strict";
  var S = window.SITIO || {};
  var CLAVE = "tinoco.cotizacion.v1";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function leer() { try { var v = JSON.parse(localStorage.getItem(CLAVE) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function guardar(l) { try { localStorage.setItem(CLAVE, JSON.stringify(l.slice(0, 60))); } catch (e) {} pintarConteo(); }
  function pintarConteo() {
    var n = leer().reduce(function (s, x) { return s + (x.cant || 1); }, 0);
    $$("[data-cot-n]").forEach(function (e) { e.textContent = n; });
    $$(".flota .lc").forEach(function (e) { e.classList.toggle("si", n > 0); });
    $$("[data-add]").forEach(function (b) {
      var esta = leer().some(function (x) { return x.id === b.dataset.id; });
      b.setAttribute("aria-pressed", esta ? "true" : "false");
      if (b.dataset.txt) b.textContent = esta ? "✓ En su cotización" : b.dataset.txt;
      else b.innerHTML = esta ? '<span class="lg">✓ En su cotización</span><span class="ct">✓ Agregado</span>' : '<span class="lg">＋ Agregar a cotización</span><span class="ct">＋ Cotizar</span>';
    });
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-add]");
    if (b) {
      var l = leer(), i = l.findIndex(function (x) { return x.id === b.dataset.id; });
      if (i >= 0) l.splice(i, 1);
      else l.push({ id: b.dataset.id, empresa: b.dataset.empresa, titulo: b.dataset.titulo, cat: b.dataset.cat, img: b.dataset.img, url: b.dataset.url, cant: 1 });
      guardar(l);
      return;
    }
    var f = e.target.closest("[data-filtro]");
    if (f) {
      var c = f.dataset.filtro, cont = f.closest("[data-filtros]");
      $$("[data-filtro]", cont).forEach(function (x) { x.setAttribute("aria-pressed", x === f ? "true" : "false"); });
      $$("[data-cat]", $(cont.dataset.filtros)).forEach(function (card) { card.hidden = !(c === "*" || card.dataset.cat === c); });
      return;
    }
    var m = e.target.closest(".miniaturas button");
    if (m) {
      var g = $(".galeria .grande img");
      g.src = m.dataset.src; g.alt = m.dataset.alt || g.alt;
      $(".galeria .grande").dataset.i = $$(".miniaturas button").indexOf(m);
      $$(".miniaturas button").forEach(function (x) { x.setAttribute("aria-current", x === m ? "true" : "false"); });
    }
  });

  /* Visor de fotos: tocar una foto la abre en grande; tocarla otra vez la amplía */
  var visor = null, vFotos = [], vI = 0, vVolver = null;
  function armarVisor() {
    visor = document.createElement("div");
    visor.className = "visor"; visor.setAttribute("role", "dialog"); visor.setAttribute("aria-modal", "true"); visor.setAttribute("aria-label", "Foto ampliada");
    visor.innerHTML = '<div class="barra"><span class="cont"></span><button type="button" class="cerrar" aria-label="Cerrar">✕</button></div>' +
      '<div class="lienzo"><button type="button" class="nav ant" aria-label="Foto anterior">‹</button><img alt=""><button type="button" class="nav sig" aria-label="Foto siguiente">›</button></div>' +
      '<div class="ayuda">Toque la foto para acercar · Deslice para ver más</div>';
    document.body.appendChild(visor);
    var img = $("img", visor), lienzo = $(".lienzo", visor);
    $(".cerrar", visor).onclick = cerrarVisor;
    $(".ant", visor).onclick = function (e) { e.stopPropagation(); mover(-1); };
    $(".sig", visor).onclick = function (e) { e.stopPropagation(); mover(1); };
    img.addEventListener("click", function (e) {
      if (visor.classList.contains("zoom")) { visor.classList.remove("zoom"); img.style.width = ""; return; }
      var r = img.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      var ancho = Math.max(img.naturalWidth, r.width * 2.5);
      visor.classList.add("zoom"); img.style.width = ancho + "px";
      requestAnimationFrame(function () { lienzo.scrollLeft = ancho * fx - lienzo.clientWidth / 2; lienzo.scrollTop = img.offsetHeight * fy - lienzo.clientHeight / 2; });
    });
    lienzo.addEventListener("click", function (e) { if (e.target === lienzo) cerrarVisor(); });
    var x0 = null;
    lienzo.addEventListener("touchstart", function (e) { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    lienzo.addEventListener("touchend", function (e) {
      if (x0 == null || visor.classList.contains("zoom")) return;
      var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1); x0 = null;
    });
    document.addEventListener("keydown", function (e) {
      if (!visor.classList.contains("abierto")) return;
      if (e.key === "Escape") cerrarVisor(); else if (e.key === "ArrowRight") mover(1); else if (e.key === "ArrowLeft") mover(-1);
    });
  }
  function mostrar() {
    var img = $("img", visor); visor.classList.remove("zoom"); img.style.width = "";
    img.src = vFotos[vI]; img.alt = "Foto " + (vI + 1) + " de " + vFotos.length;
    $(".cont", visor).textContent = vFotos.length > 1 ? (vI + 1) + " / " + vFotos.length : "";
    visor.classList.toggle("una", vFotos.length < 2);
  }
  function mover(d) { if (vFotos.length < 2) return; vI = (vI + d + vFotos.length) % vFotos.length; mostrar(); }
  function abrirVisor(fotos, i, desde) {
    if (!visor) armarVisor();
    vFotos = fotos; vI = i || 0; vVolver = desde; mostrar();
    visor.classList.add("abierto"); document.documentElement.style.overflow = "hidden";
    $(".cerrar", visor).focus();
  }
  function cerrarVisor() {
    visor.classList.remove("abierto", "zoom"); document.documentElement.style.overflow = "";
    if (vVolver) vVolver.focus();
  }
  document.addEventListener("click", function (e) {
    var z = e.target.closest("[data-zoom]");
    if (!z) return;
    var f; try { f = JSON.parse(z.dataset.zoom); } catch (err) { return; }
    abrirVisor(f, +z.dataset.i || 0, z);
  });

  /* Mapas: se cargan al acercarse, para que la página abra rápido */
  var mapas = $$(".mapa[data-src]");
  function cargarMapa(m) {
    if (m.querySelector("iframe")) return;
    var f = document.createElement("iframe");
    f.src = m.dataset.src; f.title = m.dataset.titulo || "Mapa"; f.loading = "lazy";
    f.referrerPolicy = "no-referrer-when-downgrade"; f.allowFullscreen = true;
    m.appendChild(f);
  }
  if (mapas.length) {
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { cargarMapa(x.target); io.unobserve(x.target); } }); }, { rootMargin: "300px" });
      mapas.forEach(function (m) { io.observe(m); });
    } else mapas.forEach(cargarMapa);
  }

  /* Página de cotización */
  var lista = $("#cotLista");
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pintarLista() {
    var l = leer();
    if (!l.length) {
      lista.innerHTML = '<div class="vacio"><p><b>Su lista está vacía.</b></p><p>Agregue productos desde el catálogo de <a href="/muebles-zacapa/"><u>Muebles Zacapa</u></a> o <a href="/vitra-house/"><u>Vitra House</u></a>, o escriba su pedido en el formulario.</p></div>';
    } else {
      lista.innerHTML = l.map(function (x, i) {
        return '<div class="item"><img src="' + esc(x.img) + '" alt="" loading="lazy" width="84" height="68">' +
          '<div><h3><a href="' + esc(x.url) + '">' + esc(x.titulo) + '</a></h3><small>' + esc(x.empresa === "VitraHouse" ? "Vitra House" : x.empresa) + " · " + esc(x.cat) + '</small><br><button class="quitar" data-quitar="' + i + '">Quitar</button></div>' +
          '<div class="cant"><button aria-label="Menos" data-menos="' + i + '">−</button><output>' + (x.cant || 1) + '</output><button aria-label="Más" data-mas="' + i + '">+</button></div></div>';
      }).join("");
    }
    var sel = $("#cotEmpresa"), hay = {};
    l.forEach(function (x) { hay[x.empresa] = 1; });
    if (sel && Object.keys(hay).length === 1) sel.value = Object.keys(hay)[0];
  }
  if (lista) {
    pintarLista();
    lista.addEventListener("click", function (e) {
      var l = leer(), t = e.target, i;
      if (t.dataset.quitar != null) { l.splice(+t.dataset.quitar, 1); }
      else if (t.dataset.mas != null) { i = +t.dataset.mas; l[i].cant = Math.min(99, (l[i].cant || 1) + 1); }
      else if (t.dataset.menos != null) { i = +t.dataset.menos; l[i].cant = Math.max(1, (l[i].cant || 1) - 1); }
      else return;
      guardar(l); pintarLista();
    });
    $("#cotForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var av = $("#cotAviso"), emp = $("#cotEmpresa").value, nom = $("#cotNombre").value.trim();
      var tel = $("#cotTel").value.trim(), ubi = $("#cotUbi").value.trim(), det = $("#cotDet").value.trim();
      av.className = "aviso";
      if (!nom) { av.className = "aviso err"; av.textContent = "Escriba su nombre para enviar la solicitud."; $("#cotNombre").focus(); return; }
      var todos = leer(), elegidos = todos.filter(function (x) { return x.empresa === emp; });
      if (todos.length && !elegidos.length && !det) { av.className = "aviso err"; av.textContent = "Los productos de su lista son de la otra empresa. Cambie la empresa o escriba qué necesita."; return; }
      var nombreEmp = emp === "VitraHouse" ? "Vitra House" : emp;
      var t = ["Hola, deseo una cotización de " + nombreEmp + ".", "Nombre: " + nom];
      if (tel) t.push("Teléfono: " + tel);
      if (ubi) t.push("Ubicación: " + ubi);
      if (elegidos.length) { t.push("", "Productos:"); elegidos.forEach(function (x, k) { t.push((k + 1) + ". " + x.titulo + " (" + x.cat + ") — cantidad: " + (x.cant || 1)); }); }
      if (det) t.push("", "Medidas y detalles: " + det);
      t.push("", "Enviado desde " + (S.dominio || location.origin).replace(/^https?:\/\//, ""));
      try {
        if (S.sb && S.sb.url) fetch(S.sb.url + "/rest/v1/catalogo_solicitudes", {
          method: "POST", keepalive: true,
          headers: { apikey: S.sb.key, Authorization: "Bearer " + S.sb.key, "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ empresa: emp, cliente: nom.slice(0, 120), telefono: tel.slice(0, 40), ubicacion: ubi.slice(0, 200), detalles: det.slice(0, 2000),
            productos: elegidos.slice(0, 60).map(function (x) { return { id: x.id, title: String(x.titulo).slice(0, 200), category: String(x.cat || "").slice(0, 120), qty: x.cant || 1 }; }) })
        }).catch(function () {});
      } catch (err) {}
      var url = "https://wa.me/" + ((S.wa || {})[emp] || S.waGrupo) + "?text=" + encodeURIComponent(t.join("\n"));
      av.textContent = "Abriendo WhatsApp… Presione Enviar en WhatsApp para completar su solicitud.";
      var w = null; try { w = window.open(url, "_blank"); if (w) w.opener = null; } catch (err) { w = null; }
      if (!w) location.href = url;
    });
  }
  pintarConteo();
  window.addEventListener("storage", pintarConteo);
})();
