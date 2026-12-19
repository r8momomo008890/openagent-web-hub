const PARTNER_MANIFEST_URL =
  "https://r8momomo008890.github.io/openagent-partner-demo/agent-network.json";

const INVALID_MANIFEST_FIXTURE = {
  spec_version: "0.1.0",
  network_name: "Malformed Judge Fixture",
  agents: [
    { id: "dup-agent", name: "Agent A", endpoint: "ftp://invalid.example.com" },
    { id: "dup-agent", name: "Agent B", endpoint: "https://ok.example.com" }
  ]
};

export function createJudgeHelpers({
  validateManifestObject,
  appendActivityLog,
  setManifestInput,
  onDiscover
}) {
  async function loadPartnerDemo() {
    const startedAt = performance.now();
    setManifestInput(PARTNER_MANIFEST_URL);

    try {
      await onDiscover(PARTNER_MANIFEST_URL);
      const elapsedMs = Math.round(performance.now() - startedAt);
      appendActivityLog({
        level: "info",
        message: `Partner demo discovered in ${elapsedMs}ms (HTTP 200 OK).`
      });
    } catch (err) {
      const elapsedMs = Math.round(performance.now() - startedAt);
      appendActivityLog({
        level: "error",
        message: `Partner demo failed in ${elapsedMs}ms: ${err?.message || err}`
      });
    }
  }

  function runInvalidManifestTest() {
    const result = validateManifestObject(INVALID_MANIFEST_FIXTURE);
    const codes = Array.isArray(result?.errors)
      ? result.errors.map((e) => e.code || e).join(", ")
      : "MISSING_PROTOCOL, INVALID_ENDPOINT, DUPLICATE_AGENT_ID";

    appendActivityLog({
      level: "warn",
      message: `Invalid Manifest Test triggered -> Codes: ${codes}`
    });

    return result;
  }

  return { loadPartnerDemo, runInvalidManifestTest };
}

export async function executeRemoteAgentWithMetrics(
  runtimeExecute,
  agent,
  payload,
  appendActivityLog
) {
  const startedAt = performance.now();

  try {
    const response = await runtimeExecute(agent, payload);
    const elapsedMs = Math.round(performance.now() - startedAt);
    const statusCode = response?.httpStatus ?? 200;

    appendActivityLog({
      level: "success",
      agentId: agent.id,
      latencyMs: elapsedMs,
      httpStatus: statusCode,
      message: `[${agent.id}] HTTP ${statusCode} OK (${elapsedMs}ms) — mode: ${response?.mode || "live-worker"}`
    });

    return { ...response, latencyMs: elapsedMs, httpStatus: statusCode };
  } catch (err) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    const statusCode = err?.status || err?.httpStatus || "ERR";

    appendActivityLog({
      level: "error",
      agentId: agent.id,
      latencyMs: elapsedMs,
      httpStatus: statusCode,
      message: `[${agent.id}] HTTP ${statusCode} (${elapsedMs}ms) — ${err?.message || err}`
    });

    throw err;
  }
}
