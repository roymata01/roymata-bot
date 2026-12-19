// ============================================================
// FLUJO QUIERO — el embudo del INSTITUTO VITA (Generación 2)
// (dictado por Roy el 14-oct-2026 para el Método HÉROE; el 19-dic-2026
// Roy lo cambió: ya no lleva al curso grabado, lleva al Instituto)
//
// Video en IG/FB → comentan "QUIERO" → DM → link de /gen2 → dudas →
// inscripción, o puerta abierta si no pueden.
// OJO: los ids de los nodos se conservan (mandar-video, ya-lo-viste…)
// porque de ellos cuelgan los textos guardados en bot_flujos.
//
// La ESTRUCTURA (fases, ramas, orden) vive aquí en código.
// Los TEXTOS y NOTAS los edita Roy en /flujo y se guardan como
// overrides en la tabla bot_flujos (fila id='quiero').
// Cuando el bot se reconecte a este flujo, leerá los textos de
// ahí — lo que Roy edita ES lo que el bot dirá.
// ============================================================

export type NodoTipo = "disparador" | "bot" | "accion" | "fin";

export type NodoFlujo = {
  id: string;
  tipo: NodoTipo;
  titulo: string;
  /** Lo que dice el bot. "|||" separa burbujas (igual que en generate-reply). */
  texto: string;
  /** Regla de tiempo o condición, en lenguaje de Roy. */
  nota?: string;
};

export type RamaFlujo = {
  id: string;
  etiqueta: string; // lo que contestó la persona
  color: "verde" | "ambar" | "rojo" | "gris";
  nodos: NodoFlujo[];
  /** A dónde sigue esta rama cuando termina. */
  destino: string;
};

export type PasoFlujo =
  | { tipo: "nodo"; nodo: NodoFlujo }
  | { tipo: "decision"; id: string; pregunta: string; ramas: RamaFlujo[] };

export type FaseFlujo = {
  id: string;
  nombre: string;
  desc: string;
  pasos: PasoFlujo[];
};

// Overrides que guarda Roy: { [nodoId]: { texto?, nota? } }
export type OverridesFlujo = Record<string, { texto?: string; nota?: string }>;

