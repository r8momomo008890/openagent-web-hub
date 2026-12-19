 # OpenAgent Web Hub

**3D Space Directory, Manifest Verifier & Live JSON-RPC 2.0 Agent Runtime**

A zero-key, browser-native runtime for discovering, validating, importing, and executing web agent manifests (`agent-network.json`). Local agents execute deterministically in the browser, while imported remote agents execute **live HTTP/JSON-RPC 2.0 calls** against real remote endpoints with explicit error reporting.

- **Live Demo:** https://r8momomo008890.github.io/openagent-web-hub/
- **Primary Manifest:** https://r8momomo008890.github.io/openagent-web-hub/agent-network.json
- **Partner Demo Manifest:** https://r8momomo008890.github.io/openagent-partner-demo/agent-network.json
- **Live Remote Worker (JSON-RPC 2.0):** `https://openagent-rpc.mohamedmostafamo0809.workers.dev`
- **Runtime Engine:** `runtime.js` (JSON-RPC 2.0 batch framing, live HTTPS execution for remote endpoints, explicit validation & error codes)

---

## Architecture Overview

```text
[Primary Manifest] ──┐
                     ├──▶ Manifest Verifier (Score: 100%) ──▶ 3D Space Directory & Fleet
[Partner Manifest] ──┘                 │                                   │
                                       ▼                                   ▼
                        Collision-Safe Import (*-remote)       runtime.js (JSON-RPC 2.0)
                                                                  │               │
                                                     local:// ────┘               └──── https:// (Live POST)
                                                        │                                  │
                                                        ▼                                  ▼
                                             Browser-Native Trace               Cloudflare Worker (live-worker)
                                                        │                                  │
                                                        └──────────────┬───────────────────┘
                                                                       ▼
                                                       Activity Log / JSON-RPC View / Copy Trace
