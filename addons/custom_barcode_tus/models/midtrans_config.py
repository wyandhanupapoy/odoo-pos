from odoo import models, fields, api


class MidtransConfig(models.Model):
    """
    Model konfigurasi Midtrans.
    Menyimpan Server Key, Client Key, dan pengaturan environment.
    Hanya boleh ada 1 record (singleton pattern via XML data).
    """
    _name = 'midtrans.config'
    _description = 'Konfigurasi Midtrans Payment Gateway'

    name = fields.Char(
        string="Nama Konfigurasi",
        default="Midtrans Payment Gateway",
        required=True,
    )
    server_key = fields.Char(
        string="Server Key",
        required=True,
        help="Server Key dari dashboard Midtrans. "
             "Untuk sandbox: Mid-server-xxxxx",
    )
    client_key = fields.Char(
        string="Client Key",
        required=True,
        help="Client Key dari dashboard Midtrans. "
             "Untuk sandbox: Mid-client-xxxxx",
    )
    is_production = fields.Boolean(
        string="Mode Production",
        default=False,
        help="Aktifkan untuk menggunakan environment production. "
             "Nonaktifkan untuk sandbox/testing.",
    )
    is_3ds = fields.Boolean(
        string="3D Secure",
        default=True,
        help="Aktifkan 3D Secure untuk keamanan tambahan pada pembayaran kartu.",
    )
    enabled_payments = fields.Char(
        string="Metode Pembayaran Aktif",
        default="gopay,shopeepay,other_qris,bca_va,bni_va,bri_va",
        help="Daftar metode pembayaran yang diaktifkan, pisahkan dengan koma. "
             "Contoh: gopay,shopeepay,other_qris,bca_va,bni_va,bri_va",
    )
    merchant_name = fields.Char(
        string="Nama Merchant",
        default="Toko Utama Sentosa",
        help="Nama toko yang akan ditampilkan di halaman pembayaran Midtrans.",
    )

    @api.model
    def get_config(self):
        """Ambil konfigurasi Midtrans aktif (singleton)."""
        config = self.search([], limit=1)
        if not config:
            return {}
        return {
            'server_key': config.server_key,
            'client_key': config.client_key,
            'is_production': config.is_production,
            'is_3ds': config.is_3ds,
            'enabled_payments': [
                p.strip()
                for p in (config.enabled_payments or '').split(',')
                if p.strip()
            ],
            'merchant_name': config.merchant_name or 'Toko Utama Sentosa',
            'snap_url': (
                'https://app.midtrans.com/snap/snap.js'
                if config.is_production
                else 'https://app.sandbox.midtrans.com/snap/snap.js'
            ),
            'api_url': (
                'https://app.midtrans.com/snap/v1/transactions'
                if config.is_production
                else 'https://app.sandbox.midtrans.com/snap/v1/transactions'
            ),
            'status_url': (
                'https://api.midtrans.com/v2'
                if config.is_production
                else 'https://api.sandbox.midtrans.com/v2'
            ),
        }

    @api.model
    def get_client_config(self):
        """
        Ambil konfigurasi yang aman untuk dikirim ke frontend POS.
        TIDAK BOLEH mengirim server_key ke frontend!
        """
        config = self.search([], limit=1)
        if not config:
            return {}
        return {
            'client_key': config.client_key,
            'is_production': config.is_production,
            'merchant_name': config.merchant_name or 'Toko Utama Sentosa',
            'snap_url': (
                'https://app.midtrans.com/snap/snap.js'
                if config.is_production
                else 'https://app.sandbox.midtrans.com/snap/snap.js'
            ),
        }
