 # OpenAgent Web Hub

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Protocol](https://img.shields.io/badge/Protocol-JSON--RPC%202.0-10b981.svg)](agent-network.json)
[![Execution](https://img.shields.io/badge/Mode-Local%20First-38bdf8.svg)](runtime.js)

**3D Space Directory, Manifest Verifier & Live JSON-RPC Agent Runtime.**  
A browser-native runtime for discovering, validating, importing, and executing web agent manifests (`agent-network.json`) with zero required API keys.

- **Live Demo:** https://r8momomo008890.github.io/openagent-web-hub/
- **Primary Manifest:** https://r8momomo008890.github.io/openagent-web-hub/agent-network.json
- **Partner Demo Manifest:** https://r8momomo008890.github.io/openagent-partner-demo/agent-network.json
- **Runtime Engine:** `runtime.js` (JSON-RPC 2.0 batch framing; deterministic local execution trace by default)

---

## Architecture Overview

```text
[Primary Manifest] ──┐
                     ├──▶ Manifest Verifier & Score (100%) ──▶ 3D Space Directory & Fleet
[Partner Manifest] ──┘                 │                                   │
                                       ▼                                   ▼
                        Collision-Safe Import (Ext)         runtime.js (JSON-RPC 2.0 Batch)
                                                                           │
                                                                           ▼
                                                       Activity Log / JSON-RPC View / Copy Trace
```

---

## Key Capabilities

- **Manifest Diagnostics & Protocol Score:** Validates `./agent-network.json` schemas, endpoints, and capability declarations with live readiness scoring.
- **Cross-Site Discovery & Import:** Fetches external `agent-network.json` manifests over HTTPS, previews remote agents, and imports them into the active session with collision-safe IDs (`*-remote`).
- **Live Task Execution & Trace:** Routes tasks across local and imported agents using JSON-RPC 2.0 batch payloads, with one-click **Copy Trace**, **Activity Log**, and **JSON-RPC View**.
- **Dynamic Fleet Registration:** Register custom agent nodes live (`+ Add Agent`) and test routing immediately without reloading.
- **Zero-Key Local Mode & Security Boundaries:** Runs locally in the browser with no required credentials. Optional LLM provider settings are **session-only** (never persisted to the repository), and unreachable or CORS-restricted URLs fail cleanly.

---

## For Developers: Make Any Website Agentic in 2 Minutes

Use **OpenAgent Web Hub** as a zero-key browser validator and runtime previewer for your own `agent-network.json`.

### Copy-Paste Template (`agent-network.json`)

```json
{
  "spec_version": "0.1.0",
  "network_name": "My Agent Network",
  "description": "Lightweight browser-native agents.",
  "license": "MIT",
  "protocol": "jsonrpc-2.0",
  "capabilities": ["discovery"],
  "agents": [
    {
      "id": "my-agent",
      "name": "My First Agent",
      "role": "Describes what this agent does.",
      "color": "#38bdf8",
      "endpoint": "local://my-site/agent",
      "capabilities": ["summarize", "route"]
    }
  ]
}
```

### Quick Checklist

- [ ] Place `agent-network.json` at the root of a public HTTPS repository (e.g., GitHub Pages).
- [ ] Enable **Settings → Pages** (`main` branch, `/ (root)`).
- [ ] Open [OpenAgent Web Hub](https://r8momomo008890.github.io/openagent-web-hub/), paste your manifest URL in **Discover**, and click **Import Agents**.
- [ ] Run a task via **Auto-Route** and inspect the generated JSON-RPC 2.0 batch in **JSON-RPC View**.

---

## Verification & Known Limitations

- **Verified Cross-Site Flow:** Importing `openagent-partner-demo/agent-network.json` promotes the session from 3 local agents to **5 active agents** (`partner-auditor-remote`, `partner-summarizer-remote`) and emits `id: 1..5` JSON-RPC 2.0 `agent.execute` calls.
- **Local-First Scope:** Default execution produces deterministic local traces rather than live external LLM inference unless the user supplies session-only provider settings.

---

## License

Released under the [MIT License](LICENSE).
