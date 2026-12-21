import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createAnthropicClient } from "@/lib/anthropic";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Generador de material del Instituto VITA (cursos.vitarescue.com.mx): con la
// transcripción de una clase del Nivel 2 arma el BORRADOR de examen y tarea
// que Roy aprueba desde el admin (pedido de Roy, 20-dic-2026). El portal arma
// el prompt y valida/guarda el resultado; aquí solo se llama al modelo, porque
// la clave de Anthropic vive en este proyecto.
//
// A diferencia de chat-portal (respuestas cortas, 60 s), aquí entra una
// transcripción de ~2 h y sale un JSON largo: más tokens, más tiempo, esfuerzo
// alto y salida estructurada con el esquema que manda el portal.

const MODELO = process.env.MATERIAL_MODEL || "claude-opus-5-5";
const ESFUERZOS = ["medium", "high", "xhigh"] as const;

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body.system !== "string" || typeof body.mensaje !== "string" || typeof body.esquema !== "object" || !body.esquema) {
    return NextResponse.json({ error: "Faltan system, mensaje o esquema" }, { status: 400 });
  }
  const esfuerzo = ESFUERZOS.includes(body.esfuerzo) ? (body.esfuerzo as (typeof ESFUERZOS)[number]) : "high";

  const anthropic = createAnthropicClient();
  try {
    const usaRespaldo = MODELO === "claude-opus-5-5";
    // Streaming: la respuesta puede tardar minutos y así no se corta la conexión.
    const stream = anthropic.beta.messages.stream({
      model: MODELO,
      max_tokens: 32000,
      system: body.system,
      messages: [{ role: "user", content: body.mensaje }],
      output_config: { effort: esfuerzo, format: { type: "json_schema", schema: body.esquema } },
      ...(usaRespaldo
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: [{ model: "claude-opus-4-8" }] }
        : {}),
    });
    const resp = await stream.finalMessage();

    if (resp.stop_reason === "refusal") {
      return NextResponse.json({ error: "El modelo declinó generar este material", stop_reason: resp.stop_reason }, { status: 422 });
    }
    if (resp.stop_reason === "max_tokens") {
      return NextResponse.json({ error: "La respuesta quedó incompleta (límite de tokens)", stop_reason: resp.stop_reason }, { status: 422 });
    }
    const texto = resp.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    let json: unknown;
    try {
      json = JSON.parse(texto);
    } catch {
      return NextResponse.json({ error: "La respuesta no fue JSON válido", texto: texto.slice(0, 500) }, { status: 422 });
    }

    return NextResponse.json({ json, stop_reason: resp.stop_reason, usage: resp.usage, model: resp.model });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "saturado" }, { status: 429 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error("generar-material: error de la API", error.status, error.message);
      return NextResponse.json({ error: `api ${error.status}: ${error.message.slice(0, 200)}` }, { status: 502 });
    }
    console.error("generar-material: error inesperado", error);
    return NextResponse.json({ error: "error interno" }, { status: 500 });
  }
}
