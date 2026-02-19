/**
 * Wallet generation for automatons
 */

import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

/**
 * Generate a fresh wallet for a new automaton
 */
export function generateWallet() {
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  return { account, privateKey };
}

/**
 * Load wallet from a private key
 */
export function loadWallet(privateKey) {
  const account = privateKeyToAccount(privateKey);
  return { account, privateKey };
}
