 /**
 * OpenAgent Web Hub — Browser-Native Agent Runtime
 * Supports: Manifest loading, schema validation (with error codes),
 * JSON-RPC 2.0 framing & live HTTP execution, local execution,
 * optional live LLM calls (Gemini / OpenAI-compatible),
 * dynamic registration, and external agentic manifest discovery/import.
 */

export class OpenAgentRuntime {
  constructor(manifestUrl = './agent-network.json') {
    this.manifestUrl = manifestUrl;
    this.agents = [];
    this.rpcHistory = [];
    this.llmConfig = { provider: 'local', endpoint: '', model: '', apiKey: '' };
  }

  getPalette() {
    return ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#2dd4bf'];
  }

  getFallbackAgents() {
    return [
      {
        id: 'coordinator',
        name: 'Coordinator Agent',
        role: 'Routes incoming user or agent requests to the most suitable specialist agent.',
        color: '#38bdf8',
        endpoint: 'local://agents/coordinator',
        capabilities: ['intent-routing', 'task-planning', 'aggregation'],
        desc: 'Routes incoming user or agent requests to the most suitable specialist agent.',
        status: 'Idle'
      },
      {
        id: 'discovery',
        name: 'Discovery Agent',
        role: 'Inspects this network manifest or external agentic website URLs and summarizes available capabilities.',
        color: '#a78bfa',
        endpoint: 'local://agents/discovery',
        capabilities: ['manifest-scan', 'capability-match', 'directory-sync'],
        desc: 'Inspects this network manifest or external agentic website URLs and summarizes available capabilities.',
        status: 'Idle'
      },
      {
        id: 'assistant',
        name: 'Task Assistant Agent',
        role: 'Executes general reasoning, summarization, and text transformation tasks locally or via an optional user-provided LLM key.',
        color: '#34d399',
        endpoint: 'local://agents/assistant',
        capabilities: ['synthesis', 'formatting', 'user-summary'],
        desc: 'Executes general reasoning, summarization, and text transformation tasks locally or via an optional user-provided LLM key.',
        status: 'Idle'
      }
    ];
  }

