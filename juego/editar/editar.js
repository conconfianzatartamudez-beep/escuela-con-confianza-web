// Editor del juego de mesa. Lee y guarda data/juego/verdad-o-reto.json a través de
// /api/panel (la misma función y la misma contraseña que el panel de la web).
// Cada publicación es un commit en GitHub y Cloudflare Pages republica en 1-2 minutos.
(function () {
  "use strict";

  const API = "/api/panel";
  const $ = (s) => document.querySelector(s);

  const MAZOS = {
    verdades: {
      titulo: "Verdades",
      ayuda: "Preguntas que salen cuando alguien elige verdad. Puedes cambiar el texto, cambiarla de tipo, ocultarla sin borrarla o eliminarla.",
      color: "var(--verdad)",
      conTipos: true,
      conSegundos: false,
    },
    retos: {
      titulo: "Retos",
      ayuda: "Retos que salen cuando alguien elige reto. Si un reto tiene tiempo, la carta muestra un cronómetro con esos segundos.",
      color: "var(--reto)",
      conTipos: true,
      conSegundos: true,
    },
    probable: {
      titulo: "¿Quién es más probable?",
      ayuda: "Cartas para toda la mesa. Se leen en voz alta y todos señalan a alguien a la cuenta de tres.",
      color: "var(--probable)",
      conTipos: false,
      conSegundos: false,
    },
    temas: {
      titulo: "Temas relámpago",
      ayuda: "Temas para hablar con cronómetro. A quien le toque en la ruleta habla del tema hasta que se acabe el tiempo.",
      color: "var(--tema)",
      conTipos: false,
      conSegundos: true,
    },
  };

  // Textos de las pantallas, en el orden en que aparecen en el juego.
  const TEXTOS = [
    { titulo: "Pantalla de inicio" },
    { clave: "organiza", etiqueta: "Nombre de la organización", ayuda: "Lo leen los lectores de pantalla en lugar del logo, y se muestra si el logo no carga." },
    { clave: "titulo", etiqueta: "Título del juego" },
    { clave: "descripcion", etiqueta: "Descripción", largo: true },
    { clave: "botonEmpezar", etiqueta: "Botón para empezar" },
    { clave: "pie", etiqueta: "Texto al pie de la pantalla", largo: true },
    { titulo: "Nombres y acuerdos" },
    { clave: "tituloNombres", etiqueta: "Título de la pantalla de nombres" },
    { clave: "ayudaNombres", etiqueta: "Explicación de la pantalla de nombres", largo: true },
    { clave: "tituloAcuerdos", etiqueta: "Título de los acuerdos" },
    { clave: "ayudaAcuerdos", etiqueta: "Explicación de los acuerdos", largo: true },
    { clave: "acuerdos", etiqueta: "Acuerdos de la mesa", lista: true, ayuda: "Cada acuerdo es un recuadro en la pantalla, antes de empezar a jugar." },
    { titulo: "Nombres de los juegos y explicaciones" },
    { clave: "modoVerdadReto", etiqueta: "Nombre del juego Verdad o reto" },
    { clave: "ayudaVerdadReto", etiqueta: "Explicación de Verdad o reto", largo: true },
    { clave: "modoProbable", etiqueta: "Nombre del juego ¿Quién es más probable?" },
    { clave: "ayudaProbable", etiqueta: "Explicación de ¿Quién es más probable?", largo: true },
    { clave: "modoTema", etiqueta: "Nombre del juego Tema relámpago" },
    { clave: "ayudaTema", etiqueta: "Explicación de Tema relámpago", largo: true },
    { titulo: "Turno y cartas" },
    { clave: "leToca", etiqueta: "Aviso de a quién le tocó", ayuda: "{nombre} se cambia por el nombre de la persona." },
    { clave: "ayudaEleccion", etiqueta: "Pregunta antes de elegir", ayuda: "{nombre} se cambia por el nombre de la persona." },
    { clave: "ayudaTurnoTema", etiqueta: "Aviso antes de ver el tema relámpago", ayuda: "{nombre} se cambia por el nombre de la persona." },
    { clave: "botonVerdad", etiqueta: "Botón Verdad" },
    { clave: "botonReto", etiqueta: "Botón Reto" },
    { clave: "botonPaso", etiqueta: "Botón para pasar el turno" },
    { clave: "tituloPreguntaMesa", etiqueta: "Título de la carta en la que pregunta la mesa" },
    { clave: "textoPreguntaMesa", etiqueta: "Texto de la carta en la que pregunta la mesa", largo: true, ayuda: "{nombre} se cambia por el nombre de la persona." },
  ];

  const COLORES = [
    { clave: "colorFondo", etiqueta: "Fondo", ayuda: "También es el color de las letras sobre las cartas.", base: "#1d2150" },
    { clave: "colorVerdad", etiqueta: "Cartas de verdad", base: "#ffc845" },
    { clave: "colorReto", etiqueta: "Cartas de reto", base: "#ff5d73" },
    { clave: "colorProbable", etiqueta: "¿Quién es más probable?", base: "#3dd6c3" },
    { clave: "colorTema", etiqueta: "Tema relámpago", base: "#a594ff" },
  ];

  let clave = sessionStorage.getItem("panel_clave") || "";
  let datos = null;
  let publicado = "";
  let panel = "verdades";
  const filtros = {};
  let deshacer = null;
  let temporizadorAviso = null;

  /* ================= API ================= */

  async function llamarApi(metodo, cuerpo, consulta) {
    let respuesta;
    try {
      respuesta = await fetch(API + (consulta || ""), {
        method: metodo,
        redirect: "manual",
        headers: {
          "x-panel-clave": clave,
          ...(cuerpo ? { "content-type": "application/json" } : {}),
        },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      });
    } catch (e) {
      throw new Error("No hubo conexión con la web. Revisa el internet y vuelve a intentar.");
    }
    // Cloudflare Access protege /api/panel. Si el ingreso con el correo venció (o la página
    // se abrió antes de entrar), la respuesta es una redirección a la pantalla de ingreso.
    if (respuesta.type === "opaqueredirect" || respuesta.status === 0 || (respuesta.status >= 300 && respuesta.status < 400)) {
      const err = new Error("Tu ingreso con el correo venció. Vuelve a cargar la página para entrar de nuevo.");
      err.sinIngreso = true;
      throw err;
    }
    const resultado = await respuesta.json().catch(() => ({ ok: false, mensaje: "El servidor respondió algo que no se entiende." }));
    if (respuesta.status === 401) {
      sessionStorage.removeItem("panel_clave");
      throw new Error("La contraseña no es correcta.");
    }
    if (!resultado.ok) throw new Error(resultado.mensaje || "Ocurrió un error.");
    return resultado;
  }

  async function cargar() {
    const r = await llamarApi("GET", null, "?tipo=juego");
    datos = normalizar(r.datos);
    publicado = JSON.stringify(datos);
  }

  function normalizar(d) {
    d = d && typeof d === "object" ? d : {};
    d.version = d.version || 1;
    d.apariencia = d.apariencia || {};
    d.ajustes = d.ajustes || { segundosTema: 30 };
    d.textos = d.textos || {};
    if (!Array.isArray(d.textos.acuerdos)) d.textos.acuerdos = [];
    d.mazos = d.mazos || {};
    Object.keys(MAZOS).forEach((id) => {
      const m = (d.mazos[id] = d.mazos[id] || {});
      m.nombre = m.nombre || MAZOS[id].titulo;
      if (!Array.isArray(m.categorias) || !m.categorias.length) m.categorias = [{ id: "general", nombre: "General", activa: true }];
      if (!Array.isArray(m.cartas)) m.cartas = [];
    });
    return d;
  }

  /* ================= Entrada ================= */

  async function entrar(evento) {
    if (evento) evento.preventDefault();
    const boton = $("#boton-entrar");
    if (evento) clave = $("#campo-clave").value.trim();
    if (!clave) {
      $("#error-entrada").textContent = "Escribe la contraseña.";
      return;
    }
    boton.disabled = true;
    boton.textContent = "Comprobando…";
    $("#error-entrada").textContent = "";
    try {
      await cargar();
      sessionStorage.setItem("panel_clave", clave);
      sessionStorage.removeItem("juego_reingreso");
      $("#vista-entrada").hidden = true;
      $("#vista-editor").hidden = false;
      elegirPanel(location.hash.slice(1) || "verdades");
    } catch (e) {
      if (e.sinIngreso && !sessionStorage.getItem("juego_reingreso")) {
        // Recarga una sola vez: Cloudflare pide el correo y luego vuelve aquí con la clave guardada.
        sessionStorage.setItem("juego_reingreso", "1");
        sessionStorage.setItem("panel_clave", clave);
        $("#error-entrada").textContent = "Hay que entrar de nuevo con tu correo. Cargando…";
        location.reload();
        return;
      }
      sessionStorage.removeItem("juego_reingreso");
      $("#error-entrada").textContent = e.message;
      $("#vista-entrada").hidden = false;
      $("#vista-editor").hidden = true;
    } finally {
      boton.disabled = false;
      boton.textContent = "Entrar";
    }
  }

  /* ================= Cambios pendientes ================= */

  function hayCambios() {
    return datos && JSON.stringify(datos) !== publicado;
  }

  function refrescarBarra() {
    $("#barra-publicar").hidden = !hayCambios();
  }

  function cambio() {
    refrescarBarra();
  }

  window.addEventListener("beforeunload", (e) => {
    if (hayCambios()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  function avisar(texto, tipo, accionDeshacer) {
    const caja = $("#aviso");
    $("#aviso-texto").textContent = texto;
    caja.className = "aviso-flotante" + (tipo ? " aviso-flotante--" + tipo : "");
    caja.hidden = false;
    deshacer = accionDeshacer || null;
    $("#aviso-deshacer").hidden = !deshacer;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => {
      caja.hidden = true;
      deshacer = null;
    }, accionDeshacer ? 7000 : 5000);
  }

  function limpiarParaPublicar(d) {
    const copia = JSON.parse(JSON.stringify(d));
    Object.keys(copia.mazos).forEach((id) => {
      const m = copia.mazos[id];
      m.categorias = m.categorias
        .map((c) => ({ ...c, nombre: String(c.nombre || "").trim() || "Sin nombre" }));
      const idsCategorias = m.categorias.map((c) => c.id);
      m.cartas = m.cartas
        .map(({ nueva, ...c }) => ({
          ...c,
          texto: String(c.texto || "").replace(/\s+/g, " ").trim(),
          segundos: Math.max(0, Math.min(600, Number(c.segundos) || 0)),
          categoria: idsCategorias.includes(c.categoria) ? c.categoria : idsCategorias[0],
        }))
        .filter((c) => c.texto);
    });
    copia.textos.acuerdos = copia.textos.acuerdos.map((a) => String(a).trim()).filter(Boolean);
    Object.keys(copia.textos).forEach((k) => {
      if (typeof copia.textos[k] === "string") copia.textos[k] = copia.textos[k].trim();
    });
    copia.ajustes.segundosTema = Math.max(5, Math.min(600, Number(copia.ajustes.segundosTema) || 30));
    return copia;
  }

  async function publicar() {
    const boton = $("#b-publicar");
    boton.disabled = true;
    boton.textContent = "Publicando…";
    try {
      const limpio = limpiarParaPublicar(datos);
      const r = await llamarApi("PUT", { tipo: "juego", datos: limpio });
      datos = limpio;
      publicado = JSON.stringify(datos);
      pintarPanel();
      refrescarBarra();
      avisar((r.mensaje || "Cambios publicados.") + " Quien ya tenga el juego abierto en hablalibre-juego.pages.dev verá los cambios al recargar la página.", "ok");
    } catch (e) {
      avisar("No se pudo publicar. " + e.message, "error");
    } finally {
      boton.disabled = false;
      boton.textContent = "Publicar cambios";
    }
  }

  function descartar() {
    if (!confirm("Se perderán los cambios que no has publicado. ¿Continuar?")) return;
    datos = JSON.parse(publicado);
    pintarPanel();
    refrescarBarra();
  }

  /* ================= Pestañas ================= */

  function elegirPanel(id) {
    if (!MAZOS[id] && !["textos", "apariencia", "respaldo"].includes(id)) id = "verdades";
    panel = id;
    $("#aviso").hidden = true;
    deshacer = null;
    history.replaceState(null, "", "#" + id);
    document.querySelectorAll("#pestanas button").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.panel === id));
    });
    pintarPanel();
  }

  function pintarPanel() {
    const caja = $("#contenido");
    caja.textContent = "";
    if (MAZOS[panel]) pintarMazo(caja, panel);
    else if (panel === "textos") pintarTextos(caja);
    else if (panel === "apariencia") pintarApariencia(caja);
    else pintarRespaldo(caja);
  }

  /* ================= Utilidades de DOM ================= */

  function el(etiqueta, props, hijos) {
    const nodo = document.createElement(etiqueta);
    if (props) {
      Object.keys(props).forEach((k) => {
        if (k === "class") nodo.className = props[k];
        else if (k === "text") nodo.textContent = props[k];
        else if (k.startsWith("on")) nodo.addEventListener(k.slice(2), props[k]);
        else if (k in nodo && typeof props[k] !== "string") nodo[k] = props[k];
        else nodo.setAttribute(k, props[k]);
      });
    }
    (hijos || []).forEach((h) => h && nodo.append(h));
    return nodo;
  }

  function campoTexto(etiqueta, valor, alCambiar, opciones) {
    opciones = opciones || {};
    const entrada = opciones.largo
      ? el("textarea", { class: "campo__entrada", rows: opciones.filas || 2 })
      : el("input", { class: "campo__entrada", type: "text" });
    entrada.value = valor || "";
    entrada.addEventListener("input", () => {
      alCambiar(entrada.value);
      cambio();
    });
    return el("label", { class: "campo" }, [
      el("span", { class: "campo__etiqueta", text: etiqueta }),
      opciones.ayuda ? el("span", { class: "campo__ayuda", text: opciones.ayuda }) : null,
      entrada,
    ]);
  }

  function nuevoId(prefijo) {
    return prefijo + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function ajustarAltura(area) {
    area.style.height = "auto";
    area.style.height = area.scrollHeight + 4 + "px";
  }

  /* ================= Mazos ================= */

  function pintarMazo(caja, id) {
    const info = MAZOS[id];
    const m = datos.mazos[id];
    if (!filtros[id]) filtros[id] = { categoria: "", busqueda: "" };

    // Tipos de carta.
    if (info.conTipos) {
      const lista = el("div", { class: "categorias" });
      m.categorias.forEach((categoria, i) => {
        const usadas = m.cartas.filter((c) => c.categoria === categoria.id).length;
        const nombre = el("input", { class: "campo__entrada", type: "text", "aria-label": "Nombre del tipo de carta" });
        nombre.value = categoria.nombre;
        nombre.addEventListener("input", () => {
          categoria.nombre = nombre.value;
          cambio();
        });
        nombre.addEventListener("change", pintarPanel);
        const activa = el("input", { type: "checkbox" });
        activa.checked = categoria.activa !== false;
        activa.addEventListener("change", () => {
          categoria.activa = activa.checked;
          cambio();
        });
        const quitar = el("button", {
          class: "boton boton--texto boton--peligro boton--chico",
          type: "button",
          text: "Eliminar",
          onclick: () => {
            if (m.categorias.length === 1) {
              avisar("Tiene que quedar al menos un tipo de carta.", "error");
              return;
            }
            if (usadas) {
              avisar("Este tipo tiene " + usadas + " cartas. Cámbialas de tipo o elimínalas primero.", "error");
              return;
            }
            const respaldo = JSON.parse(JSON.stringify(m.categorias));
            m.categorias.splice(i, 1);
            cambio();
            pintarPanel();
            avisar("Tipo de carta eliminado.", "", () => {
              m.categorias = respaldo;
              cambio();
              pintarPanel();
            });
          },
        });
        lista.append(
          el("div", { class: "categoria" }, [
            nombre,
            el("label", { class: "marcar" }, [activa, el("span", { text: "Activado al empezar (" + usadas + " cartas)" })]),
            quitar,
          ])
        );
      });

      caja.append(
        el("section", { class: "seccion" }, [
          el("h2", { class: "seccion__titulo", text: "Tipos de " + info.titulo.toLowerCase() }),
          el("p", {
            class: "seccion__ayuda",
            text: "Cada mesa puede elegir en el Menú del juego qué tipos quiere que salgan. Los que no estén activados al empezar quedan apagados hasta que la mesa los encienda.",
          }),
          lista,
          el("p", {}, [
            el("button", {
              class: "boton boton--borde boton--chico",
              type: "button",
              text: "Añadir un tipo",
              onclick: () => {
                m.categorias.push({ id: nuevoId("tipo"), nombre: "Nuevo tipo", activa: true });
                cambio();
                pintarPanel();
              },
            }),
          ]),
        ])
      );
    }

    // Ajuste del tiempo de los temas.
    if (id === "temas") {
      const segundos = el("input", { class: "campo__entrada", type: "number", min: "5", max: "600", step: "5" });
      segundos.value = datos.ajustes.segundosTema || 30;
      segundos.style.maxWidth = "8rem";
      segundos.addEventListener("input", () => {
        datos.ajustes.segundosTema = Number(segundos.value) || 30;
        cambio();
      });
      caja.append(
        el("section", { class: "seccion" }, [
          el("h2", { class: "seccion__titulo", text: "Tiempo para hablar" }),
          el("p", {
            class: "seccion__ayuda",
            text: "Segundos que dura cada tema, salvo que la carta tenga su propio tiempo. Cada mesa también puede cambiarlo desde el Menú del juego.",
          }),
          el("label", { class: "campo" }, [el("span", { class: "campo__etiqueta", text: "Segundos por tema" }), segundos]),
        ])
      );
    }

    // Herramientas y lista de cartas.
    const seccion = el("section", { class: "seccion" });
    const visibles = m.cartas.filter((c) => c.activa !== false).length;
    seccion.append(
      el("h2", { class: "seccion__titulo", text: info.titulo }),
      el("p", { class: "seccion__ayuda", text: info.ayuda })
    );

    const busqueda = el("input", { class: "campo__entrada", type: "search", placeholder: "Escribe una palabra" });
    busqueda.value = filtros[id].busqueda;
    const herramientas = el("div", { class: "herramientas" }, [
      el("button", {
        class: "boton boton--principal",
        type: "button",
        text: "Añadir una carta",
        onclick: () => {
          const categoria = filtros[id].categoria || m.categorias[0].id;
          m.cartas.unshift({ id: nuevoId(id.charAt(0)), texto: "", categoria, segundos: 0, activa: true, nueva: true });
          filtros[id].busqueda = "";
          cambio();
          pintarPanel();
          const primera = document.querySelector(".cartas textarea");
          if (primera) primera.focus();
        },
      }),
    ]);
    if (info.conTipos) {
      const selector = el("select", { class: "campo__entrada" });
      selector.append(el("option", { value: "", text: "Todos los tipos" }));
      m.categorias.forEach((c) => selector.append(el("option", { value: c.id, text: c.nombre })));
      selector.value = filtros[id].categoria;
      selector.addEventListener("change", () => {
        filtros[id].categoria = selector.value;
        pintarPanel();
      });
      herramientas.append(el("label", { class: "campo" }, [el("span", { class: "campo__etiqueta", text: "Mostrar" }), selector]));
    }
    busqueda.addEventListener("input", () => {
      filtros[id].busqueda = busqueda.value;
      pintarLista();
    });
    herramientas.append(el("label", { class: "campo" }, [el("span", { class: "campo__etiqueta", text: "Buscar" }), busqueda]));
    seccion.append(herramientas);

    const conteo = el("p", { class: "conteo" });
    const lista = el("ul", { class: "cartas" });
    seccion.append(conteo, lista);
    caja.append(seccion);

    function pintarLista() {
      lista.textContent = "";
      const texto = filtros[id].busqueda.trim().toLocaleLowerCase("es");
      const mostradas = m.cartas.filter(
        (c) =>
          (!filtros[id].categoria || c.categoria === filtros[id].categoria) &&
          (!texto || String(c.texto).toLocaleLowerCase("es").includes(texto))
      );
      conteo.textContent =
        m.cartas.length + " cartas en total, " + visibles + " visibles en el juego." +
        (mostradas.length !== m.cartas.length ? " Se muestran " + mostradas.length + "." : "");
      if (!mostradas.length) {
        lista.append(el("li", { class: "vacio", text: "No hay cartas que coincidan." }));
        return;
      }
      mostradas.forEach((carta) => lista.append(filaCarta(id, info, m, carta)));
      lista.querySelectorAll("textarea").forEach(ajustarAltura);
    }
    pintarLista();
  }

  function filaCarta(id, info, m, carta) {
    const fila = el("li", {
      class: "carta-editable" + (carta.activa === false ? " carta-editable--oculta" : "") + (carta.nueva ? " carta-editable--nueva" : ""),
    });
    fila.style.setProperty("--color-mazo", info.color);

    const texto = el("textarea", { class: "campo__entrada", rows: 2, "aria-label": "Texto de la carta", placeholder: "Escribe aquí la carta" });
    texto.value = carta.texto;
    texto.addEventListener("input", () => {
      carta.texto = texto.value;
      ajustarAltura(texto);
      cambio();
    });

    const fila2 = el("div", { class: "carta-editable__fila" });

    if (info.conTipos) {
      const tipo = el("select", { class: "campo__entrada", "aria-label": "Tipo de carta" });
      m.categorias.forEach((c) => tipo.append(el("option", { value: c.id, text: c.nombre })));
      tipo.value = carta.categoria;
      tipo.addEventListener("change", () => {
        carta.categoria = tipo.value;
        cambio();
      });
      fila2.append(tipo);
    }

    if (info.conSegundos) {
      const segundos = el("input", { class: "campo__entrada", type: "number", min: "0", max: "600", step: "5" });
      segundos.value = carta.segundos || "";
      segundos.placeholder = id === "temas" ? String(datos.ajustes.segundosTema || 30) : "Sin tiempo";
      segundos.addEventListener("input", () => {
        carta.segundos = Number(segundos.value) || 0;
        cambio();
      });
      fila2.append(el("label", { class: "carta-editable__segundos" }, [el("span", { text: "Segundos" }), segundos]));
    }

    const visible = el("input", { type: "checkbox" });
    visible.checked = carta.activa !== false;
    visible.addEventListener("change", () => {
      carta.activa = visible.checked;
      fila.classList.toggle("carta-editable--oculta", !visible.checked);
      cambio();
    });
    fila2.append(el("label", { class: "marcar" }, [visible, el("span", { text: "Visible en el juego" })]));

    fila2.append(
      el("button", {
        class: "boton boton--texto boton--peligro boton--chico",
        type: "button",
        text: "Eliminar",
        onclick: () => {
          const posicion = m.cartas.indexOf(carta);
          if (posicion < 0) return;
          m.cartas.splice(posicion, 1);
          cambio();
          pintarPanel();
          avisar("Carta eliminada.", "", () => {
            m.cartas.splice(posicion, 0, carta);
            cambio();
            pintarPanel();
          });
        },
      })
    );

    fila.append(texto, fila2);
    return fila;
  }

  /* ================= Textos ================= */

  function pintarTextos(caja) {
    let seccion = null;
    let lista = null;
    TEXTOS.forEach((def) => {
      if (def.titulo) {
        lista = el("div", { class: "lista-textos" });
        seccion = el("section", { class: "seccion" }, [el("h2", { class: "seccion__titulo", text: def.titulo }), lista]);
        caja.append(seccion);
        return;
      }
      if (def.lista) {
        lista.append(campoLista(def));
        return;
      }
      lista.append(
        campoTexto(def.etiqueta, datos.textos[def.clave], (v) => (datos.textos[def.clave] = v), {
          largo: def.largo,
          ayuda: def.ayuda,
        })
      );
    });
  }

  function campoLista(def) {
    const valores = datos.textos[def.clave];
    const contenedor = el("div", { class: "lista-textos" });
    const pintar = () => {
      contenedor.textContent = "";
      valores.forEach((valor, i) => {
        const area = el("textarea", { class: "campo__entrada", rows: 2, "aria-label": def.etiqueta + " " + (i + 1) });
        area.value = valor;
        area.addEventListener("input", () => {
          valores[i] = area.value;
          ajustarAltura(area);
          cambio();
        });
        contenedor.append(
          el("div", { class: "acuerdo" }, [
            area,
            el("button", {
              class: "boton boton--texto boton--peligro boton--chico",
              type: "button",
              text: "Eliminar",
              onclick: () => {
                const quitado = valores.splice(i, 1)[0];
                cambio();
                pintar();
                avisar("Acuerdo eliminado.", "", () => {
                  valores.splice(i, 0, quitado);
                  cambio();
                  pintar();
                });
              },
            }),
          ])
        );
      });
      contenedor.querySelectorAll("textarea").forEach((a) => requestAnimationFrame(() => ajustarAltura(a)));
    };
    pintar();
    return el("div", { class: "campo" }, [
      el("span", { class: "campo__etiqueta", text: def.etiqueta }),
      def.ayuda ? el("span", { class: "campo__ayuda", text: def.ayuda }) : null,
      contenedor,
      el("p", {}, [
        el("button", {
          class: "boton boton--borde boton--chico",
          type: "button",
          text: "Añadir un acuerdo",
          onclick: () => {
            valores.push("");
            cambio();
            pintar();
            const areas = contenedor.querySelectorAll("textarea");
            if (areas.length) areas[areas.length - 1].focus();
          },
        }),
      ]),
    ]);
  }

  /* ================= Logo y colores ================= */

  // Logo de Habla Libre que viene con el juego. Se usa mientras no se suba otro.
  const LOGO_DEFECTO = "/images/juego/logo-habla-libre.png?v=20261213";

  function pintarApariencia(caja) {
    const ap = datos.apariencia;

    // Logo
    const vista = el("div", { class: "logo-vista" });
    vista.style.setProperty("--fondo-juego", ap.colorFondo || "#1d2150");
    const pintarVista = (src) => {
      vista.textContent = "";
      vista.append(el("img", { src: src || LOGO_DEFECTO, alt: "Logo actual" }));
    };
    pintarVista(ap.logo);

    const archivo = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", hidden: true });
    const estado = el("p", { class: "campo__ayuda" });
    archivo.addEventListener("change", async () => {
      const elegido = archivo.files && archivo.files[0];
      archivo.value = "";
      if (!elegido) return;
      estado.textContent = "Subiendo el logo…";
      try {
        const { base64, urlLocal } = await prepararLogo(elegido);
        const ruta = "images/juego/logo-" + Date.now().toString(36) + ".png";
        await llamarApi("POST", { ruta, base64 });
        ap.logo = "/" + ruta;
        pintarVista(urlLocal);
        cambio();
        estado.textContent = "Logo subido. Toca Publicar cambios para que aparezca en el juego.";
      } catch (e) {
        estado.textContent = "No se pudo subir el logo. " + e.message;
      }
    });

    caja.append(
      el("section", { class: "seccion" }, [
        el("h2", { class: "seccion__titulo", text: "Logo" }),
        el("p", {
          class: "seccion__ayuda",
          text: "Se muestra arriba en la pantalla de inicio y en la pantalla de juego, sobre el color de fondo. El juego ya trae el logo de Habla Libre. Si se sube otro, conviene que sea PNG con fondo transparente.",
        }),
        vista,
        el("div", { class: "fila-botones" }, [
          el("button", { class: "boton boton--principal", type: "button", text: "Cambiar el logo", onclick: () => archivo.click() }),
          ap.logo
            ? el("button", {
                class: "boton boton--texto boton--peligro",
                type: "button",
                text: "Volver al logo de Habla Libre",
                onclick: () => {
                  ap.logo = "";
                  cambio();
                  pintarPanel();
                },
              })
            : null,
          archivo,
        ]),
        estado,
      ])
    );

    // Colores
    const rejilla = el("div", { class: "colores" });
    COLORES.forEach((def) => {
      const selector = el("input", { type: "color", "aria-label": def.etiqueta });
      selector.value = /^#[0-9a-f]{6}$/i.test(ap[def.clave] || "") ? ap[def.clave] : def.base;
      selector.addEventListener("input", () => {
        ap[def.clave] = selector.value;
        if (def.clave === "colorFondo") vista.style.setProperty("--fondo-juego", selector.value);
        cambio();
      });
      rejilla.append(
        el("label", { class: "color" }, [
          selector,
          el("span", { class: "campo__etiqueta", text: def.etiqueta }),
          el("span", { class: "campo__ayuda", text: def.ayuda || selector.value }),
        ])
      );
    });

    caja.append(
      el("section", { class: "seccion" }, [
        el("h2", { class: "seccion__titulo", text: "Colores" }),
        el("p", {
          class: "seccion__ayuda",
          text: "Si Habla Libre tiene colores propios, cámbialos aquí. Las cartas usan letras del color de fondo, así que conviene que los colores de las cartas sean claros.",
        }),
        rejilla,
        el("p", {}, [
          el("button", {
            class: "boton boton--borde boton--chico",
            type: "button",
            text: "Volver a los colores originales",
            onclick: () => {
              COLORES.forEach((def) => (ap[def.clave] = def.base));
              cambio();
              pintarPanel();
            },
          }),
        ]),
      ])
    );
  }

  function prepararLogo(archivo) {
    return new Promise((resolver, rechazar) => {
      if (archivo.size > 12 * 1024 * 1024) {
        rechazar(new Error("La imagen pesa más de 12 MB."));
        return;
      }
      const urlLocal = URL.createObjectURL(archivo);
      const imagen = new Image();
      imagen.onload = () => {
        const maximo = 800;
        const escala = Math.min(1, maximo / Math.max(imagen.width, imagen.height));
        const lienzo = document.createElement("canvas");
        lienzo.width = Math.round(imagen.width * escala);
        lienzo.height = Math.round(imagen.height * escala);
        lienzo.getContext("2d").drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
        resolver({ base64: lienzo.toDataURL("image/png").split(",")[1], urlLocal });
      };
      imagen.onerror = () => rechazar(new Error("El archivo no parece ser una imagen."));
      imagen.src = urlLocal;
    });
  }

  /* ================= Respaldo ================= */

  function pintarRespaldo(caja) {
    const archivo = el("input", { type: "file", accept: "application/json,.json", hidden: true });
    archivo.addEventListener("change", async () => {
      const elegido = archivo.files && archivo.files[0];
      archivo.value = "";
      if (!elegido) return;
      try {
        const leido = JSON.parse(await elegido.text());
        if (!leido || !leido.mazos || !leido.textos) throw new Error("El archivo no es una copia del juego.");
        if (!confirm("Se reemplazarán todas las cartas y textos por los de la copia. Después tendrás que tocar Publicar cambios. ¿Continuar?")) return;
        datos = normalizar(leido);
        cambio();
        avisar("Copia cargada. Revisa y toca Publicar cambios.", "ok");
      } catch (e) {
        avisar("No se pudo leer la copia. " + e.message, "error");
      }
    });

    caja.append(
      el("section", { class: "seccion" }, [
        el("h2", { class: "seccion__titulo", text: "Copia de respaldo" }),
        el("p", {
          class: "seccion__ayuda",
          text: "Descarga un archivo con todas las cartas, textos y colores tal como están ahora en el editor. Si algún día algo sale mal, cargas ese archivo y publicas.",
        }),
        el("div", { class: "fila-botones" }, [
          el("button", {
            class: "boton boton--principal",
            type: "button",
            text: "Descargar copia",
            onclick: () => {
              const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
              const enlace = el("a", { href: URL.createObjectURL(blob), download: "juego-habla-libre-" + new Date().toISOString().slice(0, 10) + ".json" });
              document.body.append(enlace);
              enlace.click();
              enlace.remove();
            },
          }),
          el("button", { class: "boton boton--borde", type: "button", text: "Cargar una copia", onclick: () => archivo.click() }),
          archivo,
        ]),
      ])
    );
  }

  /* ================= Arranque ================= */

  $("#f-entrada").addEventListener("submit", entrar);
  $("#b-ver-clave").addEventListener("click", () => {
    const campo = $("#campo-clave");
    const ojo = $("#b-ver-clave");
    const mostrar = campo.type === "password";
    campo.type = mostrar ? "text" : "password";
    ojo.setAttribute("aria-pressed", String(mostrar));
    ojo.setAttribute("aria-label", mostrar ? "Ocultar la contraseña" : "Mostrar la contraseña");
    ojo.querySelector(".ojo-abierto").hidden = mostrar;
    ojo.querySelector(".ojo-cerrado").hidden = !mostrar;
    campo.focus();
  });
  $("#b-publicar").addEventListener("click", publicar);
  $("#b-descartar").addEventListener("click", descartar);
  $("#aviso-deshacer").addEventListener("click", () => {
    if (deshacer) deshacer();
    deshacer = null;
    $("#aviso").hidden = true;
  });
  $("#b-salir").addEventListener("click", () => {
    if (hayCambios() && !confirm("Tienes cambios sin publicar. ¿Salir de todos modos?")) return;
    publicado = JSON.stringify(datos);
    sessionStorage.removeItem("panel_clave");
    location.reload();
  });
  document.querySelectorAll("#pestanas button").forEach((b) => b.addEventListener("click", () => elegirPanel(b.dataset.panel)));

  if (clave) entrar();
})();
