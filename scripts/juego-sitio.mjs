// Arma la carpeta que se publica en hablalibre-juego.pages.dev, el sitio propio del juego
// de mesa de Habla Libre (proyecto "hablalibre-juego" de Cloudflare Pages, subido con
// wrangler, sin conexión a Git). Copia el juego de /juego/ y le indica que traiga las
// cartas, los textos y el logo de escuelaconconfianza.com, donde los guarda el editor.
//
// Uso:
//   node scripts/juego-sitio.mjs <carpeta-de-salida>
//   npx wrangler pages deploy <carpeta-de-salida> --project-name hablalibre-juego --branch main
//
// Solo hay que volver a publicar si cambian juego/juego.js, juego/juego.css,
// juego/index.html o las imágenes. Los cambios de cartas y textos del editor se ven solos.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITIO = process.env.JUEGO_SITIO || "https://hablalibre-juego.pages.dev";
const ORIGEN = "https://escuelaconconfianza.com";
const salida = process.argv[2];
if (!salida) {
  console.error("Falta la carpeta de salida.");
  process.exit(1);
}

rmSync(salida, { recursive: true, force: true });
for (const carpeta of ["juego", "images/juego"]) mkdirSync(join(salida, carpeta), { recursive: true });

let html = readFileSync(join(RAIZ, "juego/index.html"), "utf8");
html = html
  .replaceAll("https://escuelaconconfianza.com/juego/", SITIO + "/")
  .replaceAll("https://escuelaconconfianza.com/images/", SITIO + "/images/")
  .replace(
    '<script src="/juego/juego.js',
    `<script>window.JUEGO_ORIGEN = "${ORIGEN}";</script>\n  <script src="/juego/juego.js`
  );
if (html.includes("escuelaconconfianza.com/juego") || html.includes("escuelaconconfianza.com/images")) {
  throw new Error("Quedó una dirección de la Escuela en el index.html del juego.");
}
writeFileSync(join(salida, "index.html"), html);

for (const archivo of ["juego/juego.js", "juego/juego.css", "images/juego/icono.png", "images/juego/icono-512.png", "images/juego/compartir.png", "images/juego/logo-habla-libre.png"]) {
  copyFileSync(join(RAIZ, archivo), join(salida, archivo));
}

writeFileSync(
  join(salida, "_headers"),
  `# Sitio del juego de mesa de Habla Libre. Se arma con scripts/juego-sitio.mjs
# del repositorio escuela-con-confianza-web; no se edita aquí.
/*
  X-Robots-Tag: noindex
/
  Cache-Control: public, max-age=0, must-revalidate
/juego/*
  Cache-Control: public, max-age=300
`
);
console.log("Listo:", salida);
