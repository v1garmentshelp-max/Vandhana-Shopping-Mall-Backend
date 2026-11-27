const test = require('node:test');
const assert = require('node:assert/strict');
const {deliveryCharges, orderRefundBasis, selectedRefund, cancellationEligibility} = require('../services/commercePolicy');
const {makeQuote} = require('../services/mobileRules');
const {salePayment,carrierAmounts}= require('../services/codAdvancePolicy');
const row = (price=890, qty=1) => ({cart_item_id:1,variant_id:5,product_id:9,quantity:qty,mrp:price,sale_price:price,b2c_discount_pct:0,on_hand:8,reserved:0,variant_active:true,product_active:true,stock_active:true,name:'Dress',size:'M',colour:'Green',category_names:[],gender:'WOMEN',is_innerwear:false});
const sale=(total=890,version=4,paid=150)=>({id:'test',payment_method:'COD',total,totals:{policy_version:version,shipping:version===4?0:150,cod_advance:150,cod_advance_paid:paid,reward_points:0}});
const items=[{id:'line-1',variant_id:5,qty:1,price:890}];
test('₹890 COD is ₹150 online and ₹740 on delivery with no additional fee',()=>{
 const quote=makeQuote([row()],0,{},'COD');
 assert.equal(quote.payable,890);assert.equal(quote.cod_fee,0);assert.equal(quote.delivery_fee,0);assert.equal(quote.cod_advance,150);assert.equal(quote.pay_now,150);assert.equal(quote.balance_on_delivery,740);assert.equal(quote.policy_version,4);
});
test('prepaid delivery policy remains unchanged',()=>{
 const quote=makeQuote([row()],0,{},'ONLINE');
 assert.equal(quote.payable,920);assert.equal(quote.cod_advance,0);assert.equal(quote.delivery_fee,30);
});
test('COD less than ₹150 is blocked rather than taking excess advance',()=>{
 assert.throws(()=>makeQuote([row(140)],0,{},'COD'),/minimum order payable of ₹150/);
});
test('new COD normal return holds back advance while exceptional unavailable replacement refunds full amount',()=>{
 const normal=orderRefundBasis(sale(),items);const exception=orderRefundBasis(sale(),items,{includeCodAdvance:true});
 assert.equal(normal.cash_paise,74000);assert.equal(normal.excluded_fees_paise,15000);assert.equal(selectedRefund(normal,[{sale_item_id:'line-1',qty:1}]).amount_paise,74000);
 assert.equal(exception.cash_paise,89000);assert.equal(selectedRefund(exception,[{sale_item_id:'line-1',qty:1}]).amount_paise,89000);
});
test('new COD respects 10% reward redemption without adding fee',()=>{
 const q=makeQuote([row()],80,{},'COD');assert.equal(q.payable,810);assert.equal(q.pay_now,150);assert.equal(q.balance_on_delivery,660);
 const s=sale(810);s.totals.reward_points=80;const b=orderRefundBasis(s,items);assert.equal(b.cash_paise,66000);
});
test('older COD order refund calculations are not retroactively changed',()=>{
 const old=sale(1040,3,150);old.totals.shipping=150;
 assert.equal(orderRefundBasis(old,items).cash_paise,89000);
});
test('COD Shiprocket collect amount excludes already-paid advance',()=>{
 const s=sale();assert.equal(salePayment(s).balance_on_delivery,740);
 const amounts=carrierAmounts(s,890);assert.equal(amounts.collection_amount,740);
});
test('before dispatch cancellation eligible and after dispatch blocked',()=>{
 const base={...sale(),status:'PLACED',created_at:'2026-01-01T00:00:00Z'};
 const early=cancellationEligibility(base,[],null,null,new Date('2026-11-27').getTime());assert.equal(early.eligible,true);
 const late=cancellationEligibility({...base,status:'SHIPPED'},[],null,null,new Date('2026-11-27').getTime());assert.equal(late.eligible,false);
});
