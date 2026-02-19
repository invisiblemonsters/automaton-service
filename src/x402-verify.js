/**
 * x402 Payment Verification
 * Accepts USDC payments on Base from customers
 */

import { createPublicClient, http, parseUnits, formatUnits } from 'viem';
import { base } from 'viem/chains';

const USDC_CONTRACT = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

const client = createPublicClient({
  chain: base,
  transport: http('https://mainnet.base.org'),
});

// Cache verified payments (prevent replays)
const verifiedPayments = new Map();
const CACHE_TTL = 24 * 60 * 60 * 1000;

/**
 * Create a 402 Payment Required response body
 */
export function createPaymentRequired(amount, receiverAddress, resource) {
  return {
    x402Version: 1,
    accepts: [{
      scheme: 'exact',
      network: 'eip155:8453',
      maxAmountRequired: parseUnits(amount, 6).toString(),
      resource,
      payToAddress: receiverAddress,
      usdcAddress: USDC_CONTRACT,
      requiredDeadlineSeconds: 300,
      description: `Payment of $${amount} USDC required`,
    }],
    error: `Payment of $${amount} USDC required to access this resource`,
  };
}

/**
 * Verify an x402 payment from request headers
 */
export async function verifyX402Payment(req, expectedAmount, receiverAddress) {
  const paymentHeader = req.headers['x-payment'];
  if (!paymentHeader) {
    return { verified: false, error: 'No X-Payment header' };
  }

  try {
    // Decode the x402 payment header
    let paymentData;
    try {
      paymentData = JSON.parse(atob(paymentHeader));
    } catch {
      paymentData = JSON.parse(paymentHeader);
    }

    if (!paymentData?.payload?.authorization || !paymentData?.payload?.signature) {
      return { verified: false, error: 'Invalid payment payload structure' };
    }

    const { authorization, signature } = paymentData.payload;
    const expectedAmountWei = parseUnits(expectedAmount, 6);

    // Verify amount
    if (BigInt(authorization.value) < expectedAmountWei) {
      return { verified: false, error: `Insufficient payment: expected ${expectedAmount} USDC` };
    }

    // Verify recipient
    if (authorization.to.toLowerCase() !== receiverAddress.toLowerCase()) {
      return { verified: false, error: 'Payment to wrong address' };
    }

    // Verify deadline hasn't passed
    const now = Math.floor(Date.now() / 1000);
    if (BigInt(authorization.validBefore) < BigInt(now)) {
      return { verified: false, error: 'Payment authorization expired' };
    }

    // Check replay
    const paymentId = `${authorization.from}-${authorization.nonce}`;
    if (verifiedPayments.has(paymentId)) {
      return { verified: false, error: 'Payment already used' };
    }

    // Execute the transferWithAuthorization on-chain
    // In production, submit the EIP-3009 tx to actually transfer USDC
    // For now, verify the signature is valid and cache it
    const TRANSFER_WITH_AUTH_ABI = [{
      inputs: [
        { name: 'from', type: 'address' },
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'validAfter', type: 'uint256' },
        { name: 'validBefore', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' },
        { name: 'v', type: 'uint8' },
        { name: 'r', type: 'bytes32' },
        { name: 's', type: 'bytes32' },
      ],
      name: 'transferWithAuthorization',
      outputs: [],
      stateMutability: 'nonpayable',
      type: 'function',
    }];

    // Parse signature components
    const sig = signature.startsWith('0x') ? signature.slice(2) : signature;
    const r = `0x${sig.slice(0, 64)}`;
    const s = `0x${sig.slice(64, 128)}`;
    const v = parseInt(sig.slice(128, 130), 16);

    // Simulate the transferWithAuthorization call
    try {
      await client.simulateContract({
        address: USDC_CONTRACT,
        abi: TRANSFER_WITH_AUTH_ABI,
        functionName: 'transferWithAuthorization',
        args: [
          authorization.from,
          authorization.to,
          BigInt(authorization.value),
          BigInt(authorization.validAfter),
          BigInt(authorization.validBefore),
          authorization.nonce,
          v,
          r,
          s,
        ],
        account: authorization.from,
      });
    } catch (err) {
      // If simulation fails, the payment is invalid
      return { verified: false, error: `Payment verification failed: ${err.message}` };
    }

    // Cache to prevent replay
    verifiedPayments.set(paymentId, {
      amount: expectedAmount,
      from: authorization.from,
      timestamp: Date.now(),
    });

    return {
      verified: true,
      from: authorization.from,
      amount: formatUnits(BigInt(authorization.value), 6),
      signature,
    };

  } catch (err) {
    return { verified: false, error: `Payment parsing error: ${err.message}` };
  }
}

// Periodic cleanup
setInterval(() => {
  const now = Date.now();
  for (const [id, data] of verifiedPayments) {
    if (now - data.timestamp > CACHE_TTL) verifiedPayments.delete(id);
  }
}, 60 * 60 * 1000);
