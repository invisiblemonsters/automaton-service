/**
 * Conway Sandbox Management
 */

const API_URL = process.env.CONWAY_API_URL || 'https://api.conway.tech';

/**
 * Create a new sandbox on Conway Cloud
 */
export async function createSandbox(apiKey, name) {
  const resp = await fetch(`${API_URL}/v1/sandboxes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
    body: JSON.stringify({
      name,
      tier: 'Small',
      region: 'us-east',
    }),
  });

  if (!resp.ok) {
    throw new Error(`Sandbox creation failed: ${resp.status} ${await resp.text()}`);
  }

  return await resp.json();
}

/**
 * Execute a command in a sandbox
 */
export async function execInSandbox(apiKey, sandboxId, command, timeout = 30000) {
  const resp = await fetch(`${API_URL}/v1/sandboxes/${sandboxId}/exec`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
    body: JSON.stringify({ command, timeout }),
  });

  if (!resp.ok) {
    throw new Error(`Sandbox exec failed: ${resp.status} ${await resp.text()}`);
  }

  return await resp.json();
}
