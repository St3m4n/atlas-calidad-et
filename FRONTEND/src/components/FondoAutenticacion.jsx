import fondoAvif960 from "../assets/bg-registro-960.avif";
import fondoAvif1600 from "../assets/bg-registro-1600.avif";
import fondoWebp960 from "../assets/bg-registro-960.webp";
import fondoWebp1600 from "../assets/bg-registro-1600.webp";

/**
 * Imagen decorativa de fondo para las pantallas de inicio de sesión y registro.
 *
 * OBS-02 (Lighthouse móvil): antes era un JPG de 660 KB como background-image
 * sin dimensiones. Ahora:
 *  - se sirve en AVIF/WebP con dos anchos (960 y 1600 px) y srcset;
 *  - tiene width/height declarados para evitar saltos de diseño;
 *  - en móvil (< md) el contenedor está oculto y la imagen es lazy, por lo que
 *    el navegador ni siquiera la descarga (en móvil el formulario ocupa todo).
 *  - usa z-0 (antes -z-10): con fondo en <html> (index.css) el fondo blanco del
 *    <body> quedaba encima de una capa con z-index negativo y la imagen no se
 *    veía. El panel del formulario (z-10) queda por encima.
 */
export default function FondoAutenticacion() {
  return (
    <picture
      aria-hidden="true"
      className="hidden md:block fixed inset-0 w-full h-full z-0"
    >
      <source
        type="image/avif"
        srcSet={`${fondoAvif960} 960w, ${fondoAvif1600} 1600w`}
        sizes="100vw"
      />
      <source
        type="image/webp"
        srcSet={`${fondoWebp960} 960w, ${fondoWebp1600} 1600w`}
        sizes="100vw"
      />
      <img
        src={fondoWebp1600}
        alt=""
        width={1920}
        height={1276}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover object-center"
      />
    </picture>
  );
}
