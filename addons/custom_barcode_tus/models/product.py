from odoo import models, api, fields


class ProductProduct(models.Model):
    _inherit = 'product.product'

    # Computed field: inherit dari product.template
    is_hazardous = fields.Boolean(
        compute='_compute_is_hazardous',
        inverse='_inverse_is_hazardous',
        search='_search_is_hazardous',
        string="Butuh Pengemasan Khusus",
        help="Centang jika produk ini membutuhkan pengemasan khusus",
    )

    @api.depends('product_tmpl_id.is_hazardous')
    def _compute_is_hazardous(self):
        """Compute is_hazardous dari product.template"""
        for record in self:
            record.is_hazardous = record.product_tmpl_id.is_hazardous

    def _inverse_is_hazardous(self):
        """Inverse: update product.template saat product.product di-update"""
        for record in self:
            record.product_tmpl_id.is_hazardous = record.is_hazardous

    @api.model
    def _search_is_hazardous(self, operator, value):
        """Search untuk product yang hazardous"""
        return [('product_tmpl_id.is_hazardous', operator, value)]

    @api.model
    def _load_pos_data_fields(self, config):
        """Ensure is_hazardous di-load ke POS"""
        result = super()._load_pos_data_fields(config)
        if 'is_hazardous' not in result:
            result.append('is_hazardous')
        return result