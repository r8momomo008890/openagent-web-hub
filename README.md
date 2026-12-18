 # OpenAgent Web Hub

Browser-native open agentic web directory and runtime for discovering, inspecting, and executing lightweight web agents directly in the browser.

- **Live Demo:** https://r8momomo008890.github.io/openagent-web-hub/
- **Network Manifest:** https://r8momomo008890.github.io/openagent-web-hub/agent-network.json
- **Runtime:** `runtime.js`

## Included Agents
- **Coordinator Agent (`coordinator`):** Routes incoming user or agent requests to the most suitable specialist agent.
- **Discovery Agent (`discovery`):** Inspects this network manifest or external `agent-network.json` URLs and summarizes available capabilities.
- **Task Assistant Agent (`assistant`):** Executes general reasoning, summarization, and text transformation tasks locally or via an optional user-provided LLM key.

## Quick Test
1. Open the live site and click **Validate Manifest** to verify `agent-network.json` (100% Protocol Score).
2. Keep **Auto-Route (All Agents)** selected, enter `Inspect this network and summarize capabilities`, and click **Run Task**.
3. Toggle **JSON-RPC View** to inspect the framed `JSON-RPC 2.0` requests, or use **+ Add Agent** to register a custom agent live.

## Execution Modes & External Discovery
- **Local Mode (Default):** Runs deterministic client-side tasks with zero keys or network calls.
- **Optional Live LLM Mode:** Users can optionally provide a session-only Gemini API key or OpenAI-compatible endpoint in the UI (never persisted to the repository). If a live request fails (e.g., CORS or invalid key), the runtime reports the error and falls back cleanly while preserving the user's configuration.
- **External Discovery & Import:** Use **Discover** to inspect any CORS-enabled `agent-network.json` URL, then **Import Agents** to register its agents into the active session.

## License
MIT
