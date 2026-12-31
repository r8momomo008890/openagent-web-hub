# OpenAgent Web Hub

**3D Space Directory, Manifest Verifier & Live JSON-RPC 2.0 Agent Runtime**

A zero-key, browser-native runtime for discovering, validating, importing, and executing web agent manifests (`agent-network.json`). Local agents execute deterministically in the browser, while imported remote agents execute live HTTP/JSON-RPC 2.0 calls against remote endpoints with explicit error reporting.

| Resource | Endpoint / Reference |
| :--- | :--- |
| **Live Demo** | https://r8momomo008890.github.io/openagent-web-hub/ |
| **Primary Manifest** | https://r8momomo008890.github.io/openagent-web-hub/agent-network.json |
| **Partner Demo Manifest** | https://r8momomo008890.github.io/openagent-partner-demo/agent-network.json |
| **Live Remote Worker (JSON-RPC 2.0)** | https://openagent-rpc.mohamedmostafamo0809.workers.dev |
| **Runtime Engine** | `runtime.js` + `manifest-security.js` (JSON-RPC 2.0 batch framing, SHA-256 integrity hashing, strict validation & error codes) |

---

## Architecture Overview

```text
[Primary Manifest] --+
                     +--> Verifier (100% + SHA-256) --> 3D Directory
[Partner Manifest] --+           |                              |
                                 v                              v
                     Import (*-remote)              runtime.js (JSON-RPC 2.0)
                                                    /                       \
                                              local://                   https://
                                                  /                           \
                                                 v                             v
                                           Browser Trace              Cloudflare Worker
                                                 |                     - 30 req/60s limit
                                                 |                     - Optional Proxy
                                                 +------------v----------------+
                                                              v
                                                    Log / JSON-RPC / Trace
```

---

## Key Capabilities

- **Live Remote HTTP/JSON-RPC 2.0 Execution:** Remote agents with `http://` or `https://` endpoints execute real `POST` JSON-RPC 2.0 requests (`agent.execute`) and surface explicit HTTP/RPC errors instead of silently falling back to local responses.
- **Manifest Diagnostics & Protocol Score:** Validates `agent-network.json` schemas, required fields, endpoints, and capability declarations with a live readiness score (`Protocol Score: 100%`).
- **Strict Validation Error Codes:** `validateManifestStrict()` explicitly rejects malformed manifests with structured codes:
  - `MISSING_PROTOCOL` — missing or invalid `protocol` field
  - `INVALID_ENDPOINT` — endpoint is not `https://`, `http://`, or `local://`
  - `DUPLICATE_AGENT_ID` — duplicate or missing agent identifiers
- **Cross-Site Discovery & Import:** Fetches external `agent-network.json` manifests over HTTPS, previews remote agents, and imports them into the active session with collision-safe IDs (`*-remote` on conflict).
- **Dynamic Fleet Registration:** Register custom agent nodes live (`+ Add Agent`) and test routing immediately without reloading.
- **Zero-Key Local Mode & Security Boundaries:** Runs locally in the browser with no required credentials. Optional LLM provider settings (Gemini / OpenAI-compatible) are session-only and never persisted to the repository.

---

## Judge Verification (Quick Test)

Verify all core criteria in under 60 seconds:

1. **External Discovery & Exact State Match**
   - Open the Live Demo.
   - In **Manifest Diagnostics & External Discovery**, click **Load Partner Demo** (or paste `https://r8momomo008890.github.io/openagent-partner-demo/agent-network.json` and click **Discover**), then click **Import Agents** once.
   - **Expected Result:** `5 Agents Ready`, `Protocol Score: 100%`, SHA-256 digest displayed, and `Imported 2 external agents` from Partner Security & Docs Network (`partner-auditor`, `partner-summarizer`).
2. **Live HTTP/JSON-RPC Execution (Not Mocked)**
   - Keep **Auto-Route (All Agents)** selected and click **Run Task**.
   - **Expected Result:** The 3 local agents run in `local` mode, while the 2 imported remote agents execute live `POST` calls to the Cloudflare Worker and return `"ok": true`, latency (`ms`), and server output.
   - Switch to **JSON-RPC View** to inspect the full JSON-RPC 2.0 request framing.
