// Textos y formatos que comparten la sección de invitaciones del contrato y la
// página pública de la persona invitada

export const TEXTO_PERMISO = {
  ver: "Solo ver los documentos",
  descargar: "Ver y descargar los documentos",
};

// El estado se muestra con texto (no solo con color) y en colores con contraste AA
export const ESTADO_INVITACION = {
  pendiente: { texto: "Pendiente", color: "info" },
  aceptada: { texto: "Aceptada", color: "success" },
  vencida: { texto: "Vencida", color: "default" },
  revocada: { texto: "Revocada", color: "error" },
};

export function fechaLegible(valor) {
  if (!valor) return "";
  return new Date(valor).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });
}

// Fechas de contrato (columna date): se muestra el día tal cual, sin zona horaria
export function diaLegible(valor) {
  if (!valor) return "";
  return String(valor).slice(0, 10).split("-").reverse().join("-");
}

// Los botones miden al menos 44 px de alto (WCAG 2.5.5) y usan texto grande
export const BOTON_GRANDE = { minHeight: 44, fontSize: "1rem", px: 2.5 };
