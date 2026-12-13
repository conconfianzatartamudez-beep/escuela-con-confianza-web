// Juego de mesa de Habla Libre.
// Las cartas y los textos vienen de /data/juego/verdad-o-reto.json, que se edita
// desde /juego/editar/. La mesa (nombres, filtros, cartas ya usadas) se guarda solo
// en el celular de quien abre el juego, así que cada mesa juega por su cuenta y el
// juego sigue funcionando aunque se caiga el internet del local.
(function () {
  "use strict";

  // El juego se publica en hablalibre-juego.pages.dev, pero las cartas, los textos y
  // el logo siguen en la web de la Escuela, donde los guarda el editor. JUEGO_ORIGEN
  // (definido en el index.html de Cloudflare Pages) dice de dónde traerlos.
  const ORIGEN = String(window.JUEGO_ORIGEN || "").replace(/\/$/, "");
  const URL_CONTENIDO = ORIGEN + "/data/juego/verdad-o-reto.json";
  const CLAVE_CONTENIDO = "juego-hl-contenido";
  const CLAVE_ESTADO = "juego-hl-mesa";

  // Por si el archivo de contenido llega sin algún texto.
  const TEXTOS_BASE = {
    organiza: "Habla Libre",
    titulo: "Verdad o reto",
    descripcion: "",
    botonEmpezar: "Empezar en mi mesa",
    tituloNombres: "Nombres de la mesa",
    ayudaNombres: "",
    tituloAcuerdos: "Acuerdos de la mesa",
    ayudaAcuerdos: "",
    acuerdos: [],
    modoVerdadReto: "Verdad o reto",
    ayudaVerdadReto: "",
    modoProbable: "¿Quién es más probable?",
    ayudaProbable: "",
    modoTema: "Tema relámpago",
    ayudaTema: "",
    leToca: "Le toca a {nombre}",
    ayudaEleccion: "{nombre}, ¿qué eliges?",
    ayudaTurnoTema: "{nombre}, cuando quieras, miren el tema y empiecen el tiempo.",
    botonVerdad: "Verdad",
    botonReto: "Reto",
    botonPaso: "Paso esta vez",
    tituloPreguntaMesa: "La mesa pregunta",
    textoPreguntaMesa: "Cualquiera de la mesa puede hacerle una pregunta a {nombre}.",
    pie: "",
  };

  const $ = (selector) => document.querySelector(selector);

  let contenido = null;
  let estado = estadoInicial();
  let pantallaActual = "p-inicio";
  let rotacion = 0;
  let girando = false;
  let ganador = -1;
  let cartaActual = null; // { mazo, carta, persona }
  let temporizador = null;
  let bloqueoPantalla = null;
  let audio = null;

  /* ================= Estado de la mesa ================= */

  function estadoInicial() {
    return {
      mesa: "",
      nombres: [],
      modo: "verdadReto",
      filtros: {},
      sinRepetir: true,
      sonido: true,
      segundosTema: 0,
      ciclo: [],
      ultimo: "",
      turnos: 0,
      usadas: {},
      probableActual: "",
      acuerdosVistos: false,
    };
  }

  function cargarEstado() {
    try {
      const guardado = JSON.parse(localStorage.getItem(CLAVE_ESTADO) || "null");
      if (guardado && Array.isArray(guardado.nombres)) {
        estado = Object.assign(estadoInicial(), guardado);
      }
    } catch (e) {
      estado = estadoInicial();
    }
  }

  function guardarEstado() {
    try {
      localStorage.setItem(CLAVE_ESTADO, JSON.stringify(estado));
    } catch (e) {
      // Sin espacio o modo privado: el juego sigue, solo no recuerda la mesa.
    }
  }

  /* ================= Contenido ================= */

  function t(clave, variables) {
    const textos = (contenido && contenido.textos) || {};
    let valor = textos[clave];
    if (valor === undefined || valor === null || valor === "") valor = TEXTOS_BASE[clave] || "";
    if (typeof valor !== "string") return valor;
    if (variables) {
      Object.keys(variables).forEach((k) => {
        valor = valor.split("{" + k + "}").join(variables[k]);
      });
    }
    return valor;
  }

  function mazo(id) {
    return (contenido && contenido.mazos && contenido.mazos[id]) || { nombre: "", categorias: [], cartas: [] };
  }

  async function cargarContenido() {
    const aviso = $("#estado-carga");
    aviso.textContent = "Cargando las cartas…";
    aviso.classList.remove("aviso--error");
    $("#b-reintentar").hidden = true;

    let nuevo = null;
    try {
      const respuesta = await fetch(URL_CONTENIDO, { cache: "no-cache" });
      if (!respuesta.ok) throw new Error("HTTP " + respuesta.status);
      nuevo = await respuesta.json();
      try {
        localStorage.setItem(CLAVE_CONTENIDO, JSON.stringify(nuevo));
      } catch (e) {
        /* sin espacio */
      }
    } catch (e) {
      try {
        nuevo = JSON.parse(localStorage.getItem(CLAVE_CONTENIDO) || "null");
      } catch (e2) {
        nuevo = null;
      }
    }

    if (!nuevo || !nuevo.mazos) {
      aviso.textContent = "No se pudieron cargar las cartas. Revisa que el celular tenga internet y vuelve a intentarlo.";
      aviso.classList.add("aviso--error");
      $("#b-reintentar").hidden = false;
      return;
    }

    contenido = nuevo;
    aviso.textContent = "";
    aplicarApariencia();
    pintarTextos();
    prepararFiltros();
    $("#b-empezar").disabled = false;
    $("#b-seguir").hidden = estado.nombres.length < 2;
  }

  function aplicarApariencia() {
    const ap = contenido.apariencia || {};
    const raiz = document.documentElement.style;
    const colores = {
      "--fondo": ap.colorFondo,
      "--verdad": ap.colorVerdad,
      "--reto": ap.colorReto,
      "--probable": ap.colorProbable,
      "--tema": ap.colorTema,
    };
    Object.keys(colores).forEach((variable) => {
      if (/^#[0-9a-f]{6}$/i.test(colores[variable] || "")) raiz.setProperty(variable, colores[variable]);
    });
    if (/^#[0-9a-f]{6}$/i.test(ap.colorFondo || "")) {
      raiz.setProperty("--fondo-2", mezclar(ap.colorFondo, "#ffffff", 0.07));
      raiz.setProperty("--fondo-3", mezclar(ap.colorFondo, "#ffffff", 0.15));
      raiz.setProperty("--tinta", ap.colorFondo);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", ap.colorFondo);
    }

    ["#logo-inicio", "#logo-juego"].forEach((sel) => {
      const img = $(sel);
      // Sin logo en el editor se usa el de Habla Libre que viene con el juego.
      const src = ap.logo ? (/^\//.test(ap.logo) ? ORIGEN + ap.logo : ap.logo) : img.dataset.defecto;
      if (src) {
        if (img.getAttribute("src") !== src) img.src = src;
        img.alt = t("organiza");
        img.hidden = false;
        img.onerror = () => {
          img.hidden = true;
        };
      } else {
        img.hidden = true;
      }
    });
  }

  function mezclar(hexA, hexB, peso) {
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const canal = (desplazamiento) => {
      const x = (a >> desplazamiento) & 255;
      const y = (b >> desplazamiento) & 255;
      return Math.round(x + (y - x) * peso);
    };
    return "#" + [16, 8, 0].map((d) => canal(d).toString(16).padStart(2, "0")).join("");
  }

  function pintarTextos() {
    document.querySelectorAll("[data-t]").forEach((el) => {
      el.textContent = t(el.dataset.t);
    });
    document.title = t("titulo") + " · " + t("organiza");

    const lista = $("#lista-acuerdos");
    lista.textContent = "";
    const colores = ["var(--verdad)", "var(--reto)", "var(--probable)", "var(--tema)"];
    (t("acuerdos") || []).forEach((texto, i) => {
      if (!String(texto).trim()) return;
      const li = document.createElement("li");
      li.textContent = texto;
      li.style.setProperty("--color-punto", colores[i % colores.length]);
      lista.appendChild(li);
    });
  }

  function prepararFiltros() {
    ["verdades", "retos"].forEach((id) => {
      const caja = $("#filtros-" + id);
      caja.textContent = "";
      if (!estado.filtros[id]) estado.filtros[id] = {};
      mazo(id).categorias.forEach((categoria) => {
        if (estado.filtros[id][categoria.id] === undefined) {
          estado.filtros[id][categoria.id] = categoria.activa !== false;
        }
        const etiqueta = document.createElement("label");
        etiqueta.className = "interruptor";
        const casilla = document.createElement("input");
        casilla.type = "checkbox";
        casilla.checked = !!estado.filtros[id][categoria.id];
        casilla.addEventListener("change", () => {
          estado.filtros[id][categoria.id] = casilla.checked;
          guardarEstado();
        });
        const texto = document.createElement("span");
        texto.textContent = categoria.nombre;
        etiqueta.append(casilla, texto);
        caja.appendChild(etiqueta);
      });
    });
    $("#o-sin-repetir").checked = estado.sinRepetir;
    $("#o-sonido").checked = estado.sonido;
    $("#o-segundos").value = String(segundosTema());
    if (!$("#o-segundos").value) $("#o-segundos").value = "30";
  }

  function segundosTema() {
    return estado.segundosTema || (contenido && contenido.ajustes && contenido.ajustes.segundosTema) || 30;
  }

  /* ================= Pantallas ================= */

  function mostrar(id, sinHistorial) {
    document.querySelectorAll(".pantalla").forEach((p) => {
      p.hidden = p.id !== id;
    });
    if (!sinHistorial && id !== pantallaActual) {
      history.pushState({ pantalla: id }, "");
    }
    pantallaActual = id;
    window.scrollTo(0, 0);
    if (id === "p-juego" || id === "p-carta") mantenerPantallaEncendida();
    if (id !== "p-carta") detenerTemporizador();
    if (id === "p-juego") pintarJuego();
  }

  window.addEventListener("popstate", (evento) => {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    const destino = (evento.state && evento.state.pantalla) || "p-inicio";
    if (destino !== "p-inicio" && estado.nombres.length < 2 && destino !== "p-nombres") {
      mostrar("p-nombres", true);
      return;
    }
    mostrar(destino, true);
  });

  async function mantenerPantallaEncendida() {
    try {
      if ("wakeLock" in navigator && !bloqueoPantalla) {
        bloqueoPantalla = await navigator.wakeLock.request("screen");
        bloqueoPantalla.addEventListener("release", () => {
          bloqueoPantalla = null;
        });
      }
    } catch (e) {
      bloqueoPantalla = null;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && (pantallaActual === "p-juego" || pantallaActual === "p-carta")) {
      mantenerPantallaEncendida();
    }
  });

  /* ================= Nombres ================= */

  function pintarNombres() {
    const lista = $("#lista-nombres");
    lista.textContent = "";
    const colores = ["var(--verdad)", "var(--reto)", "var(--probable)", "var(--tema)"];
    estado.nombres.forEach((nombre, i) => {
      const li = document.createElement("li");
      li.style.background = colores[i % colores.length];
      const texto = document.createElement("span");
      texto.textContent = nombre;
      const quitar = document.createElement("button");
      quitar.type = "button";
      quitar.textContent = "×";
      quitar.setAttribute("aria-label", "Quitar a " + nombre);
      quitar.addEventListener("click", () => {
        estado.nombres.splice(i, 1);
        reiniciarCiclo();
        guardarEstado();
        pintarNombres();
        $("#i-nombre").focus();
      });
      li.append(texto, quitar);
      lista.appendChild(li);
    });
    const n = estado.nombres.length;
    $("#conteo-nombres").textContent =
      n === 0 ? "Todavía no hay nombres." : n === 1 ? "1 persona. Falta al menos una más." : n + " personas en la mesa.";
    $("#b-listo-nombres").disabled = n < 2;
  }

  function anadirNombre(evento) {
    evento.preventDefault();
    const campo = $("#i-nombre");
    const nombre = campo.value.replace(/\s+/g, " ").trim();
    const error = $("#error-nombre");
    error.textContent = "";
    if (!nombre) {
      error.textContent = "Escribe un nombre.";
      campo.focus();
      return;
    }
    if (estado.nombres.some((n) => n.toLocaleLowerCase("es") === nombre.toLocaleLowerCase("es"))) {
      error.textContent = nombre + " ya está en la lista. Agrégale una inicial, por ejemplo " + nombre + " M.";
      campo.focus();
      return;
    }
    if (estado.nombres.length >= 20) {
      error.textContent = "La ruleta acepta hasta 20 nombres.";
      return;
    }
    estado.nombres.push(nombre);
    reiniciarCiclo();
    guardarEstado();
    campo.value = "";
    campo.focus();
    pintarNombres();
  }

  function reiniciarCiclo() {
    estado.ciclo = [];
    ganador = -1;
  }

  /* ================= Juego ================= */

  function pintarJuego() {
    $("#texto-mesa").textContent = estado.mesa;
    document.querySelectorAll(".modo").forEach((boton) => {
      boton.setAttribute("aria-selected", String(boton.dataset.modo === estado.modo));
    });
    const ayudas = { verdadReto: "ayudaVerdadReto", probable: "ayudaProbable", tema: "ayudaTema" };
    $("#ayuda-modo").textContent = t(ayudas[estado.modo]);

    const esProbable = estado.modo === "probable";
    $("#zona-ruleta").hidden = esProbable;
    $("#zona-probable").hidden = !esProbable;
    if (esProbable) {
      if (!estado.probableActual) siguienteProbable(false);
      else pintarProbable(false);
    } else {
      dibujarRuleta();
      pintarRonda();
    }
  }

  function pintarRonda() {
    const total = estado.nombres.length;
    const jugaron = estado.ciclo.length;
    if (!estado.turnos) {
      $("#texto-ronda").textContent = "Toca la ruleta o el botón para girar.";
    } else if (estado.sinRepetir) {
      const faltan = total - jugaron;
      $("#texto-ronda").textContent =
        faltan <= 0 ? "Ya jugaron todos. La próxima vuelta empieza de nuevo." : faltan === 1 ? "Falta 1 persona en esta vuelta." : "Faltan " + faltan + " personas en esta vuelta.";
    } else {
      $("#texto-ronda").textContent = "Último turno: " + estado.ultimo + ".";
    }
  }

  function cambiarModo(modo) {
    if (girando) return;
    estado.modo = modo;
    guardarEstado();
    pintarJuego();
  }

  /* ---------- Ruleta ---------- */

  function coloresRuleta() {
    const estilo = getComputedStyle(document.documentElement);
    return ["--verdad", "--reto", "--probable", "--tema"].map((v) => estilo.getPropertyValue(v).trim() || "#ffffff");
  }

  function colorSegmento(i, n, paleta) {
    let indice = i % paleta.length;
    // Que el último segmento no quede del mismo color que el primero.
    if (i === n - 1 && n > 1 && indice === 0) indice = 1;
    return paleta[indice];
  }

  function dibujarRuleta() {
    const lienzo = $("#lienzo");
    const caja = lienzo.getBoundingClientRect();
    if (!caja.width) return;
    const ppp = Math.min(window.devicePixelRatio || 1, 3);
    const lado = Math.round(caja.width * ppp);
    if (lienzo.width !== lado) {
      lienzo.width = lado;
      lienzo.height = lado;
    }
    const ctx = lienzo.getContext("2d");
    const nombres = estado.nombres;
    const n = Math.max(nombres.length, 1);
    const centro = lado / 2;
    const radio = centro - 4 * ppp;
    const borde = 12 * ppp;
    const radioInterior = radio - borde;
    const arco = (Math.PI * 2) / n;
    const paleta = coloresRuleta();
    const estilo = getComputedStyle(document.documentElement);
    const fondo = estilo.getPropertyValue("--fondo").trim() || "#1d2150";
    const fondo3 = estilo.getPropertyValue("--fondo-3").trim() || "#343a80";
    const claro = estilo.getPropertyValue("--claro").trim() || "#ffffff";

    ctx.clearRect(0, 0, lado, lado);

    // Aro exterior con luces.
    ctx.beginPath();
    ctx.arc(centro, centro, radio, 0, Math.PI * 2);
    ctx.fillStyle = fondo3;
    ctx.fill();

    ctx.save();
    ctx.translate(centro, centro);
    ctx.rotate(rotacion - Math.PI / 2);

    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radioInterior, i * arco, (i + 1) * arco);
      ctx.closePath();
      ctx.fillStyle = colorSegmento(i, n, paleta);
      ctx.fill();
      ctx.lineWidth = 2 * ppp;
      ctx.strokeStyle = fondo;
      ctx.stroke();

      if (ganador >= 0 && !girando && i !== ganador) {
        ctx.fillStyle = "rgba(15, 17, 45, 0.55)";
        ctx.fill();
      }
    }

    // Nombres.
    const tamano = Math.max(11, Math.min(23, 132 / Math.max(n, 5))) * (lado / 330);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = fondo;
    for (let i = 0; i < nombres.length; i++) {
      ctx.save();
      ctx.rotate((i + 0.5) * arco);
      ctx.font = "800 " + tamano + "px 'Bricolage Grotesque', 'Atkinson Hyperlegible', sans-serif";
      const maximo = radioInterior * 0.7;
      let texto = nombres[i];
      while (ctx.measureText(texto).width > maximo && texto.length > 2) {
        texto = texto.slice(0, -2) + "…";
      }
      ctx.fillText(texto, radioInterior - 14 * ppp, 0);
      ctx.restore();
    }
    ctx.restore();

    // Luces del aro.
    const luces = Math.max(16, n * 2);
    for (let i = 0; i < luces; i++) {
      const angulo = (i / luces) * Math.PI * 2 + rotacion;
      const x = centro + Math.cos(angulo) * (radio - borde / 2);
      const y = centro + Math.sin(angulo) * (radio - borde / 2);
      const encendida = girando ? (i + Math.floor(rotacion * 4)) % 2 === 0 : true;
      ctx.beginPath();
      ctx.arc(x, y, 2.6 * ppp, 0, Math.PI * 2);
      ctx.fillStyle = encendida ? claro : "rgba(255,255,255,0.25)";
      ctx.fill();
    }

    // Centro.
    ctx.beginPath();
    ctx.arc(centro, centro, radio * 0.17, 0, Math.PI * 2);
    ctx.fillStyle = fondo;
    ctx.fill();
    ctx.lineWidth = 4 * ppp;
    ctx.strokeStyle = claro;
    ctx.stroke();
  }

  function elegirPersona() {
    const nombres = estado.nombres;
    let candidatos = nombres.map((_, i) => i);
    if (estado.sinRepetir) {
      candidatos = candidatos.filter((i) => !estado.ciclo.includes(nombres[i]));
      if (!candidatos.length) {
        estado.ciclo = [];
        candidatos = nombres.map((_, i) => i);
      }
    }
    if (candidatos.length > 1) {
      candidatos = candidatos.filter((i) => nombres[i] !== estado.ultimo);
    }
    return candidatos[Math.floor(Math.random() * candidatos.length)];
  }

  function girar() {
    if (girando || estado.nombres.length < 2) return;
    prepararSonido();
    const elegido = elegirPersona();
    const n = estado.nombres.length;
    const arco = (Math.PI * 2) / n;
    const desvio = (Math.random() - 0.5) * 0.7;
    const deseado = -((elegido + 0.5 + desvio) * arco);
    const vueltaCompleta = Math.PI * 2;
    let diferencia = (deseado - rotacion) % vueltaCompleta;
    if (diferencia < 0) diferencia += vueltaCompleta;
    const poco = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vueltas = poco ? 1 : 5 + Math.floor(Math.random() * 2);
    const inicio = rotacion;
    const fin = rotacion + diferencia + vueltas * vueltaCompleta;
    const duracion = poco ? 900 : 4300;
    const comienzo = performance.now();
    let segmentoAnterior = segmentoBajoPuntero(inicio, n);

    girando = true;
    ganador = -1;
    $("#b-girar").disabled = true;
    document.querySelectorAll(".modo").forEach((b) => (b.disabled = true));

    function paso(ahora) {
      const avance = Math.min(1, (ahora - comienzo) / duracion);
      const suavizado = 1 - Math.pow(1 - avance, 4);
      rotacion = inicio + (fin - inicio) * suavizado;
      const segmento = segmentoBajoPuntero(rotacion, n);
      if (segmento !== segmentoAnterior) {
        segmentoAnterior = segmento;
        tic();
      }
      dibujarRuleta();
      if (avance < 1) {
        requestAnimationFrame(paso);
      } else {
        rotacion = fin % vueltaCompleta;
        girando = false;
        ganador = elegido;
        dibujarRuleta();
        $("#b-girar").disabled = false;
        document.querySelectorAll(".modo").forEach((b) => (b.disabled = false));
        terminarGiro(elegido);
      }
    }
    requestAnimationFrame(paso);
  }

  function segmentoBajoPuntero(rot, n) {
    const arco = (Math.PI * 2) / n;
    let relativo = -rot % (Math.PI * 2);
    if (relativo < 0) relativo += Math.PI * 2;
    return Math.floor(relativo / arco) % n;
  }

  function terminarGiro(indice) {
    const nombre = estado.nombres[indice];
    estado.ultimo = nombre;
    if (!estado.ciclo.includes(nombre)) estado.ciclo.push(nombre);
    estado.turnos += 1;
    guardarEstado();
    pintarRonda();
    if (navigator.vibrate) navigator.vibrate(60);
    campana();
    setTimeout(() => abrirTurno(nombre), 350);
  }

  /* ---------- Turno ---------- */

  function abrirTurno(nombre) {
    const esTema = estado.modo === "tema";
    $("#turno-nombre").textContent = t("leToca", { nombre });
    $("#turno-ayuda").textContent = esTema ? t("ayudaTurnoTema", { nombre }) : t("ayudaEleccion", { nombre });
    $("#eleccion").hidden = esTema;
    $("#b-ver-tema").hidden = !esTema;
    const dialogo = $("#d-turno");
    if (!dialogo.open) dialogo.showModal();
    (esTema ? $("#b-ver-tema") : $("#b-verdad")).focus();
  }

  function cerrarTurno() {
    const dialogo = $("#d-turno");
    if (dialogo.open) dialogo.close();
  }

  /* ---------- Cartas ---------- */

  function categoriasActivas(idMazo) {
    const filtros = estado.filtros[idMazo];
    const categorias = mazo(idMazo).categorias.map((c) => c.id);
    if (!filtros) return categorias;
    return categorias.filter((c) => filtros[c] !== false);
  }

  function sacarCarta(idMazo, evitar) {
    const activas = categoriasActivas(idMazo);
    const elegibles = mazo(idMazo).cartas.filter(
      (c) => c && c.activa !== false && String(c.texto || "").trim() && (activas.length === 0 || activas.includes(c.categoria))
    );
    if (!elegibles.length) return null;
    if (!estado.usadas[idMazo]) estado.usadas[idMazo] = [];
    let usadas = estado.usadas[idMazo];
    let disponibles = elegibles.filter((c) => !usadas.includes(c.id));
    if (!disponibles.length) {
      // Se acabó el mazo: se vuelve a barajar, sin repetir la carta que se acaba de ver.
      const idsElegibles = elegibles.map((c) => c.id);
      usadas = usadas.filter((id) => !idsElegibles.includes(id));
      estado.usadas[idMazo] = usadas;
      disponibles = elegibles.filter((c) => c.id !== evitar);
      if (!disponibles.length) disponibles = elegibles;
    }
    const carta = disponibles[Math.floor(Math.random() * disponibles.length)];
    usadas.push(carta.id);
    guardarEstado();
    return carta;
  }

  function nombreCategoria(idMazo, idCategoria) {
    const categoria = mazo(idMazo).categorias.find((c) => c.id === idCategoria);
    return categoria && mazo(idMazo).categorias.length > 1 ? categoria.nombre : "";
  }

  function mostrarCarta(idMazo, persona, cartaFija) {
    const anterior = cartaActual && cartaActual.carta ? cartaActual.carta.id : "";
    const carta = cartaFija || sacarCarta(idMazo, anterior);
    cartaActual = { mazo: idMazo, carta, persona };

    const tarjeta = $("#carta");
    const clases = { verdades: "carta--verdad", retos: "carta--reto", temas: "carta--tema", mesa: "carta--mesa" };
    tarjeta.className = "carta " + (clases[idMazo] || "");

    const tipos = {
      verdades: t("botonVerdad") + " para " + persona,
      retos: t("botonReto") + " para " + persona,
      temas: t("modoTema") + " para " + persona,
      mesa: t("tituloPreguntaMesa"),
    };
    $("#carta-tipo").textContent = tipos[idMazo] || "";

    let texto = "";
    let categoria = "";
    let segundos = 0;
    if (idMazo === "mesa") {
      texto = t("textoPreguntaMesa", { nombre: persona });
    } else if (!carta) {
      texto = "No hay cartas para mostrar con los filtros elegidos. Abre el Menú y activa más tipos de cartas.";
    } else {
      texto = carta.texto;
      categoria = nombreCategoria(idMazo, carta.categoria);
      segundos = idMazo === "temas" ? Number(carta.segundos) || segundosTema() : Number(carta.segundos) || 0;
    }
    const parrafo = $("#carta-texto");
    parrafo.textContent = texto;
    parrafo.classList.toggle("carta__texto--largo", texto.length > 110);
    $("#carta-categoria").textContent = categoria;

    prepararTemporizador(segundos);

    $("#b-cambiar").hidden = idMazo === "mesa";
    $("#b-mesa-pregunta").hidden = idMazo !== "verdades";
    $("#b-cambiar").textContent = idMazo === "temas" ? "Cambiar tema" : "Cambiar carta";
    if (idMazo === "mesa") {
      $("#b-mesa-pregunta").hidden = false;
      $("#b-mesa-pregunta").textContent = "Mejor sacar una carta";
    } else {
      $("#b-mesa-pregunta").textContent = t("tituloPreguntaMesa");
    }

    reproducirEntrada(tarjeta);
    if (pantallaActual !== "p-carta") mostrar("p-carta");
  }

  function reproducirEntrada(elemento) {
    elemento.classList.remove("carta--entra");
    void elemento.offsetWidth;
    elemento.classList.add("carta--entra");
  }

  /* ---------- ¿Quién es más probable? ---------- */

  function siguienteProbable(animar) {
    const carta = sacarCarta("probable", estado.probableActual);
    estado.probableActual = carta ? carta.id : "";
    guardarEstado();
    pintarProbable(animar);
  }

  function pintarProbable(animar) {
    const carta = mazo("probable").cartas.find((c) => c.id === estado.probableActual);
    $("#texto-probable").textContent = carta ? carta.texto : "Todavía no hay cartas en este juego. Se agregan desde el editor.";
    if (animar) reproducirEntrada($("#carta-probable"));
  }

  /* ---------- Temporizador ---------- */

  function prepararTemporizador(segundos) {
    detenerTemporizador();
    const caja = $("#temporizador");
    caja.hidden = !segundos;
    if (!segundos) return;
    caja.dataset.segundos = String(segundos);
    $("#temporizador-numero").textContent = "";
    $("#temporizador-relleno").style.transform = "scaleX(1)";
    $("#b-tiempo").textContent = "Empezar " + textoSegundos(segundos);
  }

  function textoSegundos(s) {
    if (s === 60) return "1 minuto";
    if (s > 60 && s % 60 === 0) return s / 60 + " minutos";
    return s + " segundos";
  }

  function alternarTemporizador() {
    if (temporizador) {
      detenerTemporizador();
      prepararTemporizador(Number($("#temporizador").dataset.segundos));
      return;
    }
    prepararSonido();
    const total = Number($("#temporizador").dataset.segundos) || 30;
    const fin = performance.now() + total * 1000;
    $("#b-tiempo").textContent = "Detener";
    const numero = $("#temporizador-numero");
    const relleno = $("#temporizador-relleno");
    let ultimoMostrado = -1;
    const paso = () => {
      const restante = Math.max(0, fin - performance.now());
      const segundos = Math.ceil(restante / 1000);
      if (segundos !== ultimoMostrado) {
        ultimoMostrado = segundos;
        numero.textContent = String(segundos);
        if (segundos <= 3 && segundos > 0) tic(true);
      }
      relleno.style.transform = "scaleX(" + restante / (total * 1000) + ")";
      if (restante <= 0) {
        temporizador = null;
        numero.textContent = "Se acabó el tiempo";
        $("#b-tiempo").textContent = "Empezar de nuevo";
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        campana();
        return;
      }
      temporizador = requestAnimationFrame(paso);
    };
    temporizador = requestAnimationFrame(paso);
  }

  function detenerTemporizador() {
    if (temporizador) cancelAnimationFrame(temporizador);
    temporizador = null;
  }

  /* ---------- Sonido ---------- */

  function prepararSonido() {
    if (!estado.sonido || audio) return;
    try {
      const Contexto = window.AudioContext || window.webkitAudioContext;
      if (Contexto) audio = new Contexto();
    } catch (e) {
      audio = null;
    }
  }

  function nota(frecuencia, duracion, volumen) {
    if (!estado.sonido || !audio) return;
    try {
      if (audio.state === "suspended") audio.resume();
      const ahora = audio.currentTime;
      const oscilador = audio.createOscillator();
      const ganancia = audio.createGain();
      oscilador.type = "triangle";
      oscilador.frequency.value = frecuencia;
      ganancia.gain.setValueAtTime(volumen, ahora);
      ganancia.gain.exponentialRampToValueAtTime(0.0001, ahora + duracion);
      oscilador.connect(ganancia).connect(audio.destination);
      oscilador.start(ahora);
      oscilador.stop(ahora + duracion + 0.02);
    } catch (e) {
      /* sin sonido */
    }
  }

  function tic(fuerte) {
    nota(fuerte ? 880 : 1400, 0.035, fuerte ? 0.12 : 0.06);
  }

  function campana() {
    nota(660, 0.25, 0.12);
    setTimeout(() => nota(990, 0.35, 0.1), 120);
  }

  /* ================= Eventos ================= */

  function empezar(desdeCero) {
    if (desdeCero) {
      const conservar = { sonido: estado.sonido };
      estado = Object.assign(estadoInicial(), conservar);
      prepararFiltros();
      guardarEstado();
    }
    $("#i-mesa").value = estado.mesa;
    pintarNombres();
    mostrar("p-nombres");
    if (!estado.nombres.length) setTimeout(() => $("#i-nombre").focus(), 50);
  }

  function enlazar() {
    $("#b-empezar").addEventListener("click", () => {
      if (estado.nombres.length >= 2 && !confirm("Ya hay una mesa guardada en este celular. ¿Quieres borrarla y empezar una nueva?")) return;
      empezar(true);
    });
    $("#b-seguir").addEventListener("click", () => mostrar(estado.acuerdosVistos ? "p-juego" : "p-acuerdos"));
    $("#b-reintentar").addEventListener("click", cargarContenido);

    document.querySelectorAll("[data-volver]").forEach((boton) => {
      boton.addEventListener("click", () => history.back());
    });

    $("#f-nombre").addEventListener("submit", anadirNombre);
    $("#i-mesa").addEventListener("input", (e) => {
      estado.mesa = e.target.value.trim();
      guardarEstado();
    });
    $("#b-listo-nombres").addEventListener("click", () => {
      if ($("#i-nombre").value.trim()) {
        anadirNombre(new Event("submit"));
        if ($("#error-nombre").textContent) return;
      }
      mostrar(estado.acuerdosVistos ? "p-juego" : "p-acuerdos");
    });
    $("#b-a-jugar").addEventListener("click", () => {
      estado.acuerdosVistos = true;
      guardarEstado();
      mostrar("p-juego");
    });

    document.querySelectorAll(".modo").forEach((boton) => {
      boton.addEventListener("click", () => cambiarModo(boton.dataset.modo));
    });
    $("#b-girar").addEventListener("click", girar);
    $("#ruleta").addEventListener("click", girar);
    $("#b-siguiente-probable").addEventListener("click", () => siguienteProbable(true));

    $("#b-verdad").addEventListener("click", () => {
      cerrarTurno();
      mostrarCarta("verdades", estado.ultimo);
    });
    $("#b-reto").addEventListener("click", () => {
      cerrarTurno();
      mostrarCarta("retos", estado.ultimo);
    });
    $("#b-ver-tema").addEventListener("click", () => {
      cerrarTurno();
      mostrarCarta("temas", estado.ultimo);
    });
    $("#b-paso").addEventListener("click", cerrarTurno);
    $("#d-turno").addEventListener("close", () => {
      ganador = -1;
      if (pantallaActual === "p-juego") dibujarRuleta();
    });

    $("#b-listo").addEventListener("click", () => {
      cartaActual = null;
      if (history.state && history.state.pantalla === "p-carta") history.back();
      else mostrar("p-juego");
    });
    $("#b-cambiar").addEventListener("click", () => {
      if (cartaActual) mostrarCarta(cartaActual.mazo, cartaActual.persona);
    });
    $("#b-mesa-pregunta").addEventListener("click", () => {
      if (!cartaActual) return;
      if (cartaActual.mazo === "mesa") mostrarCarta("verdades", cartaActual.persona);
      else mostrarCarta("mesa", cartaActual.persona, {});
    });
    $("#b-tiempo").addEventListener("click", alternarTemporizador);

    // Menú
    const menu = $("#d-menu");
    $("#b-menu").addEventListener("click", () => {
      prepararFiltros();
      menu.showModal();
    });
    menu.querySelectorAll("[data-cerrar]").forEach((b) => b.addEventListener("click", () => menu.close()));
    menu.addEventListener("click", (e) => {
      if (e.target === menu) menu.close();
    });
    $("#m-acuerdos").addEventListener("click", () => {
      menu.close();
      mostrar("p-acuerdos");
    });
    $("#m-nombres").addEventListener("click", () => {
      menu.close();
      $("#i-mesa").value = estado.mesa;
      pintarNombres();
      mostrar("p-nombres");
    });
    $("#o-sin-repetir").addEventListener("change", (e) => {
      estado.sinRepetir = e.target.checked;
      reiniciarCiclo();
      guardarEstado();
      pintarRonda();
    });
    $("#o-sonido").addEventListener("change", (e) => {
      estado.sonido = e.target.checked;
      if (estado.sonido) prepararSonido();
      guardarEstado();
    });
    $("#o-segundos").addEventListener("change", (e) => {
      estado.segundosTema = Number(e.target.value) || 30;
      guardarEstado();
    });
    $("#m-reiniciar").addEventListener("click", () => {
      if (!confirm("Se borrarán los nombres de esta mesa. ¿Continuar?")) return;
      menu.close();
      empezar(true);
    });

    let espera = null;
    window.addEventListener("resize", () => {
      clearTimeout(espera);
      espera = setTimeout(() => {
        if (pantallaActual === "p-juego") dibujarRuleta();
      }, 120);
    });
  }

  /* ================= Arranque ================= */

  cargarEstado();
  enlazar();
  history.replaceState({ pantalla: "p-inicio" }, "");
  cargarContenido();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (pantallaActual === "p-juego") dibujarRuleta();
    });
  }
})();
