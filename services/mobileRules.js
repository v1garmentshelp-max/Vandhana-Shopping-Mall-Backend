const crypto = require('node:crypto');
const shiwang = require('./shiwangOffer');
const { MAX_REDEMPTION_PERCENT, redemptionLimit, redemptionLimitError } = require('./rewardRedemptionPolicy');
const fail = (message, status = 400, code) => Object.assign(new Error(message), {
  status,
  code
});
const money = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
function integer(value, min = 1, max = 99) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw fail('Invalid quantity or points');
  return n;
}
function priceOf(row) {
  const mrp = Number(row.mrp) || Number(row.sale_price);
  const pct = Number(row.b2c_discount_pct || 0);
  const price = money(pct > 0 ? mrp * (1 - Math.min(pct, 100) / 100) : Number(row.sale_price) || mrp);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(mrp)) throw fail('This item needs a price update before checkout.', 409);
  return {
    price,
    mrp: money(mrp)
  };
}
function addressOf(value) {
  const clean = key => String(value?.[key] || '').trim().slice(0, 250);
  const a = Object.fromEntries(['fullName', 'mobile', 'line1', 'line2', 'city', 'state', 'pincode'].map(k => [k, clean(k)]));
  a.state = require('./indiaLocations').canonicalState(a.state);
  if (a.fullName.length < 2 || a.line1.length < 5 || !a.city || !a.state || !/^[1-9]\d{5}$/.test(a.pincode) || !/^[6-9]\d{9}$/.test(a.mobile)) throw fail('Enter a complete delivery address and valid Indian mobile number.');
  return a;
}
function makeQuote(rows, requestedPoints, settings = {}, paymentMethod = null) {
  if (!rows.length) throw fail('Your bag is empty.', 409);
  const points = integer(requestedPoints || 0, 0, 1000000);
  const baseItems = rows.map(row => {
    if (row.is_custom) {
      if (!row.server_custom) throw fail('Custom garment pricing is unavailable.', 409);
      return {
        cart_item_id: Number(row.cart_item_id),
        variant_id: null,
        product_id: null,
        qty: integer(row.quantity, 1, 20),
        ...row.server_custom,
        is_custom: true,
        custom_payload: row.custom_payload,
        image_url: row.custom_image_url,
        ean_code: null
      };
    }
    const qty = integer(row.quantity);
    if (!row.variant_active || !row.product_active || !row.stock_active || Number(row.on_hand) - Number(row.reserved || 0) < qty) throw fail(`${row.name || 'An item'} is no longer available in this quantity. Update your bag.`, 409, 'OUT_OF_STOCK');
    return {
      cart_item_id: Number(row.cart_item_id),
      variant_id: Number(row.variant_id),
      product_id: Number(row.product_id),
      qty,
      ...priceOf(row),
      offer_eligible: shiwang.eligible(row),
      name: row.name,
      size: row.size,
      colour: row.colour,
      image_url: row.image_url,
      ean_code: row.ean_code,
      is_innerwear: !!row.is_innerwear
    };
  }).sort((a, b) => a.variant_id - b.variant_id || a.cart_item_id - b.cart_item_id);
  const promotion = shiwang.applyOffer(baseItems, settings.now ?? Date.now());
  const items = promotion.items;
  const subtotal = money(items.reduce((sum, i) => sum + i.price * i.qty, 0));
  const mrp = money(items.reduce((sum, i) => sum + i.mrp * i.qty, 0));
  const threshold = Number(settings.freeShippingThreshold ?? 1000);
  const fee = Number(settings.shippingFee ?? 75);
  if (!Number.isFinite(threshold) || !Number.isFinite(fee) || threshold < 0 || fee < 0) throw fail('Shipping settings need an update.', 503);
  const charges = paymentMethod ? require('./commercePolicy').deliveryCharges(subtotal, paymentMethod) : {
    shipping: subtotal >= threshold ? 0 : fee
  };
  const shipping = charges.shipping;
  const maxRewardPoints = redemptionLimit(items, subtotal);
  if (points > maxRewardPoints) throw redemptionLimitError(maxRewardPoints);
  const payable = money(subtotal + shipping - points);
  if (paymentMethod === 'COD' && payable < 150) throw fail('Cash on delivery requires a minimum order payable of ₹150. Choose online payment or add items.', 409, 'COD_MINIMUM_TOTAL');
  const quote = {
    items,
    offers: promotion.offers,
    offer_discount: promotion.offer_discount,
    subtotal,
    mrp,
    discount: money(mrp - subtotal),
    ...charges,
    reward_points: points,
    max_reward_points: maxRewardPoints,
    max_redemption_percent: MAX_REDEMPTION_PERCENT,
    payable,
    ...(paymentMethod ? {
      pay_now: paymentMethod === 'ONLINE' ? payable : charges.cod_advance,
      balance_on_delivery: paymentMethod === 'COD' ? money(payable - charges.cod_advance) : 0
    } : {})
  };
  return {
    ...quote,
    fingerprint: crypto.createHash('sha256').update(JSON.stringify(quote)).digest('hex')
  };
}
function validSignature(order, payment, signature, secret) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(String(signature))) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${order}|${payment}`).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
function capturedPayment(payment, checkout) {
  return payment?.status === 'captured' && payment.order_id === checkout.gateway_order_id && Number(payment.amount) === Number(checkout.amount_paise) && payment.currency === 'INR';
}
module.exports = {
  fail,
  money,
  integer,
  priceOf,
  addressOf,
  makeQuote,
  validSignature,
  capturedPayment
};
