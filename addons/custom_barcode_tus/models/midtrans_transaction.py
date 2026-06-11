from odoo import models, fields


class MidtransTransaction(models.Model):
    """
    Model untuk menyimpan log transaksi Midtrans.
    Setiap pembayaran QRIS/Midtrans dari POS dicatat di sini.
    """
    _name = 'midtrans.transaction'
    _description = 'Log Transaksi Midtrans'
    _order = 'create_date desc'
    _rec_name = 'order_id'

    order_id = fields.Char(
        string="Order ID",
        required=True,
        index=True,
        help="Order ID unik yang dikirim ke Midtrans.",
    )
    pos_order_name = fields.Char(
        string="Nama Order POS",
        help="Nama/referensi order dari POS Odoo.",
    )
    snap_token = fields.Char(
        string="Snap Token",
        help="Token Snap yang digenerate oleh Midtrans.",
    )
    redirect_url = fields.Char(
        string="Redirect URL",
        help="URL redirect ke halaman pembayaran Midtrans.",
    )
    gross_amount = fields.Float(
        string="Total Pembayaran",
        digits=(16, 2),
        help="Jumlah yang harus dibayar.",
    )
    payment_type = fields.Char(
        string="Tipe Pembayaran",
        help="Metode pembayaran yang digunakan (gopay, shopeepay, dll).",
    )
    transaction_status = fields.Selection(
        selection=[
            ('pending', 'Menunggu Pembayaran'),
            ('capture', 'Ditangkap'),
            ('settlement', 'Berhasil'),
            ('deny', 'Ditolak'),
            ('cancel', 'Dibatalkan'),
            ('expire', 'Kedaluwarsa'),
            ('failure', 'Gagal'),
            ('refund', 'Dikembalikan'),
            ('error', 'Error'),
        ],
        string="Status Transaksi",
        default='pending',
        index=True,
    )
    midtrans_transaction_id = fields.Char(
        string="Midtrans Transaction ID",
        help="Transaction ID dari Midtrans.",
    )
    response_data = fields.Text(
        string="Response Data (JSON)",
        help="Raw JSON response dari Midtrans untuk debugging.",
    )
    status_message = fields.Char(
        string="Pesan Status",
        help="Pesan status dari Midtrans.",
    )
    session_id = fields.Many2one(
        'pos.session',
        string="POS Session",
        help="Session POS saat transaksi dibuat.",
    )
