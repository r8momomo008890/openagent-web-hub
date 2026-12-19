 function canonicalizeValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value && typeof value === 'object') {
    const sorted = {};
    Object.keys(value)
      .sort()
      .forEach((key) => {
        sorted[key] = canonicalizeValue(value[key]);
      });
    return sorted;
  }
  return value;
}

export async function computeManifestSha256(manifestObject) {
  const canonical = JSON.stringify(canonicalizeValue(manifestObject ?? {}));
  const encoder = new TextEncoder();
  const data = encoder.encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = Array.from(new Uint8Array(digest));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function validateManifestStrict(manifest) {
  const errors = [];
  const warnings = [];

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return {
      valid: false,
      score: 0,
      errors: [{ code: 'INVALID_MANIFEST_TYPE', message: 'Manifest must be a JSON object.' }],
      warnings,
      totalAgents: 0
    };
  }

  if (!manifest.protocol || typeof manifest.protocol !== 'string' || !manifest.protocol.trim()) {
    errors.push({ code: 'MISSING_PROTOCOL', message: 'Missing or invalid protocol field.' });
  }

  const versionValue = manifest.spec_version || manifest.version;
  if (!versionValue || typeof versionValue !== 'string' || !versionValue.trim()) {
    warnings.push('Missing spec_version / version field.');
  }

  if (!Array.isArray(manifest.agents) || manifest.agents.length === 0) {
    errors.push({ code: 'EMPTY_AGENTS', message: 'Manifest must contain at least one agent.' });
  } else {
    if (manifest.agents.length < 2) {
      warnings.push('FLEET_TOO_SMALL: Fleet has fewer than 2 agents.');
    }

    const seenIds = new Set();
    manifest.agents.forEach((agent, index) => {
      if (!agent || typeof agent !== 'object' || Array.isArray(agent)) {
        errors.push({ code: 'INVALID_AGENT_ENTRY', message: `Agent at index ${index} is not an object.` });
        return;
      }

      if (!agent.id || typeof agent.id !== 'string' || !/^[a-z0-9-]+$/i.test(agent.id)) {
        errors.push({ code: 'INVALID_AGENT_ID', message: `Invalid or missing id at index ${index}.` });
      } else if (seenIds.has(agent.id)) {
        errors.push({ code: 'DUPLICATE_AGENT_ID', message: `Duplicate agent id: ${agent.id}` });
      } else {
        seenIds.add(agent.id);
      }

      if (!agent.name || typeof agent.name !== 'string' || agent.name.trim().length < 2) {
        warnings.push(`Agent ${agent.id || index} has a short or missing name.`);
      }

      const endpoint = String(agent.endpoint || '').trim();
      const validEndpoint = /^(https:\/\/|http:\/\/|local:\/\/)[a-z0-9._~:/?#[\]@!$&'()*+,;=-]+$/i.test(endpoint);
      if (!validEndpoint) {
        errors.push({ code: 'INVALID_ENDPOINT', message: `Invalid endpoint for ${agent.id || index}: ${endpoint}` });
      }

      if (!Array.isArray(agent.capabilities) || agent.capabilities.length === 0) {
        warnings.push(`Agent ${agent.id || index} has no declared capabilities.`);
      }
    });
  }

  const warningPenalty = warnings.length * 5;
  const score = errors.length > 0 ? 0 : Math.max(0, 100 - warningPenalty);

  return {
    valid: errors.length === 0,
    score,
    errors,
    warnings,
    totalAgents: Array.isArray(manifest.agents) ? manifest.agents.length : 0
  };
}

export function validateJsonRpcPayload(payload) {
  const issues = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, issues: ['Payload must be an object.'] };
  }
  if (payload.jsonrpc !== '2.0') issues.push('jsonrpc must be "2.0".');
  if (typeof payload.method !== 'string' || !payload.method.trim()) issues.push('method must be a non-empty string.');
  if (!payload.params || typeof payload.params !== 'object' || Array.isArray(payload.params)) {
    issues.push('params must be an object.');
  }

  const validId =
    (typeof payload.id === 'string' && payload.id.trim().length > 0) ||
    (typeof payload.id === 'number' && Number.isFinite(payload.id));
  if (!validId) issues.push('id must be a non-empty string or finite number.');

  return { valid: issues.length === 0, issues };
}
