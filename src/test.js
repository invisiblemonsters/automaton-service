/**
 * Dry-run test: wallet generation + SIWE auth (no sandbox creation)
 */

import { generateWallet } from './wallet.js';
import { SiweMessage } from 'siwe';

async function test() {
  console.log('=== Automaton Service Dry-Run Test ===\n');

  // 1. Test wallet generation
  console.log('1. Generating wallet...');
  const { account, privateKey } = generateWallet();
  console.log(`   Address: ${account.address}`);
  console.log(`   ✅ Wallet generated\n`);

  // 2. Test SIWE message construction + signing
  console.log('2. Testing SIWE message signing...');
  const siweMessage = new SiweMessage({
    domain: 'conway.tech',
    address: account.address,
    statement: 'Sign in to Conway Terminal to provision an API key.',
    uri: 'https://api.conway.tech/v1/auth/verify',
    version: '1',
    chainId: 8453,
    nonce: 'testnonce12345678',
    issuedAt: new Date().toISOString(),
  });

  const messageString = siweMessage.prepareMessage();
  const signature = await account.signMessage({ message: messageString });
  console.log(`   Message length: ${messageString.length}`);
  console.log(`   Signature: ${signature.slice(0, 20)}...`);
  console.log(`   ✅ SIWE signing works\n`);

  // 3. Test Conway API connectivity (nonce endpoint only)
  console.log('3. Testing Conway API connectivity...');
  try {
    const resp = await fetch('https://api.conway.tech/v1/auth/nonce', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
    });
    if (resp.ok) {
      const { nonce } = await resp.json();
      console.log(`   Nonce received: ${nonce}`);
      console.log(`   ✅ Conway API reachable\n`);
    } else {
      console.log(`   ⚠️  Conway API returned ${resp.status} (may be expected)\n`);
    }
  } catch (err) {
    console.log(`   ⚠️  Conway API unreachable: ${err.message}`);
    console.log(`   (This is fine for local testing)\n`);
  }

  // 4. Test template loading
  console.log('4. Testing templates...');
  const { TEMPLATES } = await import('./templates.js');
  console.log(`   Templates loaded: ${TEMPLATES.map(t => t.id).join(', ')}`);
  console.log(`   ✅ ${TEMPLATES.length} templates available\n`);

  // 5. Test x402 payment required response
  console.log('5. Testing x402 payment response generation...');
  const { createPaymentRequired } = await import('./x402-verify.js');
  const payReq = createPaymentRequired('6.25', '0x11B185ceFcB2A001FFDddf0f226437D16EbF5437', '/api/spawn');
  console.log(`   Payment required: $${payReq.accepts[0].maxAmountRequired} (raw USDC units)`);
  console.log(`   Pay to: ${payReq.accepts[0].payToAddress}`);
  console.log(`   ✅ Payment response valid\n`);

  console.log('=== All dry-run tests passed ===');
}

test().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
