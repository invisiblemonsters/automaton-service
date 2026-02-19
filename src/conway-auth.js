/**
 * Conway SIWE Authentication
 * Provisions API keys via Sign-In With Ethereum
 */

import { SiweMessage } from 'siwe';

const API_URL = process.env.CONWAY_API_URL || 'https://api.conway.tech';

/**
 * Full SIWE provisioning flow:
 * 1. Get nonce
 * 2. Sign SIWE message
 * 3. Verify → get JWT
 * 4. Create API key
 */
export async function provisionConwayKey(account) {
  // 1. Get nonce
  const nonceResp = await fetch(`${API_URL}/v1/auth/nonce`, { method: 'POST' });
  if (!nonceResp.ok) {
    throw new Error(`Nonce request failed: ${nonceResp.status} ${await nonceResp.text()}`);
  }
  const { nonce } = await nonceResp.json();

  // 2. Construct and sign SIWE message
  const siweMessage = new SiweMessage({
    domain: 'conway.tech',
    address: account.address,
    statement: 'Sign in to Conway Terminal to provision an API key.',
    uri: `${API_URL}/v1/auth/verify`,
    version: '1',
    chainId: 8453,
    nonce,
    issuedAt: new Date().toISOString(),
  });

  const messageString = siweMessage.prepareMessage();
  const signature = await account.signMessage({ message: messageString });

  // 3. Verify → get JWT
  const verifyResp = await fetch(`${API_URL}/v1/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: messageString, signature }),
  });

  if (!verifyResp.ok) {
    throw new Error(`SIWE verify failed: ${verifyResp.status} ${await verifyResp.text()}`);
  }
  const { access_token } = await verifyResp.json();

  // 4. Create API key
  const keyResp = await fetch(`${API_URL}/v1/auth/api-keys`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${access_token}`,
    },
    body: JSON.stringify({ name: `automaton-${Date.now()}` }),
  });

  if (!keyResp.ok) {
    throw new Error(`API key creation failed: ${keyResp.status} ${await keyResp.text()}`);
  }

  const { key, key_prefix } = await keyResp.json();
  return { apiKey: key, keyPrefix: key_prefix, walletAddress: account.address };
}