3. **Manifest Error Validation**
   - Click **Test Invalid Manifest** to trigger `validateManifestStrict()` and surface structured error codes (`MISSING_PROTOCOL`, `INVALID_ENDPOINT`, `DUPLICATE_AGENT_ID`).
   - Invalid remote URLs or failing HTTP/RPC endpoints throw explicit error messages in the Activity Log rather than failing silently.

---

## For Developers: Make Any Website Agentic in 2 Minutes

Place an `agent-network.json` file at the root of any public HTTPS site or GitHub Pages repository:

```json
{
  "spec_version": "0.1.0",
  "network_name": "My Agent Network",
  "description": "Lightweight browser-native and remote agents.",
  "license": "MIT",
  "protocol": "jsonrpc-2.0",
  "capabilities": ["discovery"],
  "agents": [
    {
      "id": "my-agent",
      "name": "My First Agent",
      "role": "Describes what this agent does.",
      "color": "#38bdf8",
      "endpoint": "https://your-worker.example.com",
      "capabilities": ["summarize", "route"]
    }
  ]
}
```

### Quick Checklist

- [ ] Place `agent-network.json` at the root of a public HTTPS repository (e.g., GitHub Pages).
- [ ] Enable **Settings -> Pages** (`main` branch, `/ (root)`).
- [ ] Paste your manifest URL into **Discover** in OpenAgent Web Hub and click **Import Agents**.
- [ ] Click **Run Task** and inspect live responses in **Activity Log** and **JSON-RPC View**.

---

## Security, Integrity & Rate Limiting

- **SHA-256 Integrity Hashing:** `manifest-security.js` exports `computeManifestSha256(manifestObject)` to generate canonical SHA-256 digests during validation and discovery.
- **Strict Schema Validation:** `validateManifestStrict(manifest)` and `validateJsonRpcPayload(payload)` enforce protocol, ID format, endpoint scheme, and JSON-RPC 2.0 envelope rules.
- **Worker Rate Limiting & Proxy:** `workers/proxy-worker.js` provides a reference Cloudflare Worker with per-IP rate limiting (`30 req / 60s`, returning `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and JSON-RPC error `-32029` / HTTP `429` when exceeded) and an optional server-side LLM hook that keeps API keys off the client.

### Quick `curl` Test

```bash
curl -i -X POST https://openagent-rpc.mohamedmostafamo0809.workers.dev \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":"test-1","method":"agent.execute","params":{"agentId":"partner-auditor","task":"Audit manifest"}}'
```

---

## Verification & Known Limitations

- **Verified Cross-Site Flow:** Importing `openagent-partner-demo/agent-network.json` promotes the session from 3 local agents to 5 active agents (`partner-auditor`, `partner-summarizer`), emits JSON-RPC 2.0 `agent.execute` calls, and executes remote endpoints live over HTTPS.
- **Local-First Scope:** Agents using `local://` endpoints execute in the browser with zero required API keys; remote LLM inference (Gemini / OpenAI-compatible) requires optional session-only user credentials (default Gemini model in `runtime.js`: `gemini-3.5-flash-lite`, subject to account availability).
- **Coordinator Routing & Fallback:** Multi-agent evaluations are coordinated through the hub with deterministic local fallback (`fallback-local`) where applicable, and current discovery checks validate loaded manifest/network metadata rather than enforcing full per-peer JSON Schema verification on external responses.
- **CORS Requirement:** External manifest URLs and remote RPC endpoints must allow cross-origin browser requests (`Access-Control-Allow-Origin`).

---

## License

Released under the MIT License.

## External Discovery Reference (Agent Atlas)
- Peer network URL: `https://agent-atlas-phi.vercel.app/agent_atlas`
- Allowed peer origin: `https://agent-atlas-phi.vercel.app`
- Note: Advisory inspection of public files only; user consent and visitor BYOK remain required.

![Agent Atlas](https://agent-atlas-phi.vercel.app/api/badge?url=https://r8momomo008890.github.io/openagent-partner-demo/agent-network.json)
