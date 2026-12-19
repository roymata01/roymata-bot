import { createAdminClient } from "@/lib/supabase/admin";
import { ingestInboundMessage } from "@/lib/inbox/ingest-inbound-message";
import { sendInviteFollowUpIfFirstReply } from "@/lib/inbox/send-invite-follow-up";
import { sendKeywordReplyIfMatch } from "@/lib/inbox/handle-keyword-reply";
import { handleCampaignReply } from "@/lib/inbox/handle-campaign-reply";
import { handleCotizacionWhatsApp } from "@/lib/inbox/handle-cotizacion-whatsapp";
import { handleQuieroDm } from "@/lib/inbox/handle-quiero-dm";
import { handleDeaDm } from "@/lib/inbox/handle-dea-dm";
import { handleConferenciaDm, avisarDatosConferencia, TAG_CONFERENCIA_PENDIENTE } from "@/lib/inbox/handle-conferencia-dm";
import { manejarRespuestaFlujoQuiero } from "@/lib/inbox/handle-flujo-quiero-respuesta";
import { checkEscalation } from "@/lib/ai/check-escalation";
import { royFollowsInstagramUser } from "@/lib/meta/check-roy-follows";
import { modoEventoHyroxActivo } from "@/lib/hyrox/config";
import { detectarFamiliarHyrox } from "@/lib/hyrox/detectar-familiar";
import { atenderFamiliarHyrox } from "@/lib/hyrox/atender-familiar";
import { classifyMessage } from "@/lib/ai/classify-message";
import { maybeCaptureQuoteRequest } from "@/lib/ai/extract-quote";
import { maybeCaptureListaEspera } from "@/lib/ai/capture-lista-espera";
import { maybeAvisarCierreARoy } from "@/lib/ai/avisar-cierre";
import { escalateConversation } from "@/lib/ai/escalate-conversation";
import { generateAiReply } from "@/lib/ai/generate-reply";
import { sendForChannel } from "@/lib/meta/send-message";
import { runWorkflows } from "@/lib/workflows/run-workflows";
import { paramedicoCobertura, manejarRespuestaCobertura } from "@/lib/inbox/handle-cobertura";
import { canalApagado } from "@/lib/inbox/canal-apagado";
import type { InboundMessage } from "@/lib/meta/types";

