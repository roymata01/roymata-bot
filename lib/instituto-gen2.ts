// INSTITUTO VITA · GENERACIÓN 2 — a dónde manda el bot a TODOS desde el
// 19-dic-2026 (orden de Roy: "apaga lo de quiero y llevarlos al curso grabado
// de método héroe y a todos llévalos al instituto vita").
// Las fechas y precios son los mismos de la página (/gen2, lib/gen2.ts del
// repo de cursos). Si cambian allá, se cambian aquí.

/** Link que manda el bot (la marca f=bot deja ver en cada venta que vino de aquí). */
export const GEN2_LINK = "cursos.vitarescue.com.mx/gen2?f=bot";

const PRECIO_LANZAMIENTO = "$2,900";
const PRECIO_NORMAL = "$3,900";
// CDMX = UTC-6 todo el año.
const CIERRE_LANZAMIENTO_UTC = "2026-12-21T05:59:59Z"; // domingo 20-dic 11:59 pm
const INSCRIPCIONES_CIERRAN_UTC = "2027-01-01T05:59:59Z"; // jueves 31-dic 11:59 pm
const PRIMERA_CLASE_UTC = "2027-01-09T01:00:00Z"; // viernes 8-ene 7:00 pm

/** Bloque que va al FINAL del system prompt: lo que es verdad HOY (precio y si hay inscripciones). */
export function datosGen2Hoy(ahora: Date = new Date()): string {
  const t = ahora.getTime();
  const hoy = new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(ahora);

  let estado: string;
  if (t <= new Date(CIERRE_LANZAMIENTO_UTC).getTime()) {
    estado = `- PRECIO HOY: ${PRECIO_LANZAMIENTO} MXN (IVA incluido), un solo pago. Ese precio es hasta el domingo 20 de diciembre a las 11:59 pm (hora CDMX); despues sube a ${PRECIO_NORMAL} MXN.
- Las inscripciones estan ABIERTAS y cierran el jueves 31 de diciembre.`;
  } else if (t <= new Date(INSCRIPCIONES_CIERRAN_UTC).getTime()) {
    estado = `- PRECIO HOY: ${PRECIO_NORMAL} MXN (IVA incluido), un solo pago. El precio de ${PRECIO_LANZAMIENTO} YA TERMINO (fue hasta el domingo 20 de diciembre): no lo ofrezcas ni lo prometas.
- Las inscripciones estan ABIERTAS y cierran el jueves 31 de diciembre a las 11:59 pm (hora CDMX).`;
  } else if (t <= new Date(PRIMERA_CLASE_UTC).getTime()) {
    estado = `- Las inscripciones de la Generacion 2 estan CERRADAS (cerraron el jueves 31 de diciembre). NO des precio ni digas que se puede pagar.
- A quien quiera entrar: que deje su correo en la pagina (${GEN2_LINK}) y se le avisa si se abre un lugar. No prometas que se va a abrir ni des fechas.`;
  } else {
    estado = `- La Generacion 2 YA EMPEZO (viernes 8 de enero de 2027) y sus inscripciones estan cerradas. NO des precio ni links de pago.
- A quien quiera entrar: que deje su correo en la pagina (${GEN2_LINK}) y se le avisa cuando abra la proxima generacion. No des fechas de la proxima.`;
  }

  return `

## DATOS DE HOY DEL INSTITUTO VITA (mandan sobre cualquier otra cosa que diga arriba)
Hoy es ${hoy} (hora de Ciudad de Mexico).
${estado}
- El unico link que mandas para el Instituto es: ${GEN2_LINK}
- El curso grabado (Metodo Heroe) YA NO se ofrece: nunca mandes links de /heroe ni hables de "el video" o "la mini clase".
- La masterclass gratis "Salva la Navidad" YA PASO (fue el domingo 13 de diciembre) y su repeticion ya no esta disponible. Aunque en el historial aparezca su invitacion o su link, NUNCA mandes cursos.vitarescue.com.mx/masterclass ni le digas a nadie que se registre o que revise su correo de registro. Si alguien habla de ella o dice que se registro: dile en corto que esa clase ya fue, y que lo que esta abierto ahorita es el Instituto VITA, con el link de arriba.`;
}
