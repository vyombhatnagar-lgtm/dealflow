import { FALLBACK, heuristicInterpret, InterpretationSchema, Interpreter, makeClaudeInterpreter, SYSTEM } from "./interpret";

/** Keys come ONLY from the environment (never the UI, never logged). Comma/newline separated list, or a single key. */
export function openRouterKeys(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = [env.OPENROUTER_API_KEYS, env.OPENROUTER_API_KEY].filter(Boolean).join(",");
  return [...new Set(raw.split(/[,\n]/).map((k) => k.trim()).filter(Boolean))];
}
export function openRouterModels(env: NodeJS.ProcessEnv = process.env): string[] {
  const m = (env.OPENROUTER_MODELS || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  return m.length ? m : ["anthropic/claude-sonnet-4.5", "openai/gpt-4o-mini"];
}

/**
 * Tries each model in order; for each model it tries every key, starting from the key that last worked.
 * 401/402/403/429/5xx/network error -> next key. 400/404 (bad model) or unparseable output -> next model.
 * If everything fails the result is FALLBACK (UNCLEAR, confidence 0), which can never confirm a fee.
 */
export function makeOpenRouterInterpreter(keys: string[], models: string[], fetchImpl: typeof fetch = fetch): Interpreter {
  let preferred = 0;
  return async (input) => {
    const errs: string[] = []; // safe diagnostics only: status codes and provider messages, never keys
    const user = `Invitation ${input.inviteId} for ${input.creatorName}, campaign "${input.campaign}". Fee currently on the table: ${input.outstandingOffer} INR.\n<history>\n${input.history}\n</history>\n<reply>\n${input.reply}\n</reply>`;
    for (const model of models) {
      let nextModel = false;
      for (let k = 0; k < keys.length && !nextModel; k++) {
        const idx = (preferred + k) % keys.length;
        try {
          const r = await fetchImpl("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${keys[idx]}`,
              "Content-Type": "application/json",
              "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://dealflow-one-pi.vercel.app",
              "X-Title": "DEALFLOW",
            },
            body: JSON.stringify({ model, temperature: 0, max_tokens: 500, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }] }),
            signal: AbortSignal.timeout(20000),
          });
          if (!r.ok) {
            const body = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 120);
            errs.push(`${model} key${idx + 1}: HTTP ${r.status} ${body}`);
            console.error("[openrouter]", model, "key", idx, "status", r.status);
            if (r.status === 400 || r.status === 404) nextModel = true; // model rejected: try the next model
            continue; // otherwise try the next key
          }
          const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
          const text = j.choices?.[0]?.message?.content ?? "";
          const parsed = InterpretationSchema.parse(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)));
          preferred = idx;
          return { ...parsed, source: "openrouter" as const, reasoning_summary: `[${model}] ${parsed.reasoning_summary}`.slice(0, 500) };
        } catch (e) {
          errs.push(`${model} key${idx + 1}: ${(e as Error).message.slice(0, 80)}`);
          console.error("[openrouter] key", idx, "model", model, (e as Error).message);
          if (e instanceof SyntaxError || (e as Error).name === "ZodError") nextModel = true; // model answered badly: try the next model
        }
      }
    }
    // AI down: fall back to the deterministic keyword reader instead of calling every reply "unclear". The fee rules and canConfirm still gate every outcome.
    const h = await heuristicInterpret(input);
    return { ...h, source: "fallback" as const, reasoning_summary: `AI unavailable, keyword reader used (${h.intent}). ${errs.join(" | ")}`.slice(0, 500) };  };
}

/** OpenRouter (key-rotating) > direct Anthropic > labelled keyword heuristic (test mode only). */
export function selectInterpreter(env: NodeJS.ProcessEnv = process.env): Interpreter {
  const keys = openRouterKeys(env);
  if (keys.length) return makeOpenRouterInterpreter(keys, openRouterModels(env));
  if (env.ANTHROPIC_API_KEY) return makeClaudeInterpreter(env.ANTHROPIC_API_KEY);
  return heuristicInterpret;
}
export const aiStatus = (env: NodeJS.ProcessEnv = process.env) =>
  openRouterKeys(env).length ? `openrouter (${openRouterKeys(env).length} key${openRouterKeys(env).length > 1 ? "s" : ""}, ${openRouterModels(env).length} model${openRouterModels(env).length > 1 ? "s" : ""})` : env.ANTHROPIC_API_KEY ? "claude" : "heuristic-test-mode";