export const FLUJO_QUIERO: FaseFlujo[] = [
  {
    id: "disparador",
    nombre: "El disparador",
    desc: "Roy sube el video y avisa: comenta QUIERO y te mando la info del Instituto VITA.",
    pasos: [
      {
        tipo: "nodo",
        nodo: {
          id: "comentario",
          tipo: "disparador",
          titulo: "Comentan QUIERO en el video",
          texto: "el bot detecta la palabra quiero en los comentarios del video (mayusculas o minusculas, da igual) y abre un mensaje directo con esa persona",
          nota: "solo en el video de la campaña, no en todos los posts",
        },
      },
    ],
  },
  {
    id: "primer-dm",
    nombre: "Primer mensaje directo",
    desc: "El bot abre la plática al momento. Sin vender, sin precio: solo ofrecer la info del Instituto.",
    pasos: [
      {
        tipo: "nodo",
        nodo: {
          id: "dm-inicial",
          tipo: "bot",
          titulo: "El DM de arranque",
          texto: "oyee {nombre}! vi que comentaste quiero en mi video ||| quieres que te pase la info del Instituto VITA? son 10 clases en vivo conmigo de Primeros Auxilios ;)",
          nota: "se manda al momento del comentario. va en UN solo DM (dos renglones): meta no deja mandar mas mensajes hasta que la persona conteste",
        },
      },
      {
        tipo: "nodo",
        nodo: {
          id: "reply-publico",
          tipo: "bot",
          titulo: "Respuesta pública al comentario (una al azar)",
          texto:
            "listo {nombre}, ya te lo mande por mensaje 📩 ||| ya te escribi por dm {nombre}, checa tus mensajes ||| te lo acabo de mandar al chat {nombre} 🙌 ||| revisa tus mensajes {nombre}, ya te lo envie ||| ya lo tienes en tus dm {nombre} 👀 ||| listo {nombre}! checa tus mensajes ||| {nombre} te lo mande por privado, no se te vaya a solicitudes ||| ya quedo {nombre}, te escribi por dm 💪 ||| checa el chat {nombre}, ahi te lo deje ||| enviado {nombre} 📩 revisa tus mensajes",
          nota: "justo despues de mandar el dm, el bot contesta el comentario en publico con UNA de estas (al azar). {nombre} se cambia por el nombre real sacado del @usuario; si no se le encuentra nombre, sale limpio sin nombre. cada burbuja es una version, agrega o quita las que quieras",
        },
      },
      {
        tipo: "decision",
        id: "d-contesta",
        pregunta: "que contesta?",
        ramas: [
          {
            id: "si-video",
            etiqueta: "dice que si",
            color: "verde",
            nodos: [
              {
                id: "mandar-video",
                tipo: "bot",
                titulo: "Le manda el link del Instituto",
                texto: "va, aqui te va ||| cursos.vitarescue.com.mx/gen2?f=bot ||| empezamos el viernes 8 de enero, ahi viene todo",
                nota: "la pagina ES la respuesta: ahi viene el video de roy, el temario, el precio y la inscripcion. si contesta solo 'va gracias', el bot SE CALLA — nada de querer la ultima palabra",
              },
            ],
            destino: "sigue en Seguimiento del video",
          },
          {
            id: "no-contesta-1",
            etiqueta: "no contesta",
            color: "gris",
            nodos: [
              {
                id: "insistida-1",
                tipo: "bot",
                titulo: "Insistida en dos tiempos",
                texto: "Brendaaa ||| te paso la info del instituto?",
                nota: "APAGADA desde el 19-dic (las insistidas automaticas no salen). antes: el grito del nombre a las 5 horas, la segunda linea 2 horas despues",
              },
            ],
            destino: "si contesta → le manda el video",
          },
          {
            id: "no-quiere",
            etiqueta: "dice que no",
            color: "rojo",
            nodos: [
              {
                id: "puerta-abierta",
                tipo: "bot",
                titulo: "Puerta abierta",
                texto: "va, no te preocupes ||| si un dia te interesa aqui ando",
                nota: "se respeta el no. nada de presionar a quien no pidio la info",
              },
            ],
            destino: "fin — contacto queda etiquetado",
          },
        ],
      },
    ],
  },
  {
    id: "seguimiento",
    nombre: "Seguimiento",
    desc: "Ya tiene el link del Instituto. El bot resuelve dudas como lo haría Roy: una pregunta a la vez.",
    pasos: [
      {
        tipo: "nodo",
        nodo: {
          id: "ya-lo-viste",
          tipo: "bot",
          titulo: "Primer seguimiento",
          texto: "ya pudiste ver la info?",
          nota: "APAGADO desde el 19-dic (las insistidas automaticas no salen). antes lo mandaba el sistema solo, unas 5 horas despues del link",
        },
      },
      {
        tipo: "nodo",
        nodo: {
          id: "que-te-parecio",
          tipo: "bot",
          titulo: "Si ya lo vio",
          texto: "que te parecio? ||| tienes alguna duda?",
          nota: "cuando la persona retoma la platica despues de ver la pagina. una burbuja y espera respuesta",
        },
      },
      {
        tipo: "nodo",
        nodo: {
          id: "cierre",
          tipo: "bot",
          titulo: "La pregunta de cierre",
          texto: "te animas a entrar?",
          nota: "directa y sin rodeos, cuando ya resolvio sus dudas",
        },
      },
      {
        tipo: "decision",
        id: "d-interes",
        pregunta: "que contesta?",
        ramas: [
          {
            id: "lo-quiere",
            etiqueta: "si, lo quiere",
            color: "verde",
            nodos: [
              {
                id: "inscripcion",
                tipo: "bot",
                titulo: "Acompañar la inscripción",
                texto: "va! ahi mismo en la pagina te inscribes, hasta abajo ||| cursos.vitarescue.com.mx/gen2?f=bot ||| cualquier cosa con tu inscripcion me dices",
                nota: "es el mismo link: la inscripcion esta en la pagina. si se traba o duda: recordarle la garantia de 7 dias",
              },
              {
                id: "felicitacion",
                tipo: "bot",
                titulo: "Cuando se detecta su compra",
                texto: "yaaa vi tu inscripcion {nombre}! bienvenido al metodo heroe 🙌 ||| checa tu correo, ahi esta tu acceso. empieza con el modulo 1 y cualquier duda aqui ando",
                nota: "SOLO para quien compro el curso grabado (metodo heroe) antes del cambio: la manda el sistema al detectar esa compra. para el instituto todavia no hay felicitacion automatica",
              },
            ],
            destino: "compra detectada → felicitación + fin de la presión",
          },
          {
            id: "objecion",
            etiqueta: "no puede (dinero, tiempo…)",
            color: "ambar",
            nodos: [
              {
                id: "entender",
                tipo: "bot",
                titulo: "Entender + un intento más",
                texto: "lo entiendo, no te preocupes ||| mira, si un viernes no puedes la clase queda grabada, y con tarjeta de credito lo puedes pagar hasta en 6 meses sin intereses ||| y tomas la primera clase y si en 7 dias sientes que no es para ti, te regreso tu dinero",
                nota: "UN solo intento mas. si cambia de opinion → link de la pagina. si sigue en no → puerta abierta",
              },
            ],
            destino: "si sigue en no → Puerta abierta",
          },
          {
            id: "no-contesta-2",
            etiqueta: "no contesta",
            color: "gris",
            nodos: [
              {
                id: "insistida-2",
                tipo: "bot",
                titulo: "Última insistida",
                texto: "oye, si pudiste ver la info? jaja",
                nota: "APAGADA desde el 19-dic (las insistidas automaticas no salen)",
              },
            ],
            destino: "sin respuesta → ahi se queda",
          },
        ],
      },
    ],
  },
  {
    id: "rescate",
    nombre: "Puerta abierta",
    desc: "No se inscribió: se respeta, sin prometer nada que no exista, y la puerta queda abierta.",
    pasos: [
      {
        tipo: "nodo",
        nodo: {
          id: "clase-gratis",
          tipo: "bot",
          titulo: "Si de plano no",
          texto: "va, no hay problema ||| si te animas aqui ando",
          nota: "desde el 19-dic ya NO se promete una clase gratis (no hay una programada). se respeta el no y ahi termina",
        },
      },
      {
        tipo: "nodo",
        nodo: {
          id: "guardar-dato",
          tipo: "accion",
          titulo: "Guardar en la base de interesados",
          texto: "si la persona deja su nombre y correo por su cuenta, el bot los guarda en la lista de interesados de vita",
          nota: "ya no se piden a cambio de una clase gratis",
        },
      },
      {
        tipo: "nodo",
        nodo: {
          id: "despedida",
          tipo: "fin",
          titulo: "Despedida",
          texto: "listo, te aviso ||| cualquier cosa aqui ando",
          nota: "se cierra con buena vibra y AQUI TERMINA: si la persona contesta 'gracias' o similar, el bot ya no dice nada",
        },
      },
    ],
  },
];

