// APAGADOR POR CANAL (Roy 19-dic-2026: "apaga el bot de instagram y facebook").
// Mientras un canal esté en esta lista el bot NO manda nada por ahí: ni la IA,
// ni el flujo QUIERO (Método HÉROE), ni DEA (masterclass), ni invitaciones por
// comentario, ni insistidas. Los mensajes que llegan se siguen guardando en la
// bandeja y las alertas de emergencia a Roy siguen corriendo.
// WhatsApp NO está en la lista: cotizaciones, publicador y alertas siguen igual.
// La cuenta de prueba de Roy (@rodrigo.mataa) sí pasa, para probar antes de prender.
// Para volver a prender un canal: quitarlo de la lista y publicar.
export const CANALES_APAGADOS: readonly string[] = ["instagram", "messenger"];

export function canalApagado(channel: string | null | undefined): boolean {
  return !!channel && CANALES_APAGADOS.includes(channel);
}
