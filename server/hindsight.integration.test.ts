import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import {
  checkHindsightHealth,
  ensureHindsightRunning,
  stopHindsightServer,
} from './hindsightManager';
import {
  deleteCustomerBank,
  ensureCustomerBank,
  recallCustomerContext,
  reflectCustomerContext,
  retainCustomerInteraction,
} from './hindsightService';

const TEST_BIZ_A = `test_biz_a_${Date.now()}`;
const TEST_BIZ_B = `test_biz_b_${Date.now()}`;
const TEST_CUST_A = `test_iso_a_${Date.now()}`;
const TEST_CUST_B = `test_iso_b_${Date.now()}`;

after(async () => {
  try {
    await deleteCustomerBank(TEST_BIZ_A, TEST_CUST_A);
  } catch {
    // ignore cleanup error
  }
  try {
    await deleteCustomerBank(TEST_BIZ_B, TEST_CUST_B);
  } catch {
    // ignore cleanup error
  }
  await stopHindsightServer();
});

test('Live Hindsight engine retains, recalls, reflects, and enforces multi-tenant customer bank isolation', async () => {
  const ready = await ensureHindsightRunning();
  assert.equal(ready, true, 'Embedded/external Hindsight server must become healthy');

  const health = await checkHindsightHealth();
  assert.equal(health.healthy, true);

  // Create two strictly isolated business+customer banks
  const bankA = await ensureCustomerBank(TEST_BIZ_A, TEST_CUST_A, 'Customer Alpha Test');
  const bankB = await ensureCustomerBank(TEST_BIZ_B, TEST_CUST_B, 'Customer Beta Test');
  assert.equal(bankA, `customer_${TEST_BIZ_A}_${TEST_CUST_A}`);
  assert.equal(bankB, `customer_${TEST_BIZ_B}_${TEST_CUST_B}`);

  // Retain distinctive technical issue for Customer Alpha in Business A
  const retainA = await retainCustomerInteraction({
    businessId: TEST_BIZ_A,
    customerId: TEST_CUST_A,
    customerName: 'Customer Alpha Test',
    content:
      'Customer Alpha reported that their AX-9000 fiber gateway drops packets every evening around 8:30 PM EST and requested SMS updates only.',
    context: 'Support Chat Session',
    documentId: `doc_a_${Date.now()}`,
    tags: ['connectivity', 'evening_drop'],
  });
  assert.equal(retainA.bankId, bankA);

  // Retain completely unrelated billing issue for Customer Beta in Business B
  const retainB = await retainCustomerInteraction({
    businessId: TEST_BIZ_B,
    customerId: TEST_CUST_B,
    customerName: 'Customer Beta Test',
    content: 'Customer Beta requested a PDF copy of Q3 invoice #INV-4092 via email.',
    context: 'Billing Support',
    documentId: `doc_b_${Date.now()}`,
    tags: ['billing'],
  });
  assert.equal(retainB.bankId, bankB);

  // Recall from Customer Alpha's bank must surface evening AX-9000 drop details
  const recallA = await recallCustomerContext({
    businessId: TEST_BIZ_A,
    customerId: TEST_CUST_A,
    query: 'What internet router disconnect pattern and notification preference does this customer have?',
  });
  assert.ok(
    recallA.recalledMemories.length >= 1,
    'Customer Alpha bank should recall retained facts'
  );
  const combinedAlphaText = recallA.recalledMemories.map((m) => m.text).join(' ');
  assert.match(combinedAlphaText, /AX-9000|evening|SMS|gateway|drops/i);

  // Recall from Customer Beta's bank with Alpha's keywords must NEVER leak Alpha's memory
  const recallB = await recallCustomerContext({
    businessId: TEST_BIZ_B,
    customerId: TEST_CUST_B,
    query: 'AX-9000 fiber gateway drops packets evening SMS',
  });
  const combinedBetaText = recallB.recalledMemories.map((m) => m.text).join(' ');
  assert.equal(
    /AX-9000/i.test(combinedBetaText),
    false,
    'Customer Alpha facts must never leak into Customer Beta bank'
  );

  // Reflect on Customer Alpha's bank
  const reflectA = await reflectCustomerContext({
    businessId: TEST_BIZ_A,
    customerId: TEST_CUST_A,
    query: 'Summarize Customer Alpha symptoms and communication preferences.',
  });
  assert.ok(reflectA.text && reflectA.text.length > 10, 'Hindsight reflect should synthesize a summary');

  // Delete Customer Alpha bank and confirm deletion
  const delRes = await deleteCustomerBank(TEST_BIZ_A, TEST_CUST_A);
  assert.equal(delRes.deleted, true);
});
