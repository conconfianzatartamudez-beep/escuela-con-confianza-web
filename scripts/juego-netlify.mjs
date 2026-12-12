// Arma la carpeta que se publica en hablalibre-juego.netlify.app, el sitio propio del
// juego de mesa de Habla Libre. Copia el juego de /juego/ y le indica que traiga las
// cartas, los textos y el logo de escuelaconconfianza.com (donde los guarda el editor).
//
// Uso:  node scripts/juego-netlify.mjs <carpeta-de-salida>
// Solo hay que volver a publicar en Netlify si cambian juego.js, juego.css, index.html
// o las imágenes. Los cambios de cartas y textos del editor se ven solos.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITIO = "https://hablalibre-juego.netlify.app";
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

for (const archivo of ["juego/juego.js", "juego/juego.css", "images/juego/icono.png", "images/juego/compartir.png"]) {
  copyFileSync(join(RAIZ, archivo), join(salida, archivo));
}

writeFileSync(
  join(salida, "netlify.toml"),
  `# Sitio del juego de mesa de Habla Libre. Se arma con scripts/juego-netlify.mjs
# del repositorio escuela-con-confianza-web; no se edita aquí.
[[headers]]
  for = "/*"
  [headers.values]
    X-Robots-Tag = "noindex"
[[headers]]
  for = "/index.html"
  [headers.values]
    Cache-Control = "public, max-age=0, must-revalidate"
`
);
console.log("Listo:", salida);
