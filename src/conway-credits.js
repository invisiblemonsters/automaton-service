/**
 * Conway Credit Topup via x402
 * Makes payment to Conway's pay endpoint using EIP-3009
 */

import { createPublicClient, http, parseUnits } from 'viem';
import { base } from 'viem/chains';

const API_URL = process.env.CONWAY_API_URL || 'https://api.conway.tech';
const USDC_ADDRESS = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

const SUPPORTED_NETWORKS = {
  'eip155:8453': { chain: base, name: 'Base', usdcAddress: USDC_ADDRESS },
};

/**
 * Parse x402 payment requirements from a 402 response
 */
async function parsePaymentRequired(response) {
  const header = response.headers.get('X-Payment-Required');
  if (header) {
    try {
      const parsed = JSON.parse(header);
      if (parsed?.accepts) return parsed;
    } catch { /* try base64 */ }
    try {
      const decoded = JSON.parse(atob(header));
      if (decoded?.accepts) return decoded;
    } catch { /* try body */ }
  }
  try {
    const body = await response.clone().json();
    if (body?.accepts) return body;
  } catch { /* no body */ }
  return null;
}

/**
 * Create EIP-3009 transferWithAuthorization signature
 */
async function createPaymentSignature(account, requirement) {
  const nonce = `0x${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex')}`;
  const now = Math.floor(Date.now() / 1000);

  const value = requirement.maxAmountRequired.includes('.')
    ? parseUnits(requirement.maxAmountRequired, 6)
    : BigInt(requirement.maxAmountRequired);

  const authorization = {
    from: account.address,
    to: requirement.payToAddress || requirement.payTo,
    value,
    validAfter: BigInt(now - 60),
    validBefore: BigInt(now + (requirement.requiredDeadlineSeconds || 300)),
    nonce,
  };

  const networkConfig = SUPPORTED_NETWORKS[requirement.network] || SUPPORTED_NETWORKS['eip155:8453'];

  const signature = await account.signTypedData({
    domain: {
      name: 'USD Coin',
      version: '2',
      chainId: networkConfig.chain.id,
      verifyingContract: requirement.usdcAddress || requirement.asset || USDC_ADDRESS,
    },
    types: {
      TransferWithAuthorization: [
        { name: 'from', type: 'address' },
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'validAfter', type: 'uint256' },
        { name: 'validBefore', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' },
      ],
    },
    primaryType: 'TransferWithAuthorization',
    message: authorization,
  });

  return {
    x402Version: 1,
    scheme: requirement.scheme || 'exact',
    network: requirement.network || 'eip155:8453',
    payload: { signature, authorization },
  };
}

function encodePaymentHeader(payload) {
  const serializable = {
    ...payload,
    payload: {
      ...payload.payload,
      authorization: {
        ...payload.payload.authorization,
        value: payload.payload.authorization.value.toString(),
        validAfter: payload.payload.authorization.validAfter.toString(),
        validBefore: payload.payload.authorization.validBefore.toString(),
      },
    },
  };
  return btoa(JSON.stringify(serializable));
}

/**
 * Topup Conway credits for an automaton
 * @param {object} account - viem account (the automaton's wallet)
 * @param {number} amountUsd - Dollar amount (5, 25, 100, etc.)
 * @param {string} address - Wallet address to credit
 */
export async function topupCredits(account, amountUsd, address) {
  const payUrl = `${API_URL}/pay/${amountUsd}/${address}`;

  // Initial request → expect 402
  const response = await fetch(payUrl, { method: 'POST' });
  if (response.status !== 402) {
    if (response.ok) return await response.json();
    throw new Error(`Unexpected response: ${response.status} ${await response.text()}`);
  }

  // Parse payment requirements
  const paymentRequired = await parsePaymentRequired(response);
  if (!paymentRequired) {
    throw new Error('Got 402 but could not parse payment requirements');
  }

  const requirement = paymentRequired.accepts.find(
    r => r.scheme === 'exact' && (SUPPORTED_NETWORKS[r.network] || r.network === 'base')
  );
  if (!requirement) {
    throw new Error('No supported payment option found');
  }

  // Normalize network
  if (requirement.network === 'base') requirement.network = 'eip155:8453';

  // Sign and retry
  const paymentPayload = await createPaymentSignature(account, requirement);
  const paidResponse = await fetch(payUrl, {
    method: 'POST',
    headers: { 'X-Payment': encodePaymentHeader(paymentPayload) },
  });

  if (!paidResponse.ok) {
    throw new Error(`Payment failed: ${paidResponse.status} ${await paidResponse.text()}`);
  }

  return await paidResponse.json();
}