export async function processInboundMessage(
  msg: InboundMessage,
  // el webhook de WhatsApp ya lo guardó (mensajes de Roy que no eran para el publicador)
  yaIngerido?: Awaited<ReturnType<typeof ingestInboundMessage>>
) {
  const ingested = yaIngerido ?? (await ingestInboundMessage(msg));
  if (!ingested) return; // evento duplicado, ya procesado antes

  // Eco: mensaje que Roy mandó desde su app de IG/Messenger — solo se guarda para
  // que la conversación se vea completa; la IA no clasifica ni responde a lo suyo.
  if (msg.isEcho) return;

  const { contact, conversation, message } = ingested;

  // CONVOCATORIA DE COBERTURA (28-oct): si responde uno de los paramédicos
  // convocados, aviso inmediato a Roy y la IA fuera — va ANTES del candado
  // de ai_enabled para que TODOS sus mensajes avisen, no solo el primero.
  if (msg.channel === "whatsapp") {
    const paramedico = await paramedicoCobertura(msg.externalId);
    if (paramedico) {
      await manejarRespuestaCobertura({
        conversationId: conversation.id,
        nombre: paramedico,
        texto: msg.content ?? "(mensaje sin texto: foto, audio o sticker)",
      });
      return;
    }
  }

  // CONFERENCIA (24-nov): la escuela ya recibió la respuesta automática y
  // ahora contesta (normalmente con sus datos) -> alerta a Roy con lo
  // que escribió (solo si ya trae datos). Va ANTES del candado de ai_enabled: ese chat quedó con la
  // IA apagada a propósito y aun así Roy tiene que enterarse.
  if ((contact.tags ?? []).includes(TAG_CONFERENCIA_PENDIENTE)) {
    await avisarDatosConferencia({
      conversationId: conversation.id,
      contactId: contact.id,
      channel: msg.channel,
      messageCreatedAt: message.created_at as string,
    });
    return;
  }

  if (conversation.status !== "con_ia" || !conversation.ai_enabled) return;

  // La escalación (por palabra clave o por IA) y los workflows corren siempre,
  // esté pausada la IA o no — son seguridad/organización, no "la IA hablando".
  const escalatedByKeyword = await checkEscalation(conversation.id, msg.content);

  // MODO EVENTO HYROX (se prende con MODO_EVENTO_HYROX=true).
  // Durante el evento, la app de VITA RESCUE le manda alertas médicas a los
  // familiares desde este mismo número de WhatsApp. Cuando el familiar contesta
  // —angustiado— cae aquí, y el bot normal le ofrecería un curso. Este bloque lo
  // intercepta antes de todo: se identifica como sistema, confirma solo que su
  // familiar está siendo atendido y lo manda con el staff. Nada más.
  // Va DESPUÉS de la escalación a propósito: si además pidió auxilio con una
  // palabra clave de emergencia, la conversación queda marcada para Roy igual.
  if (modoEventoHyroxActivo() && msg.channel === "whatsapp") {
    const familiar = await detectarFamiliarHyrox({
      texto: msg.content,
      telefono: msg.externalId,
      conversationId: conversation.id,
    });
    if (familiar.esFamiliar) {
      console.log(`HYROX: familiar detectado (${familiar.motivo}); puesto: ${familiar.puesto ?? "desconocido"}`);
      // Pausa corta: no es momento de fingir que alguien teclea despacio.
      await new Promise((r) => setTimeout(r, 2000 + Math.random() * 2000));
      await atenderFamiliarHyrox({
        conversationId: conversation.id,
        contactId: contact.id,
        channel: msg.channel,
        externalId: msg.externalId,
        texto: msg.content,
        puesto: familiar.puesto,
      });
      return;
    }
  }

  if (escalatedByKeyword) return;

  // Cuenta de PRUEBA del propio Roy (7-oct): @rodrigo.mataa. El bot le contesta
  // aunque Roy la siga, y también con el bot PAUSADO — es como Roy prueba el
  // flujo QUIERO completo sin tocar a la audiencia real (14-oct).
  const CUENTA_PRUEBA_ROY = "727816726707180"; // IG @rodrigo.mataa
  const esCuentaPrueba = msg.channel === "instagram" && msg.externalId === CUENTA_PRUEBA_ROY;

  // APAGADOR TOTAL (Roy 12-oct): con is_paused, NINGÚN mensaje sale — ni la
  // IA ni los automáticos fijos (QUIERO, palabras clave, seguimiento de
  // comentario, campañas). El mensaje queda guardado y las alertas de
  // emergencia de arriba sí corrieron.
  {
    const { data: ajustes } = await createAdminClient()
      .from("assistant_settings").select("is_paused").eq("id", 1).single();
    if (ajustes?.is_paused && !esCuentaPrueba) return;
  }

  // Regla de Roy (2026-08-13): si Roy SIGUE a la persona en Instagram, es de su
  // círculo — el bot no se activa para nada (ni keyword, ni seguimiento, ni IA);
  // el mensaje solo queda guardado para que Roy conteste él. La escalación de
  // emergencias (arriba) sí corre incluso con amigos, por seguridad.
  // MATIZ del flujo QUIERO (caso Montse, 14-oct): a un amigo que comentó
  // QUIERO el bot SÍ le manda el video si contesta "si" (paso determinista,
  // más abajo) — pero JAMÁS le platica con la IA: sus chats son personales
  // y los contesta Roy.
  // Etiqueta "cuenta_prueba": Roy marca un contacto (p.ej. un amigo que lo
  // está ayudando a probar) para que el bot lo trate como lead NORMAL aunque
  // Roy lo siga. Quitarla al terminar la prueba.
  const esPruebaManual = (contact.tags ?? []).includes("cuenta_prueba");
  const enFlujoQuiero = (contact.tags ?? []).includes("flujo-quiero");
  const esSeguidoPorRoy =
    msg.channel === "instagram" &&
    !esCuentaPrueba &&
    !esPruebaManual &&
    (await royFollowsInstagramUser(msg.externalId));
  if (esSeguidoPorRoy && !enFlujoQuiero) return;

  // Pausa humana antes de cualquier respuesta automática: nadie contesta en 1
  // segundo. La escalación de emergencias ya corrió (esa sí es instantánea).
  await new Promise((r) => setTimeout(r, 8000 + Math.random() * 7000));

  // COALESCING (Roy 14-oct: "contesta como 2 veces lo mismo, o mensajes
  // retrasados"): si la persona manda varios mensajes seguidos, cada webhook
  // abre su propio run en paralelo. Solo el run del mensaje MÁS RECIENTE
  // contesta (con todo el contexto); los demás se descartan aquí.
  const llegoOtroMensaje = async (): Promise<boolean> => {
    const { data } = await createAdminClient()
      .from("messages")
      .select("id")
      .eq("conversation_id", conversation.id)
      .eq("direction", "in")
      .gt("created_at", message.created_at as string)
      .limit(1);
    return !!data?.length;
  };
  if (await llegoOtroMensaje()) return;

  // "gracias"/"enterado" al recordatorio de campaña de WhatsApp -> siembra la
  // semilla del certificado (sin precios) y abre la puerta para el día de clase.
  if (msg.channel === "whatsapp") {
    const respondido = await handleCampaignReply(conversation.id, contact.id, msg.externalId, msg.content);
    if (respondido) return;
  }

  // "Quiero mi cotización S####" (botón del correo de cotización) -> se le
  // manda su PDF al instante y la conversación queda ligada al CRM.
  const cotizacionEnviada = await handleCotizacionWhatsApp(
    conversation.id, contact.id, msg.channel, msg.externalId, msg.content
  );
  if (cotizacionEnviada) return;

  // "CONFERENCIA" por mensaje directo (reel "Contrata a Roy Mata", 24-nov):
  // respuesta fija aprobada por Roy + alerta a su WhatsApp + chat "Por
  // atender" sin IA. Va antes de los flujos QUIERO/DEA: aplica a cualquiera.
  const conferencia = await handleConferenciaDm(conversation.id, contact.id, msg.channel, msg.externalId, msg.content);
  if (conferencia) return;

  // APAGADOR POR CANAL (Roy 19-dic): Instagram y Facebook apagados — de aquí
  // para abajo (QUIERO, DEA, palabra clave, seguimiento, IA) no sale nada por
  // esos canales. Lo de arriba (emergencias, CONFERENCIA para escuelas) sí.
  if (canalApagado(msg.channel) && !esCuentaPrueba) return;

  // FLUJO QUIERO del Método HÉROE (14-oct): quien entró por el comentario
  // QUIERO trae la etiqueta del flujo — su "si" corto al ofrecimiento manda
  // el VIDEO determinista (sin dejar que la IA improvise); lo demás lo lleva
  // la IA con el playbook del flujo. A estos contactos NO les aplica el
  // handleQuiero viejo (ese es del CTA de la Gen 2).
  if (enFlujoQuiero) {
    const videoEnviado = await manejarRespuestaFlujoQuiero(
      conversation.id, contact.id, msg.channel, msg.externalId, msg.content
    );
    if (videoEnviado) return;
    // Amigos de Roy: hasta aquí llega el bot — el video si dijeron "si", y
    // todo lo demás lo contesta Roy en persona.
    if (esSeguidoPorRoy) return;
  } else {
    // "QUIERO" por mensaje directo (CTA del video del Método HÉROE) -> entra
    // al flujo: video de una vez + etiqueta. Reemplaza al handler viejo de
    // la Gen 2 (handleQuiero), que queda fuera del pipeline.
    const quiso = await handleQuieroDm(conversation.id, contact.id, msg.channel, msg.externalId, msg.content);
    if (quiso) return;
    // "DEA" por mensaje directo (CTA del video de la masterclass) -> entra
    // al flujo: link de registro de una vez + etiqueta.
    const deaDm = await handleDeaDm(conversation.id, contact.id, msg.channel, msg.externalId, msg.content);
    if (deaDm) return;
  }

  // Palabra clave ("responde CURSO a esta historia") -> link de registro,
  // determinista. Va antes del seguimiento: si responden "curso" a la
  // invitación, el link es mejor respuesta que el "Holaa".
  const keywordMatched = await sendKeywordReplyIfMatch(conversation.id, msg.channel, contact.id, msg.externalId, msg.content);
  if (keywordMatched) return;

  // Primera respuesta a la invitación por comentario -> seguimiento fijo
  // ("Holaa" + pregunta de registro), sin clasificador. Luego sigue la IA normal.
  const followedUp = await sendInviteFollowUpIfFirstReply(conversation.id, msg.channel, contact.id, msg.externalId);
  if (followedUp) return;

  const { blockAiReply } = await runWorkflows({
    conversationId: conversation.id,
    contactId: contact.id,
    messageId: message.id,
    channel: msg.channel,
    content: msg.content,
  });
  if (blockAiReply) return;

  // SABER ACABAR LA PLÁTICA (Roy 14-oct): "el bot siempre quiere ser el
  // último mensaje y no". Si la persona cierra ("va gracias", "ok luego lo
  // veo", un 👍), el bot se queda CALLADO — el seguimiento sale horas
  // después por el cron de insistidas, no al instante.
  {
    const { esCierreDePlatica } = await import("@/lib/flujo/quiero");
    if (esCierreDePlatica(msg.content)) return;
  }

  const category = await classifyMessage(conversation.id, msg.content);
  if (category === "emergencia") {
    await escalateConversation(conversation.id);
    return;
  }
  // Los mensajes personales se quedan callados en TODOS los canales para que
  // Roy conteste él. (La excepción "Messenger contesta todo" se quitó el
  // 2026-08-13 a pedido de Roy: el bot le estaba contestando conversaciones
  // personales.)
  // EXCEPCIÓN 2026-09-25: si la plática la ABRIÓ EL BOT con el DM por
  // comentario, no es un chat personal de Roy — es un lead a mitad del
  // abreplática ("me tocó vivir un accidente…" suena personal pero ES la
  // plática que el bot mismo inició). Reporte de Roy: "ya te contestan en
  // IG y no les estás siguiendo la plática".
  if (category === "personal") {
    const supabaseExcepcion = createAdminClient();
    const [{ data: abiertaPorBot }, { data: enLista }] = await Promise.all([
      supabaseExcepcion.from("comment_invites").select("id").eq("conversation_id", conversation.id).limit(1),
      // Quien mandó QUIERO (CTA del video) está a mitad del embudo de la
      // Gen 2 — "sería mi primera vez" suena personal pero ES la plática.
      supabaseExcepcion.from("lista_espera_gen2").select("id").eq("conversation_id", conversation.id).limit(1),
    ]);
    if (!abiertaPorBot?.length && !enLista?.length && !enFlujoQuiero) return;
    // "Solo lo importante" (Roy 14-oct): aunque la plática la haya abierto el
    // bot, lo personal solo pasa si trae algo del EMBUDO (pains, dudas,
    // objeciones, datos). Coqueteos, chistes y temas ajenos = silencio.
    const { esRelevanteAlEmbudo } = await import("@/lib/ai/es-relevante-embudo");
    if (!(await esRelevanteAlEmbudo(conversation.id, msg.content))) return;
  }

  // Cotizaciones grupales (empresa/escuela): detecta y junta los datos del
  // cliente en quote_requests para el apartado "Cotizaciones" del panel.
  // Nunca lanza — un fallo aquí no frena la respuesta.
  await maybeCaptureQuoteRequest(conversation.id, contact.id, msg.content);

  // Lista de espera / base de interesados: captura a quien quiere inscribirse
  // o aceptó que le avisen de la clase gratis. En el flujo QUIERO corre
  // SIEMPRE (el rescate del dato pide nombre+correo). Igual: nunca lanza.
  await maybeCaptureListaEspera(conversation.id, contact.id, msg.channel, msg.content, enFlujoQuiero);

  // Si quiere CERRAR (confirmar, agendar, pagar, que Roy le llame), alerta al
  // WhatsApp personal de Roy — la IA no puede prometer "Roy te contacta" sin
  // que a Roy le suene el cel. Corre aunque la IA esté pausada; nunca lanza.
  await maybeAvisarCierreARoy(conversation.id, contact.id, msg.channel, msg.content);

  const supabaseCheck = createAdminClient();
  const { data: settings } = await supabaseCheck
    .from("assistant_settings")
    .select("is_paused")
    .eq("id", 1)
    .single();
  // apagado de emergencia: guarda el mensaje, no genera ni envía respuesta
  // (la cuenta de prueba de Roy sí pasa, para probar el flujo en pausa)
  if (settings?.is_paused && !esCuentaPrueba) return;

  const { mensajes, replyText } = await generateAiReply(conversation.id, msg.channel, contact.id);
  if (!replyText || mensajes.length === 0) return;

  const supabase = createAdminClient();

  // Generar la respuesta tomó segundos: si mientras tanto la persona volvió a
  // escribir, esta respuesta ya nació vieja — se tira y contesta el run nuevo.
  if (await llegoOtroMensaje()) {
    await supabase.from("messages").delete().in("id", mensajes.map((m) => m.messageId));
    return;
  }

  // MODO PRUEBA DE AUDIOS (Roy, 1-oct-2026): solo contactos con la etiqueta
  // "audio_prueba" (las cuentas del propio Roy). Cada 5.º mensaje suyo, la
  // respuesta sale como nota de voz con su clon en vez de texto — para
  // evaluar calidad antes de activar audios con clientes reales. Si el
  // audio falla o la respuesta trae un link, cae al texto normal.
  if ((contact.tags ?? []).includes("audio_prueba") && !/https?:\/\//.test(replyText)) {
    const { count } = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversation.id)
      .eq("direction", "in");
    if (count && count % 2 === 0) {
      try {
        const { enviarAudioRespuesta } = await import("@/lib/voz/enviar-audio-respuesta");
        const metaId = await enviarAudioRespuesta(msg.channel, msg.externalId, replyText);
        await supabase
          .from("messages")
          .update({ status: "sent", meta_message_id: metaId, content: `🎙️ (audio) ${replyText}` })
          .eq("id", mensajes[0].messageId);
        if (mensajes.length > 1) {
          await supabase.from("messages").delete().in("id", mensajes.slice(1).map((m) => m.messageId));
        }
        return;
      } catch (e) {
        console.error("Audio de prueba falló; va en texto:", e);
      }
    }
  }
  for (const [i, mensaje] of mensajes.entries()) {
    // Si la persona escribió durante la pausa entre burbujas, las burbujas
    // restantes se tiran — el run nuevo contesta con el contexto completo.
    if (i > 0 && (await llegoOtroMensaje())) {
      await supabase.from("messages").delete().in("id", mensajes.slice(i).map((m) => m.messageId));
      break;
    }
    // Burbuja-marcador "[AUDIO:curso]" = mandar la nota de voz REAL de Roy
    const { markerAudio, enviarAudioPregrabado, AUDIOS_ROY, AUDIOS_RETIRADOS } = await import("@/lib/voz/audios-pregrabados");
    const audioKey = markerAudio(mensaje.text);
    // Audio retirado (hablan del curso grabado) o marcador desconocido: la
    // burbuja se tira, nunca se manda el marcador como texto.
    if ((audioKey && AUDIOS_RETIRADOS.has(audioKey)) || (!audioKey && /^\[AUDIO:/i.test(mensaje.text.trim()))) {
      await supabase.from("messages").delete().eq("id", mensaje.messageId);
      continue;
    }
    if (audioKey) {
      try {
        const metaId = await enviarAudioPregrabado(msg.channel, msg.externalId, audioKey);
        await supabase
          .from("messages")
          .update({ status: "sent", meta_message_id: metaId, content: `🎙️ (audio de Roy) ${AUDIOS_ROY[audioKey]}` })
          .eq("id", mensaje.messageId);
      } catch (error) {
        // sin fallback a texto: un marcador como texto se vería roto
        console.error(`Audio pregrabado ${audioKey} falló:`, error);
        await supabase.from("messages").delete().eq("id", mensaje.messageId);
      }
      if (i < mensajes.length - 1) await new Promise((r) => setTimeout(r, 20_000));
      continue;
    }
    try {
      const metaMessageId = await sendForChannel(msg.channel, msg.externalId, mensaje.text);
      await supabase.from("messages").update({ status: "sent", meta_message_id: metaMessageId }).eq("id", mensaje.messageId);
    } catch (error) {
      console.error(`Error enviando respuesta de IA por ${msg.channel}:`, error);
      await supabase.from("messages").update({ status: "failed" }).eq("id", mensaje.messageId);
      break; // si falla uno, no mandar los siguientes fuera de orden
    }
    // pausa larga entre burbujas (pedido de Roy): como si estuviera tecleando
    if (i < mensajes.length - 1) await new Promise((r) => setTimeout(r, 20_000));
  }
}
