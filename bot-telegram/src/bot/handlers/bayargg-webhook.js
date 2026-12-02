import { bayarGgStatus } from '../../payments/bayargg.js';
import { handlePaymentSuccess, recoverActiveOrder } from './purchase.js';

export async function handleBayarGgWebhook(req, res, telegram) {
  try {
    const expectedSecret = String(process.env.BAYAR_GG_WEBHOOK_SECRET || '').trim();
    if (!expectedSecret || req.params?.secret !== expectedSecret) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    const invoiceId = String(req.body?.invoice_id || '').trim();
    if (!invoiceId) return res.json({ success: true, message: 'Ignored' });

    const verified = await bayarGgStatus(invoiceId);
    if (verified.transaction_status !== 'settlement') {
      return res.status(202).json({ success: true, message: 'Not paid yet' });
    }
    const { supabase } = await import('../../database/supabase.js');
    const { data: row } = await supabase.from('orders').select('order_id,total_amount,user_id')
      .eq('payment_provider', 'bayargg').eq('transaction_id', invoiceId).not('user_id', 'is', null).maybeSingle();
    if (!row) return res.json({ success: true, message: 'Order not found' });
    if (Math.round(Number(row.total_amount)) !== Math.round(Number(verified.gross_amount))) {
      return res.status(409).json({ success: false, error: 'Amount mismatch' });
    }
    await recoverActiveOrder(row.order_id);
    await handlePaymentSuccess(telegram, row.order_id, verified);
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error?.message || 'Webhook failed' });
  }
}
