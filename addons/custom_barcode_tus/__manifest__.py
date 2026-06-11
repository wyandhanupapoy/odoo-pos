{
    'name': 'Custom Barcode & Midtrans POS - Toko Utama Sentosa',
    'version': '2.0',
    'summary': 'Auto-generate barcode, Peringatan Pengemasan, & Integrasi Midtrans QRIS',
    'description': """
        Modul kustom untuk Toko Utama Sentosa:
        - Auto-generate barcode untuk produk baru
        - Pop-up peringatan pengemasan khusus untuk barang berbahaya
        - Integrasi Payment Gateway Midtrans (Sandbox/Production)
        - Pembayaran QRIS melalui Midtrans Snap
        - Pencatatan log transaksi pembayaran
        - Pengecekan status pembayaran otomatis
    """,
    'category': 'Point of Sale',
    'author': 'Toko Utama Sentosa',
    'depends': ['product', 'point_of_sale'],
    'data': [
        'security/ir.model.access.csv',
        'data/midtrans_config_data.xml',
        'views/product_views.xml',
        'views/midtrans_config_views.xml',
        'views/midtrans_transaction_views.xml',
    ],
    'assets': {
        'point_of_sale._assets_pos': [
            'custom_barcode_tus/static/src/js/pos_warning.js',
            'custom_barcode_tus/static/src/js/midtrans_payment.js',
            'custom_barcode_tus/static/src/xml/midtrans_popup.xml',
        ],
    },
    'installable': True,
    'application': False,
    'license': 'LGPL-3',
}