// APAGADOR POR CANAL (Roy 19-dic-2026).
// Mientras un canal esté en CANALES_APAGADOS el bot NO manda nada por ahí: ni
// la IA, ni el flujo QUIERO, ni invitaciones por comentario. Los mensajes que
// llegan se siguen guardando en la bandeja y las alertas de emergencia a Roy
// siguen corriendo. La cuenta de prueba de Roy (@rodrigo.mataa) sí pasa.
//
// 19-dic 10:09 am: Instagram y Facebook APAGADOS ("apaga el bot de instagram y
// facebook"). 19-dic mediodía: PRENDIDOS otra vez con los textos nuevos que
// llevan al Instituto VITA (Roy: "si prendelo con esos textos").
// Para apagar un canal: agregarlo a la lista ("instagram", "messenger",
// "whatsapp") y publicar.
export const CANALES_APAGADOS: readonly string[] = [];

export function canalApagado(channel: string | null | undefined): boolean {
  return !!channel && CANALES_APAGADOS.includes(channel);
}

// INSISTIDAS AUTOMÁTICAS (el cron de cada hora: grito del nombre, "ya pudiste
// ver el video?", insistida con IA y la nota de voz de seguimiento): APAGADAS
// en todos los canales. Sus textos y el audio hablan del video del curso
// grabado (Método HÉROE), que ya no se ofrece. Se prenden cuando Roy apruebe
// la versión del Instituto.
export const INSISTIDAS_ACTIVAS = false;