// Las reglas que aplican en TODO el flujo (ya viven en la
// personalización del bot; aquí solo se recuerdan).
export const REGLAS_DE_ORO = [
  "el precio del instituto SI se puede decir (solo el vigente del dia) y siempre con el link de la pagina",
  "cero preguntas sociales (nada de como estas, a que te dedicas)",
  "minusculas, sin acentos, typos de vez en cuando — como escribe roy",
  "mensajes de 1 linea, maximo 2",
  "solo escribe entre 9am y 10pm",
  "si sacan otro tema: un mensaje y de regreso al flujo",
  "una insistida a la vez, nunca dos preguntas juntas",
  "saber ACABAR: si la persona cierra con un gracias/ok, el bot no contesta — jamas busca la ultima palabra",
];

/** Aplica los textos editados por Roy encima de los default. */
export function aplicarOverrides(fases: FaseFlujo[], ov: OverridesFlujo): FaseFlujo[] {
  const parcha = (n: NodoFlujo): NodoFlujo => ({
    ...n,
    texto: ov[n.id]?.texto ?? n.texto,
    nota: ov[n.id]?.nota ?? n.nota,
  });
  return fases.map((f) => ({
    ...f,
    pasos: f.pasos.map((p) =>
      p.tipo === "nodo"
        ? { ...p, nodo: parcha(p.nodo) }
        : { ...p, ramas: p.ramas.map((r) => ({ ...r, nodos: r.nodos.map(parcha) })) }
    ),
  }));
}
