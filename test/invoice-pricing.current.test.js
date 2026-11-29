const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function orderFrom(items, coupon) {
  const ledger = pricing.computeTotals(items, coupon);
  return {
    id: 9001,
    date: '01/01/2022',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items: items,
    coupon: coupon,
    subtotal: ledger.subtotal,
    discount: ledger.discount,
    tax: ledger.tax,
    total: ledger.total
  };
}

test('CURRENT BEHAVIOUR: ledger pricing uses the HSN GST slab and discounts before GST', () => {
  const items = [
    { id: 1, name: 'Rice', hsn: '1006', price: 640, qty: 1 },
    { id: 4, name: 'Oil', hsn: '1512', price: 190, qty: 2 }
  ];

  const totals = pricing.computeTotals(items, 'SAVE10');

  assert.deepEqual(
    {
      subtotal: totals.subtotal,
      discount: totals.discount,
      taxable: totals.taxable,
      tax: totals.tax,
      total: totals.total,
      lineRates: totals.lines.map((line) => line.gstPercent),
      lineTaxables: totals.lines.map((line) => line.taxable)
    },
    {
      subtotal: 1020,
      discount: 102,
      taxable: 918,
      tax: 45.9,
      total: 963.9,
      lineRates: [5, 5],
      lineTaxables: [576, 342]
    }
  );
});

test('CURRENT BEHAVIOUR: invoice calculation uses the ledger HSN GST slabs', () => {
  const items = [
    { id: 1, name: 'Rice', hsn: '1006', price: 640, qty: 1 },
    { id: 8, name: 'Tea', hsn: '0902', price: 140, qty: 1 }
  ];
  const order = orderFrom(items, '');
  const figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    {
      ledgerTax: order.tax,
      ledgerTotal: order.total,
      invoiceTax: figures.tax,
      invoiceTotal: figures.total,
      invoiceLineRates: figures.rows.map((row) => row.gstPercent)
    },
    {
      ledgerTax: 57.2,
      ledgerTotal: 837.2,
      invoiceTax: 57.2,
      invoiceTotal: 837.2,
      invoiceLineRates: [5, 18]
    }
  );
});

test('CURRENT BEHAVIOUR: invoice percentage coupon matches the ledger discount', () => {
  const items = [
    { id: 1, name: 'Rice', hsn: '1006', price: 640, qty: 1 },
    { id: 4, name: 'Oil', hsn: '1512', price: 190, qty: 2 }
  ];
  const order = orderFrom(items, 'SAVE10');
  const figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    {
      ledgerDiscount: order.discount,
      ledgerTotal: order.total,
      invoiceDiscount: figures.discount,
      invoiceTotal: figures.total
    },
    {
      ledgerDiscount: 102,
      ledgerTotal: 963.9,
      invoiceDiscount: 102,
      invoiceTotal: 963.9
    }
  );
});

test('CURRENT BEHAVIOUR: invoice and ledger match for all-18-percent items without a coupon', () => {
  const items = [
    { id: 8, name: 'Tea', hsn: '0902', price: 140, qty: 1 },
    { id: 12, name: 'Syrup', hsn: '2106', price: 180, qty: 2 }
  ];
  const order = orderFrom(items, '');
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.tax, order.tax);
  assert.equal(figures.total, order.total);
});

test('CURRENT BEHAVIOUR: reconciliation reports matching invoice and ledger figures without changing the in-memory database', () => {
  const order = orderFrom([
    { id: 1, name: 'Rice', hsn: '1006', price: 640, qty: 1 },
    { id: 8, name: 'Tea', hsn: '0902', price: 140, qty: 1 }
  ], '');
  const db = { orders: [order], customers: [], products: [] };
  const before = JSON.stringify(db);

  const result = reports.getGstReconciliation(db);

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.rows[0].delta, 0);
  assert.equal(result.rows[0].matched, true);
  assert.equal(JSON.stringify(db), before);
});

