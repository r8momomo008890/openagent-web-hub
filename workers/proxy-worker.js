 const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const ipBuckets = new Map();

function corsHeaders(origin = '*') {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-OpenAgent-Signature',
    'Content-Type': 'application/json; charset=utf-8'
  };
}

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = ipBuckets.get(ip) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + RATE_LIMIT_WINDOW_MS;
  }
  entry.count += 1;
  ipBuckets.set(ip, entry);
  const remaining = Math.max(0, RATE_LIMIT_MAX_REQUESTS - entry.count);
  return {
    allowed: entry.count <= RATE_LIMIT_MAX_REQUESTS,
    remaining,
    resetAt: entry.resetAt
  };
}

function jsonRpcError(id, code, message, data = null, status = 400, extraHeaders = {}) {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code, message, ...(data ? { data } : {}) }
    }),
    { status, headers: { ...corsHeaders(), ...extraHeaders } }
  );
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (request.method !== 'POST') {
      return jsonRpcError(null, -32600, 'Method not allowed; use POST.', null, 405);
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'anonymous';
    const rl = checkRateLimit(clientIp);
    const rlHeaders = {
      'X-RateLimit-Limit': String(RATE_LIMIT_MAX_REQUESTS),
      'X-RateLimit-Remaining': String(rl.remaining)
    };

    if (!rl.allowed) {
      return jsonRpcError(
        null,
        -32029,
        'Rate limit exceeded. Try again in a minute.',
        { resetAt: rl.resetAt },
        429,
        rlHeaders
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonRpcError(null, -32700, 'Parse error: invalid JSON.', null, 400, rlHeaders);
    }

    const { jsonrpc, id, method, params } = body || {};
    if (jsonrpc !== '2.0' || typeof method !== 'string' || !params || typeof params !== 'object') {
      return jsonRpcError(id, -32600, 'Invalid JSON-RPC 2.0 request framing.', null, 400, rlHeaders);
    }

    const agentId = String(params.agentId || 'unknown-agent');
    const task = String(params.task || '');
    const startedAt = Date.now();

    let analysisMode = 'deterministic-auditor';
    let providerMeta = { provider: 'deterministic' };
    let fallbackReason = null;
    let findings = [
      `Validated JSON-RPC 2.0 envelope for agent "${agentId}".`,
      task ? `Analyzed task intent: "${task.slice(0, 140)}".` : 'No task text provided.'
    ];

    if (env.GEMINI_API_KEY) {
      try {
        const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
        const llmRes = await fetch(geminiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `You are an OpenAgent protocol auditor. Return a concise 2-line report.\nAgent: ${agentId}\nTask: ${task}`
                  }
                ]
              }
            ],
            generationConfig: { temperature: 0.2 }
          })
        });

        if (llmRes.ok) {
          const llmData = await llmRes.json();
          const text = llmData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            analysisMode = 'llm-proxy';
            findings = [text.trim()];
            providerMeta = { provider: 'gemini', model };
          } else {
            fallbackReason = 'gemini-empty-response';
          }
        } else {
          fallbackReason = `gemini-http-${llmRes.status}`;
        }
      } catch (err) {
        fallbackReason = `gemini-error:${err?.message || 'network'}`;
      }
    } else if (env.OPENAI_COMPAT_ENDPOINT && env.OPENAI_COMPAT_KEY) {
      try {
        const llmRes = await fetch(env.OPENAI_COMPAT_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.OPENAI_COMPAT_KEY}`
          },
          body: JSON.stringify({
            model: env.OPENAI_COMPAT_MODEL || 'gpt-4o-mini',
            messages: [
              { role: 'system', content: 'You are an OpenAgent protocol auditor. Return a concise 2-line report.' },
              { role: 'user', content: `Agent: ${agentId}\nTask: ${task}` }
            ],
            temperature: 0.2
          })
        });

        if (llmRes.ok) {
          const llmData = await llmRes.json();
          const text = llmData?.choices?.[0]?.message?.content;
          if (text) {
            analysisMode = 'llm-proxy';
            findings = [text.trim()];
            providerMeta = { provider: 'openai-compat', model: env.OPENAI_COMPAT_MODEL || 'gpt-4o-mini' };
          } else {
            fallbackReason = 'openai-empty-response';
          }
        } else {
          fallbackReason = `openai-http-${llmRes.status}`;
        }
      } catch (err) {
        fallbackReason = `openai-error:${err?.message || 'network'}`;
      }
    } else {
      fallbackReason = 'missing-llm-secret';
    }

    const latencyMs = Date.now() - startedAt;
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id,
        result: {
          ok: true,
          mode: analysisMode,
          agentId,
          latencyMs,
          providerMeta,
          ...(fallbackReason ? { fallbackReason } : {}),
          findings,
          output: `[openagent-proxy:${analysisMode}] ${findings.join(' ')}`
        }
      }),
      { status: 200, headers: { ...corsHeaders(), ...rlHeaders } }
    );
  }
};