  async loadManifest() {
    const palette = this.getPalette();
    try {
      const res = await fetch(this.manifestUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const networkCaps = Array.isArray(data.capabilities) ? data.capabilities : ['general'];

      if (Array.isArray(data.agents) && data.agents.length > 0) {
        this.agents = data.agents.map((a, idx) => ({
          id: a.id || `agent-${idx + 1}`,
          name: a.name || a.id || `Agent ${idx + 1}`,
          role: a.role || 'Autonomous Agent',
          color: a.color || palette[idx % palette.length],
          endpoint: a.endpoint || `local://agents/${a.id || idx + 1}`,
          capabilities: Array.isArray(a.capabilities) && a.capabilities.length ? a.capabilities : networkCaps,
          desc: a.description || a.role || 'Registered network agent.',
          inputSchema: a.input_schema || null,
          outputSchema: a.output_schema || null,
          status: 'Idle'
        }));
        return { source: 'manifest', count: this.agents.length, data };
      }
      throw new Error('Manifest missing agents array');
    } catch (err) {
      this.agents = this.getFallbackAgents();
      return { source: 'fallback', count: this.agents.length, error: err.message };
    }
  }

  validateManifestObject(manifest) {
    const errors = [];
    if (!manifest || typeof manifest !== 'object') {
      return { valid: false, errors: [{ code: 'INVALID_MANIFEST', message: 'Manifest must be a valid JSON object.' }] };
    }
    if (!manifest.protocol || typeof manifest.protocol !== 'string') {
      errors.push({ code: 'MISSING_PROTOCOL', message: 'Missing required "protocol" field (e.g., "jsonrpc-2.0").' });
    }
    const agents = Array.isArray(manifest.agents) ? manifest.agents : [];
    const seen = new Set();
    for (const a of agents) {
      if (!a.id || seen.has(a.id)) {
        errors.push({ code: 'DUPLICATE_AGENT_ID', message: `Duplicate or missing agent ID: ${a.id}` });
      }
      seen.add(a.id);
      if (!a.endpoint || (!/^https?:\/\//.test(a.endpoint) && !a.endpoint.startsWith('local://'))) {
        errors.push({ code: 'INVALID_ENDPOINT', message: `Invalid endpoint for agent "${a.id}": ${a.endpoint}` });
      }
    }
    return { valid: errors.length === 0, errors };
  }

  validate() {
    let score = 100;
    const warnings = [];
    const uniqueIds = new Set(this.agents.map(a => a.id)).size === this.agents.length;
    const validFields = this.agents.every(a => a.id && a.name && a.role && a.endpoint);
    const validCaps = this.agents.every(a => Array.isArray(a.capabilities) && a.capabilities.length > 0);
    const validEndpoints = this.agents.every(
      a => typeof a.endpoint === 'string' && (/^https?:\/\//.test(a.endpoint) || a.endpoint.startsWith('local://'))
    );

    if (!uniqueIds) { score -= 30; warnings.push('DUPLICATE_AGENT_ID: Duplicate agent IDs detected.'); }
    if (!validFields) { score -= 25; warnings.push('MISSING_FIELDS: Missing required agent metadata fields.'); }
    if (!validEndpoints) { score -= 20; warnings.push('INVALID_ENDPOINT: One or more agents have invalid endpoints.'); }
    if (!validCaps) { score -= 15; warnings.push('MISSING_CAPABILITIES: One or more agents lack capabilities.'); }
    if (this.agents.length < 2) { score -= 15; warnings.push('FLEET_TOO_SMALL: Fleet has fewer than 2 agents.'); }

    return {
      score: Math.max(0, score),
      totalAgents: this.agents.length,
      uniqueIds,
      validFields,
      validEndpoints,
      validCaps,
      warnings
    };
  }

  setLLMConfig({ provider, endpoint, model, apiKey }) {
    this.llmConfig = {
      provider: provider || 'local',
      endpoint: (endpoint || '').trim(),
      model: (model || '').trim(),
      apiKey: (apiKey || '').trim()
    };
    return this.llmConfig;
  }

  registerAgent({ id, name, role, capabilities, endpoint }) {
    const palette = this.getPalette();
    const baseId = (id || 'remote-agent').trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    let cleanId = baseId || `agent-${this.agents.length + 1}`;
    if (this.agents.some(a => a.id === cleanId)) {
      cleanId = `${cleanId}-${this.agents.length + 1}`;
    }

    const caps = Array.isArray(capabilities)
      ? capabilities
      : String(capabilities || '').split(',').map(s => s.trim()).filter(Boolean);

    const newAgent = {
      id: cleanId,
      name: (name || cleanId).trim(),
      role: (role || 'Autonomous Agent').trim(),
      color: palette[this.agents.length % palette.length],
      endpoint: (endpoint || `local://agents/${cleanId}`).trim(),
      capabilities: caps.length ? caps : ['custom-capability'],
      desc: `${(role || 'Agent').trim()} registered in the browser hub.`,
      status: 'Idle'
    };
    this.agents.push(newAgent);
    return newAgent;
  }

  createRpcFrames(targetId, task) {
    const queue = targetId === 'auto' ? [...this.agents] : this.agents.filter(a => a.id === targetId);
    const frames = queue.map((bot, idx) => ({
      jsonrpc: '2.0',
      id: idx + 1,
      method: 'agent.execute',
      params: {
        agentId: bot.id,
        endpoint: bot.endpoint,
        capabilities: bot.capabilities,
        task,
        llmProvider: this.llmConfig.provider,
        ...(this.llmConfig.model ? { model: this.llmConfig.model } : {})
      }
    }));
    this.rpcHistory = frames;
    return { queue, frames };
  }

  executeLocalTask(bot, task) {
    const caps = (bot.capabilities || []).join(', ');
    return {
      mode: 'local',
      text: `[${bot.id}] Executed "${task}" via [${caps}].`
    };
  }

  async executeRemoteRpc(bot, task) {
    const rpcRequest = {
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'agent.execute',
      params: {
        agentId: bot.id,
        task,
        capabilities: bot.capabilities || []
      }
    };

    const res = await fetch(bot.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rpcRequest)
    });

    if (!res.ok) {
      throw new Error(`Remote RPC HTTP ${res.status} (${bot.endpoint})`);
    }

    const data = await res.json();
    if (data.error) {
      throw new Error(`JSON-RPC Error ${data.error.code || ''}: ${data.error.message || 'Unknown error'}`);
    }

    const resultText =
      typeof data.result === 'string'
        ? data.result
        : JSON.stringify(data.result, null, 2);

    return {
      mode: 'live-jsonrpc',
      endpoint: bot.endpoint,
      raw: data,
      text: `[${bot.id} @ live-jsonrpc] ${resultText}`
    };
  }

  async executeAgentTask(bot, task) {
    // 1. Live HTTP/JSON-RPC 2.0 execution for remote agents
    if (bot.endpoint && /^https?:\/\//i.test(bot.endpoint)) {
      return await this.executeRemoteRpc(bot, task);
    }

    // 2. Optional user-provided LLM execution
    const { provider, endpoint, model, apiKey } = this.llmConfig;
    const systemPrompt = `You are ${bot.name} (${bot.role}). Capabilities: ${(bot.capabilities || []).join(', ')}. Answer concisely.`;

    if (provider === 'gemini' && apiKey) {
      const m = model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nTask: ${task}` }] }]
        })
      });
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response text.';
      return { mode: 'live-gemini', text: text.trim() };
    }

    if (provider === 'openai-compatible' && endpoint) {
      const base = endpoint.replace(/\/+$/, '');
      const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: model || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: task }
          ]
        })
      });
      if (!res.ok) throw new Error(`Endpoint HTTP ${res.status}`);
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || 'No response text.';
      return { mode: 'live-openai-compatible', text: text.trim() };
    }

    // 3. Browser-native local execution
    return this.executeLocalTask(bot, task);
  }

  async discoverExternal(url) {
    const cleanUrl = (url || '').trim();
    if (!cleanUrl) throw new Error('Enter a valid manifest URL.');
    const res = await fetch(cleanUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      url: cleanUrl,
      name: data.network_name || data.name || 'External Agentic Site',
      agentCount: Array.isArray(data.agents) ? data.agents.length : 0,
      agents: Array.isArray(data.agents) ? data.agents : []
    };
  }
}
