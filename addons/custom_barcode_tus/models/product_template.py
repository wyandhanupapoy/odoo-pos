from odoo import models, api, fields
import random


class ProductTemplate(models.Model):
    _inherit = 'product.template'

    # Checkbox baru untuk fitur Pop-Up Peringatan Kasir
    is_hazardous = fields.Boolean(
        string="Butuh Pengemasan Khusus",
        default=False,
        help="Centang jika produk ini membutuhkan pengemasan khusus "
             "(barang kimia, mudah pecah, dll). Kasir akan mendapat "
             "peringatan pop-up saat produk ini di-scan di POS."
    )

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            # Jika produk dibuat tapi barcode kosong, buatkan otomatis
            if not vals.get('barcode'):
                # Generate barcode 13 digit format EAN-13 dengan prefix 899 (Indonesia)
                random_code = str(random.randint(1000000000, 9999999999))
                vals['barcode'] = f"899{random_code}"
        return super().create(vals_list)

    @api.model
    def _load_pos_data_fields(self, config):
        result = super()._load_pos_data_fields(config)
        if 'is_hazardous' not in result:
            result.append('is_hazardous')
        return result