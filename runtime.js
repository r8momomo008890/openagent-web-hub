class OpenAgentRuntime {
  constructor(manifestUrl = "./agent-network.json") {
    this.manifestUrl = manifestUrl;
    this.manifest = null;
    this.apiKey = "";
    this.model = "gemini-2.5-flash";
    this.importedAgents = [];
  }

  async loadManifest(url = this.manifestUrl) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to load manifest from ${url} (${response.status})`);
    }
    const data = await response.json();
    if (!data.agents || !Array.isArray(data.agents)) {
      throw new Error("Invalid manifest format: missing 'agents' array.");
    }
    if (url === this.manifestUrl) {
      this.manifest = data;
    }
    return data;
  }

  configureLLM({ apiKey = "", model = "gemini-2.5-flash" } = {}) {
    this.apiKey = (apiKey || "").trim();
    this.model = (model || "").trim() || "gemini-2.5-flash";
  }

  routeTask(input) {
    const text = (input || "").toLowerCase();
    if (
      text.startsWith("http://") ||
      text.startsWith("https://") ||
      text.includes("discover") ||
      text.includes("manifest") ||
      text.includes("network")
    ) {
      return "discovery";
    }
    if (
      text.includes("summarize") ||
      text.includes("explain") ||
      text.includes("write") ||
      text.includes("help") ||
      text.includes("analyze")
    ) {
      return "assistant";
    }
    return "coordinator";
  }

  async callOptionalLLM(prompt) {
    if (!this.apiKey) return null;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });
    if (!res.ok) {
      throw new Error(`LLM API returned status ${res.status}. Check your API key.`);
    }
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || "No response text returned.";
  }

  async run(agentId, input) {
    if (!this.manifest) {
      await this.loadManifest();
    }

    const cleanInput = (input || "").trim();
    if (!cleanInput) {
      throw new Error("Please enter a task or URL.");
    }

    const targetId = agentId === "auto" ? this.routeTask(cleanInput) : agentId;

    if (targetId === "discovery") {
      if (cleanInput.startsWith("http://") || cleanInput.startsWith("https://")) {
        const external = await this.loadManifest(cleanInput);
        return {
          agent: "discovery",
          mode: "external_discovery",
          output: `Discovered "${external.network_name || "Unnamed Network"}" with ${external.agents.length} agent(s): ${external.agents.map(a => a.name).join(", ")}.`,
          raw: external
        };
      }

      const imported = Array.isArray(this.importedAgents) ? this.importedAgents : [];
      const importedText = imported.length
        ? ` | Imported session agent(s): ${imported.length} (${imported.map(a => `${a.name} (${a.id})`).join(", ")}). Total active: ${this.manifest.agents.length + imported.length}.`
        : "";

      return {
        agent: "discovery",
        mode: "local_manifest",
        output: `Local Network "${this.manifest.network_name}" (v${this.manifest.spec_version}) exposes ${this.manifest.agents.length} base agent(s): ${this.manifest.agents.map(a => `${a.name} (${a.id})`).join(", ")}.${importedText}`,
        raw: {
          ...this.manifest,
          imported_agents: imported
        }
      };
    }

    if (targetId === "assistant") {
      if (this.apiKey) {
        const llmText = await this.callOptionalLLM(cleanInput);
        return {
          agent: "assistant",
          mode: "llm_connected",
          output: llmText
        };
      }
      return {
        agent: "assistant",
        mode: "client_side",
        output: `[Client-Side Mode] Task received: "${cleanInput}"\nWords: ${cleanInput.split(/\s+/).length} | Characters: ${cleanInput.length}\nTip: Add a free Gemini API key in the optional LLM panel above to enable live AI generation.`
      };
    }

    const suggested = this.routeTask(cleanInput);
    const importedAgent = this.importedAgents?.find(a => a.id === targetId);
    const llmCoordinator = this.apiKey
      ? await this.callOptionalLLM(
          `You are ${importedAgent ? `${importedAgent.name} (${importedAgent.role || "Agent"})` : "a Coordinator Agent"} in OpenAgent Web Hub. Briefly answer or route this user task: ${cleanInput}`
        )
      : null;

    return {
      agent: importedAgent ? importedAgent.id : "coordinator",
      mode: llmCoordinator ? "llm_connected" : "client_side",
      output:
        llmCoordinator ||
        (importedAgent
          ? `[${importedAgent.name}] Handled "${cleanInput}" (${(importedAgent.capabilities || []).join(", ") || "general"}).`
          : `Routed task "${cleanInput}" through OpenAgent Web Hub. Best specialist agent: "${suggested}". Select it directly or paste a manifest URL to inspect an external agentic site.`)
    };
  }
}

window.OpenAgentRuntime = OpenAgentRuntime;

(() => {
  const instance = new OpenAgentRuntime("./agent-network.json");

  window.runtime = {
    instance,
    importedAgents: instance.importedAgents,

    async loadManifest(url = "./agent-network.json") {
      return instance.loadManifest(url);
    },

    setLlmConfig({ provider = "gemini", model, apiKey = "" } = {}) {
      const resolvedModel = model || instance.model || "gemini-2.5-flash";
      instance.configureLLM({ apiKey, model: resolvedModel });
      return { provider, model: resolvedModel };
    },

    importExternalAgent(agent) {
      if (!agent || !agent.id) return;
      const idx = instance.importedAgents.findIndex(a => a.id === agent.id);
      const normalized = {
        id: agent.id,
        name: agent.name || agent.id,
        role: agent.role || "Imported External Agent",
        endpoint: agent.endpoint || "external://partner",
        capabilities: Array.isArray(agent.capabilities) ? agent.capabilities : ["external"]
      };
      if (idx >= 0) {
        instance.importedAgents[idx] = { ...instance.importedAgents[idx], ...normalized };
      } else {
        instance.importedAgents.push(normalized);
      }
      window.runtime.importedAgents = instance.importedAgents;
      return normalized;
    },

    async runTask({ agentId = "auto", task = "" } = {}) {
      const rpcId = `rpc-${Date.now()}`;
      const rpcRequest = {
        jsonrpc: "2.0",
        id: rpcId,
        method: "agent.run",
        params: { agentId, task }
      };

      const result = await instance.run(agentId, task);
      return {
        jsonrpc: "2.0",
        id: rpcId,
        rpc_request: rpcRequest,
        rpc_response: {
          jsonrpc: "2.0",
          id: rpcId,
          result: {
            response: result.output,
            agent: result.agent,
            raw: result.raw
          }
        },
        telemetry: {
          mode: result.mode || "client_side"
        }
      };
    }
  };
})();
