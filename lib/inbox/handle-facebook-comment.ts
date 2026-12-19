import { canalApagado } from "@/lib/inbox/canal-apagado";
import { comentarioRelacionadoConClase } from "@/lib/ai/comment-relevance";
import { createAdminClient } from "@/lib/supabase/admin";
import { conRef } from "@/lib/meta/link-ref";
import { replyToFacebookComment, respuestaPublicaAleatoria } from "@/lib/meta/reply-to-comment";
import { sendMessengerPrivateReply } from "@/lib/meta/send-private-reply";
import type { FacebookComment } from "@/lib/meta/parse-feed-comment-webhook";

// {nombre} -> primer nombre del comentarista (Facebook sí manda el nombre real,
// a diferencia de Instagram que solo da el @usuario). Sin nombre, el marcador
// se quita limpio junto con el espacio que lo precede.
function personalizeInvite(text: string, name: string | null): string {
  const firstName = name?.trim().split(/\s+/)[0];
  if (firstName) return text.replaceAll("{nombre}", firstName);
  return text.replace(/\s*\{nombre\}/g, "");
}

// ¿Está en la lista de gente que Roy sigue/conoce? A ellos el bot jamás les
// abre plática (Meta no deja preguntar "¿yo sigo a esta persona?", así que
// la lista se mantiene a mano en comment_dm_excluidos). Si la tabla no
// existe aún, falla abierto: no bloquea el DM.
export async function estaExcluido(
  supabase: ReturnType<typeof createAdminClient>,
  channel: string,
  username: string | null | undefined
): Promise<boolean> {
  if (!username) return false;
  try {
    const { data } = await supabase
      .from("comment_dm_excluidos")
      .select("id")
      .eq("username", username.toLowerCase().replace(/^@/, ""))
      .in("channel", [channel, "ambos"])
      .limit(1);
    return !!data?.length;
  } catch {
    return false;
  }
}

// Espejo de handle-instagram-comment pero para comentarios en posts de la
// Página de Facebook: un solo DM por persona, nunca a la propia Página,
// respeta el apagado de emergencia y el switch de Personalización.
// ESTRATEGIA 2026-09-23 (pedido de Roy): el DM es un ABREPLÁTICA para
// TODO comentario (ya sin filtro de relevancia) — la venta del Instituto
// la hace la IA dentro de la conversación, no este primer mensaje.
export async function handleFacebookComment(comment: FacebookComment) {
  if (comment.userId === process.env.FB_PAGE_ID) return; // respuestas de la propia Página

  const supabase = createAdminClient();

  const { data: settings } = await supabase.from("assistant_settings").select("*").eq("id", 1).single();
  const config = settings as { comment_dm_enabled?: boolean; comment_dm_text?: string; is_paused?: boolean } | null;
  if (!config?.comment_dm_enabled || !config.comment_dm_text || config.is_paused || canalApagado("messenger")) return;

  // Gente que Roy sigue/conoce: sin DM
  if (await estaExcluido(supabase, "messenger", comment.userName)) return;

  const { data: invite, error: insertError } = await supabase
    .from("comment_invites")
    .insert({
      channel: "messenger",
      comment_id: comment.commentId,
      media_id: comment.postId,
      ig_user_id: comment.userId, // id de usuario del canal; la columna se llama así por Instagram
      username: comment.userName,
      comment_text: comment.text,
      status: "pending",
    })
    .select()
    .single();

  if (insertError) {
    if (insertError.code === "23505") return; // ya invitado antes
    throw insertError;
  }

  // el link lleva el ref de la invitación: si esta persona se registra, el
  // registro queda ligado a este DM (atribución del bot)
  const texto = conRef(personalizeInvite(config.comment_dm_text, comment.userName), `ci_${invite.id}`);
  try {
    let resultado;
    try {
      resultado = await sendMessengerPrivateReply(comment.commentId, texto);
    } catch {
      // Meta a veces responde 500 transitorio; un solo reintento lo suele salvar
      await new Promise((r) => setTimeout(r, 3000));
      resultado = await sendMessengerPrivateReply(comment.commentId, texto);
    }
    await supabase.from("comment_invites").update({ status: "sent" }).eq("id", invite.id);

    // La API de perfiles de Messenger está bloqueada sin revisión de Meta, pero
    // aquí tenemos el nombre real (del comentario) y el PSID (de la respuesta):
    // se guarda el contacto ya con nombre para que la bandeja no muestre números.
    if (resultado.recipientId) {
      const { data: contacto } = await supabase
        .from("contacts")
        .upsert(
          {
            channel: "messenger",
            external_id: resultado.recipientId,
            ...(comment.userName ? { display_name: comment.userName } : {}),
          },
          { onConflict: "channel,external_id" }
        )
        .select()
        .single();
      if (contacto) {
        const { data: conversacion } = await supabase
          .from("conversations")
          .upsert({ contact_id: contacto.id, channel: "messenger" }, { onConflict: "contact_id,channel" })
          .select()
          .single();
        if (conversacion) {
          await supabase.from("comment_invites").update({ conversation_id: conversacion.id }).eq("id", invite.id);
        }
      }
    }

    // Respuesta pública al comentario, solo si tiene que ver con la clase
    // (regla de Roy). Requiere pages_manage_engagement en el token — si aún
    // no está, falla silencioso y el DM ya salió igual.
    try {
      if (await comentarioRelacionadoConClase(comment.text)) {
        await replyToFacebookComment(comment.commentId, respuestaPublicaAleatoria());
      }
    } catch (error) {
      console.error("Error en respuesta pública de Facebook:", error);
    }
  } catch (error) {
    // no se relanza: un DM fallido no debe hacer que Meta reintente el webhook
    console.error(`Error enviando invitación por comentario de Facebook a ${comment.userName}:`, error);
    await supabase.from("comment_invites").update({ status: "failed", error: String(error) }).eq("id", invite.id);
  }
}
