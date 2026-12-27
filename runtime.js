/**
 * OpenAgent Web Hub - Browser-Native Runtime (JSON-RPC 2.0)
 * Supports BYOK LLM routing, grounded tool-calling loops, local agent fallback,
 * trace recording, and manifest loading.
 */
(function (global) {
  const PROVIDER_ENDPOINTS = {
    openai: "https://api.openai.com/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    groq: "https://api.groq.com/openai/v1/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    otari: "https://api.otari.ai/api/v1/chat/completions",
    gemini: "https://generativelanguage.googleapis.com/v1beta/models",
    anthropic: "https://api.anthropic.com/v1/messages"
  };

  const DEFAULT_MODELS = {
    openai: "gpt-4o-mini",
    openrouter: "openrouter/auto",
    groq: "llama-3.3-70b-versatile",
    deepseek: "deepseek-chat",
    otari: "openai/gpt-oss-120b",
    gemini: "gemini-3.5-flash-lite",
    anthropic: "claude-3-5-haiku-latest"
  };

  const GROUNDED_OPENAI_TOOLS = [
    {
      type: "function",
      function: {
        name: "discover_agents",
        description:
          "Inspect published agents and capabilities in agent-manifest.json and agent-network.json.",
        parameters: {
          type: "object",
          properties: {
            manifest_url: { type: "string" }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "inspect_network_state",
        description:
          "Read current loaded agent network metadata and imported external peers.",
        parameters: {
          type: "object",
          properties: {
            include_imported: { type: "boolean" }
          }
        }
      }
    }
  ];

  const GROUNDED_ANTHROPIC_TOOLS = [
    {
      name: "discover_agents",
      description:
        "Inspect published agents and capabilities in agent-manifest.json and agent-network.json.",
      input_schema: {
        type: "object",
        properties: {
          manifest_url: { type: "string" }
        }
      }
    },
    {
      name: "inspect_network_state",
      description:
        "Read current loaded agent network metadata and imported external peers.",
      input_schema: {
        type: "object",
        properties: {
          include_imported: { type: "boolean" }
        }
      }
    }
  ];

  class AgentRuntime {
    constructor(options = {}) {
      this.manifestUrl = options.manifestUrl || "./agent-manifest.json";
      this.networkUrl = options.networkUrl || "./agent-network.json";
      this.manifest = null;
      this.network = null;
      this.importedAgents = [];
      this.traces = [];
      this.lastTrace = null;
      this.llmConfig = {
        provider: "openai",
        apiKey: "",
        model: DEFAULT_MODELS.openai,
        baseUrl: "",
        timeoutMs: 15000
      };
    }

    /**
     * Required by index.html and conformance page checks.
     * Stores BYOK LLM settings in memory only (never persisted to public files).
     */
    setLlmConfig(config = {}) {
      const provider = (config.provider || this.llmConfig.provider || "openai")
        .toString()
        .toLowerCase()
        .trim();

      const nextModel =
        typeof config.model === "string" && config.model.trim()
          ? config.model.trim()
          : DEFAULT_MODELS[provider] || this.llmConfig.model || "gpt-4o-mini";

      const nextBaseUrl =
        typeof config.baseUrl === "string" && config.baseUrl.trim()
          ? config.baseUrl.trim()
          : PROVIDER_ENDPOINTS[provider] || this.llmConfig.baseUrl || "";

      this.llmConfig = {
        ...this.llmConfig,
        provider,
        apiKey:
          typeof config.apiKey === "string"
            ? config.apiKey.trim()
            : this.llmConfig.apiKey,
        model: nextModel,
        baseUrl: nextBaseUrl,
        timeoutMs:
          Number(config.timeoutMs) > 0
            ? Number(config.timeoutMs)
            : this.llmConfig.timeoutMs
      };

      return {
        provider: this.llmConfig.provider,
        model: this.llmConfig.model,
        hasApiKey: Boolean(this.llmConfig.apiKey)
      };
    }

    async loadManifest(url = this.manifestUrl) {
      this.manifestUrl = url;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to load manifest (${res.status})`);
      }
      this.manifest = await res.json();

      const netEntry = this.manifest?.networks?.[0]?.hocon || this.networkUrl;
      this.networkUrl = new URL(
        netEntry,
        new URL(url, global.location?.href || "https://example.invalid/")
      ).href;
      await this.loadNetwork(this.networkUrl);
      return this.manifest;
    }

    async loadNetwork(url = this.networkUrl) {
      this.networkUrl = url;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to load network (${res.status})`);
      }
      this.network = await res.json();
      return this.network;
    }

    importExternalAgent(agentSpec) {
      if (!agentSpec || !agentSpec.id) {
        throw new Error("Invalid external agent specification");
      }
      const existingIdx = this.importedAgents.findIndex(
        (a) => a.id === agentSpec.id
      );
      if (existingIdx >= 0) {
        this.importedAgents[existingIdx] = agentSpec;
      } else {
        this.importedAgents.push(agentSpec);
      }
      return this.importedAgents;
    }

    getAgents() {
      const baseAgents = Array.isArray(this.network?.agents)
        ? this.network.agents
        : [];
      return [...baseAgents, ...this.importedAgents];
    }

    selectAgentForTask(taskText = "") {
      const q = taskText.toLowerCase();
      if (
        q.includes("manifest") ||
        q.includes("discover") ||
        q.includes("inspect") ||
        q.includes("network")
      ) {
        return "discovery";
      }
      if (
        q.includes("summarize") ||
        q.includes("format") ||
        q.includes("translate") ||
        q.includes("summary")
      ) {
        return "assistant";
      }
      return this.manifest?.networks?.[0]?.front_man || "coordinator";
    }

    getAgentInstructions(agentId) {
      const tools = Array.isArray(this.network?.tools) ? this.network.tools : [];
      const toolMatch = tools.find((t) => t.name === agentId);
      if (toolMatch?.instructions) return toolMatch.instructions;

      const agents = this.getAgents();
      const agentMatch = agents.find((a) => a.id === agentId);
      return agentMatch?.role || "You are a helpful web agent.";
    }

    /**
     * Executes a JSON-RPC 2.0 task through the configured BYOK router when an API key
     * is present, with a deterministic local fallback so the UI and checks stay resilient.
     */
    async runTask(input, options = {}) {
      const task =
        typeof input === "string"
          ? input
          : input?.task || input?.prompt || "";
      const requestedAgent =
        typeof input === "object" && input?.agentId
          ? input.agentId
          : options.agentId || this.selectAgentForTask(task);

      if (options.llmConfig) {
        this.setLlmConfig(options.llmConfig);
      }

      const startedAt = Date.now();
      const rpcId = `rpc-${startedAt}-${Math.random().toString(36).slice(2, 7)}`;

      const rpcRequest = {
        jsonrpc: "2.0",
        id: rpcId,
        method: "agent.execute",
        params: {
          agent: requestedAgent,
          task,
          provider: this.llmConfig.provider,
          model: this.llmConfig.model,
          tools: GROUNDED_OPENAI_TOOLS.map((t) => t.function.name)
        }
      };

      let resultPayload;
      let mode = "local";
      let errorDetail = null;

      if (this.llmConfig.apiKey) {
        try {
          const remoteText = await this._callRemoteModel(requestedAgent, task);
          mode = "remote";
          resultPayload = {
            selected_agent: requestedAgent,
            response: remoteText,
            delegated_agents:
              requestedAgent === "coordinator" ? ["discovery", "assistant"] : []
          };
        } catch (err) {
          errorDetail = err?.message || String(err);
          mode = "fallback-local";
          resultPayload = this._runLocalAgent(requestedAgent, task, errorDetail);
        }
      } else {
        resultPayload = this._runLocalAgent(requestedAgent, task);
      }

      const latencyMs = Math.max(1, Date.now() - startedAt);
      const rpcResponse = {
        jsonrpc: "2.0",
        id: rpcId,
        result: resultPayload
      };

      const traceRecord = {
        timestamp: new Date().toISOString(),
        rpc_request: rpcRequest,
        rpc_response: rpcResponse,
        telemetry: {
          mode,
          provider: this.llmConfig.provider,
          model: this.llmConfig.model,
          latencyMs,
          error: errorDetail
        }
      };

      this.lastTrace = traceRecord;
      this.traces.push(traceRecord);
      return traceRecord;
    }

    _runLocalAgent(agentId, task, fallbackReason = null) {
      const agents = this.getAgents();
      const summaryNote = fallbackReason
        ? ` (fallback after: ${fallbackReason})`
        : "";

      if (agentId === "discovery") {
        return {
          selected_agent: "discovery",
          agents_found: agents.length,
          response: `Discovered ${agents.length} agents (${agents
            .map((a) => a.id)
            .join(", ")}) for task: "${task}"${summaryNote}.`
        };
      }

      if (agentId === "assistant") {
        return {
          selected_agent: "assistant",
          response: `Local assistant synthesis for "${task}"${summaryNote}.`
        };
      }

      return {
        selected_agent: "coordinator",
        delegated_agents: ["discovery", "assistant"],
        response: `Coordinator routed "${task}" across discovery and assistant${summaryNote}.`
      };
    }

    async _executeGroundedTool(toolName, rawArgs = "{}") {
      let args = {};
      try {
        args =
          typeof rawArgs === "string"
            ? JSON.parse(rawArgs || "{}")
            : rawArgs || {};
      } catch {
        args = {};
      }

      if (toolName === "discover_agents") {
        const agents = this.getAgents();
        return {
          manifest_url: args.manifest_url || this.manifestUrl,
          network_name: this.network?.network_name || "OpenAgent Web Hub",
          agents: agents.map((a) => ({
            id: a.id,
            name: a.name || a.id,
            capabilities: a.capabilities || []
          }))
        };
      }

      if (toolName === "inspect_network_state") {
        return {
          protocol: this.network?.protocol || "jsonrpc-2.0",
          agent_count: this.getAgents().length,
          imported_count: args.include_imported
            ? this.importedAgents.length
            : undefined,
          trace_count: this.traces.length
        };
      }

      return { error: `Unknown tool: ${toolName}` };
    }

    async _callRemoteModel(agentId, task) {
      const provider = this.llmConfig.provider;
      const endpoint =
        this.llmConfig.baseUrl ||
        PROVIDER_ENDPOINTS[provider] ||
        PROVIDER_ENDPOINTS.openai;
      const systemPrompt = this.getAgentInstructions(agentId);

      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        this.llmConfig.timeoutMs
      );

      try {
        if (provider === "gemini") {
          const modelName = (this.llmConfig.model || DEFAULT_MODELS.gemini)
            .replace(/^models\//, "");
          const normalizedBase = endpoint.replace(/\/+$/, "");
          const geminiUrl = normalizedBase.includes(":generateContent")
            ? normalizedBase
            : normalizedBase.endsWith("/models")
              ? `${normalizedBase}/${encodeURIComponent(modelName)}:generateContent`
              : `${normalizedBase}/models/${encodeURIComponent(modelName)}:generateContent`;

          const geminiDeclarations = GROUNDED_OPENAI_TOOLS.map((t) => ({
            name: t.function.name,
            description: t.function.description,
            parameters: t.function.parameters
          }));

          const contents = [
            { role: "user", parts: [{ text: task }] }
          ];

          const maxRounds = 3;
          for (let round = 0; round < maxRounds; round += 1) {
            const res = await fetch(geminiUrl, {
              method: "POST",
              signal: controller.signal,
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": this.llmConfig.apiKey
              },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents,
                tools: [{ functionDeclarations: geminiDeclarations }],
                generationConfig: { temperature: 0.2 }
              })
            });

            if (!res.ok) {
              throw new Error(`gemini HTTP ${res.status}`);
            }

            const data = await res.json();
            const candidate = data?.candidates?.[0];
            const parts = candidate?.content?.parts || [];
            const fnCalls = parts.filter((p) => p.functionCall);

            if (fnCalls.length === 0) {
              return parts
                .map((p) => p.text || "")
                .join("")
                .trim();
            }

            contents.push({
              role: "model",
              parts
            });

            const responseParts = [];
            for (const part of fnCalls) {
              const fnName = part.functionCall.name || "";
              const fnArgs = part.functionCall.args || {};
              const toolResult = await this._executeGroundedTool(fnName, fnArgs);
              responseParts.push({
                functionResponse: {
                  name: fnName,
                  response: { result: toolResult }
                }
              });
            }

            contents.push({
              role: "user",
              parts: responseParts
            });
          }

          return "Tool calls executed.";
        }

        if (provider === "anthropic") {
          const res = await fetch(endpoint, {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "x-api-key": this.llmConfig.apiKey,
              "anthropic-version": "2023-06-01"
            },
            body: JSON.stringify({
              model: this.llmConfig.model,
              max_tokens: 300,
              system: systemPrompt,
              tools: GROUNDED_ANTHROPIC_TOOLS,
              messages: [{ role: "user", content: task }]
            })
          });
          if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
          const data = await res.json();
          return data?.content?.[0]?.text || "";
        }

        const messages = [
          { role: "system", content: systemPrompt },
          { role: "user", content: task }
        ];

        const maxRounds = 3;
        for (let round = 0; round < maxRounds; round += 1) {
          const res = await fetch(endpoint, {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${this.llmConfig.apiKey}`
            },
            body: JSON.stringify({
              model: this.llmConfig.model,
              messages,
              tools: GROUNDED_OPENAI_TOOLS,
              tool_choice: "auto",
              temperature: 0.2
            })
          });

          if (!res.ok) {
            throw new Error(`${provider} HTTP ${res.status}`);
          }

          const data = await res.json();
          const msg = data?.choices?.[0]?.message;
          const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];

          if (toolCalls.length === 0) {
            return msg?.content || "";
          }

          messages.push({
            role: "assistant",
            content: msg?.content ?? null,
            tool_calls: toolCalls
          });

          for (const call of toolCalls) {
            const fnName = call?.function?.name || "";
            const fnArgs = call?.function?.arguments || "{}";
            const toolResult = await this._executeGroundedTool(fnName, fnArgs);

            messages.push({
              role: "tool",
              tool_call_id: call.id,
              content: JSON.stringify(toolResult)
            });
          }
        }

        return "Tool calls executed.";
      } finally {
        clearTimeout(timer);
      }
    }

    exportTracesJson() {
      return JSON.stringify(
        {
          exported_at: new Date().toISOString(),
          network: this.network?.network_name || "OpenAgent Web Hub",
          last_trace: this.lastTrace,
          traces: this.traces
        },
        null,
        2
      );
    }
  }

  const runtime = new AgentRuntime();
  global.AgentRuntime = AgentRuntime;
  global.runtime = runtime;
})(typeof window !== "undefined" ? window : globalThis);
