import json
import logging

from odoo import http
from odoo.http import request
import requests
import base64
import random

_logger = logging.getLogger(__name__)


class MidtransController(http.Controller):
    """
    Controller untuk integrasi Midtrans Payment Gateway dengan POS.

    Endpoint:
    - /pos/midtrans/config     : Ambil konfigurasi client-safe untuk frontend
    - /pos/midtrans/create     : Buat transaksi Snap baru
    - /pos/midtrans/status     : Cek status transaksi
    - /pos/midtrans/callback   : Webhook callback dari Midtrans
    """

    def _get_midtrans_headers(self, server_key):
        """Generate auth headers untuk Midtrans API."""
        auth_string = f"{server_key}:"
        encoded_auth = base64.b64encode(auth_string.encode()).decode()
        return {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Authorization": f"Basic {encoded_auth}",
        }

    # ===================================================================
    # 1. Ambil Konfigurasi Client (aman untuk frontend)
    # ===================================================================
    @http.route('/pos/midtrans/config', type='json', auth='user', methods=['POST'])
    def get_midtrans_config(self):
        """
        Mengembalikan konfigurasi Midtrans yang aman untuk frontend.
        TIDAK mengirim server_key ke client.
        """
        try:
            config = request.env['midtrans.config'].sudo().get_client_config()
            if not config:
                return {
                    'success': False,
                    'error': 'Konfigurasi Midtrans belum diatur. '
                             'Silakan buka POS > Configuration > Midtrans Payment.',
                }
            return {'success': True, 'config': config}
        except Exception as e:
            _logger.exception("Error mengambil konfigurasi Midtrans")
            return {'success': False, 'error': str(e)}

    # ===================================================================
    # 2. Buat Transaksi Midtrans Snap
    # ===================================================================
    @http.route('/pos/midtrans/create', type='json', auth='user', methods=['POST'])
    def create_midtrans_transaction(self, order_id, gross_amount,
                                     pos_order_name='', customer_name='',
                                     customer_email='', items=None):
        """
        Membuat transaksi Snap baru di Midtrans.
        Mengembalikan snap_token dan redirect_url.
        """
        try:
            # Ambil konfigurasi
            config = request.env['midtrans.config'].sudo().get_config()
            if not config or not config.get('server_key'):
                return {
                    'success': False,
                    'error': 'Server Key Midtrans belum dikonfigurasi!',
                }

            server_key = config['server_key']
            api_url = config['api_url']
            enabled_payments = config.get('enabled_payments', [])
            merchant_name = config.get('merchant_name', 'Toko Utama Sentosa')

            # Buat order_id unik agar tidak duplikat di Midtrans
            unique_order_id = f"TUS-{order_id}-{random.randint(1000, 9999)}"

            # Payload transaksi
            payload = {
                "transaction_details": {
                    "order_id": unique_order_id,
                    "gross_amount": int(gross_amount),
                },
                "enabled_payments": enabled_payments,
            }

            # Tambahkan info customer jika ada
            if customer_name or customer_email:
                payload["customer_details"] = {}
                if customer_name:
                    payload["customer_details"]["first_name"] = customer_name
                if customer_email:
                    payload["customer_details"]["email"] = customer_email

            # Tambahkan item details jika ada
            if items:
                payload["item_details"] = items

            # Kirim ke Midtrans Snap API
            headers = self._get_midtrans_headers(server_key)
            _logger.info(
                "Mengirim transaksi ke Midtrans: order=%s, amount=%s",
                unique_order_id, gross_amount,
            )

            response = requests.post(
                api_url, json=payload, headers=headers, timeout=30,
            )
            result = response.json()

            _logger.info("Response Midtrans: %s", result)

            # Simpan log transaksi
            session = request.env['pos.session'].sudo().search(
                [('state', '=', 'opened')], limit=1,
            )
            request.env['midtrans.transaction'].sudo().create({
                'order_id': unique_order_id,
                'pos_order_name': pos_order_name or order_id,
                'snap_token': result.get('token', ''),
                'redirect_url': result.get('redirect_url', ''),
                'gross_amount': float(gross_amount),
                'transaction_status': 'pending',
                'response_data': json.dumps(result, indent=2),
                'session_id': session.id if session else False,
            })

            if result.get('token'):
                return {
                    'success': True,
                    'token': result['token'],
                    'redirect_url': result.get('redirect_url', ''),
                    'order_id': unique_order_id,
                }
            else:
                error_msg = result.get(
                    'error_messages',
                    result.get('status_message', 'Unknown error'),
                )
                return {'success': False, 'error': str(error_msg)}

        except requests.Timeout:
            _logger.error("Timeout saat menghubungi Midtrans API")
            return {
                'success': False,
                'error': 'Timeout: Midtrans API tidak merespons. '
                         'Periksa koneksi internet.',
            }
        except requests.ConnectionError:
            _logger.error("Connection error ke Midtrans API")
            return {
                'success': False,
                'error': 'Tidak dapat terhubung ke Midtrans. '
                         'Periksa koneksi internet.',
            }
        except Exception as e:
            _logger.exception("Error saat membuat transaksi Midtrans")
            return {'success': False, 'error': str(e)}

    # ===================================================================
    # 3. Cek Status Transaksi
    # ===================================================================
    @http.route('/pos/midtrans/status', type='json', auth='user', methods=['POST'])
    def check_transaction_status(self, midtrans_order_id):
        """
        Mengecek status transaksi di Midtrans via Core API.
        """
        try:
            config = request.env['midtrans.config'].sudo().get_config()
            if not config or not config.get('server_key'):
                return {
                    'success': False,
                    'error': 'Server Key belum dikonfigurasi!',
                }

            server_key = config['server_key']
            status_url = config['status_url']

            # GET /v2/{order_id}/status
            url = f"{status_url}/{midtrans_order_id}/status"
            headers = self._get_midtrans_headers(server_key)

            response = requests.get(url, headers=headers, timeout=15)
            result = response.json()

            _logger.info(
                "Status transaksi %s: %s",
                midtrans_order_id, result.get('transaction_status'),
            )

            # Update log transaksi di database
            tx = request.env['midtrans.transaction'].sudo().search(
                [('order_id', '=', midtrans_order_id)], limit=1,
            )
            if tx:
                status = result.get('transaction_status', 'pending')
                # Map Midtrans status ke selection field
                valid_statuses = [
                    'pending', 'capture', 'settlement', 'deny',
                    'cancel', 'expire', 'failure', 'refund',
                ]
                if status not in valid_statuses:
                    status = 'error'

                tx.write({
                    'transaction_status': status,
                    'payment_type': result.get('payment_type', ''),
                    'midtrans_transaction_id': result.get('transaction_id', ''),
                    'status_message': result.get('status_message', ''),
                    'response_data': json.dumps(result, indent=2),
                })

            return {
                'success': True,
                'transaction_status': result.get('transaction_status', ''),
                'payment_type': result.get('payment_type', ''),
                'status_message': result.get('status_message', ''),
                'gross_amount': result.get('gross_amount', ''),
                'order_id': midtrans_order_id,
            }

        except Exception as e:
            _logger.exception("Error cek status transaksi Midtrans")
            return {'success': False, 'error': str(e)}

    # ===================================================================
    # 4. Webhook Callback dari Midtrans (Payment Notification)
    # ===================================================================
    @http.route(
        '/pos/midtrans/notification',
        type='json', auth='public', methods=['POST'], csrf=False,
    )
    def midtrans_notification(self):
        """
        Menerima notifikasi pembayaran dari Midtrans.
        Endpoint ini dipanggil oleh Midtrans saat status pembayaran berubah.

        Konfigurasi URL notifikasi di dashboard Midtrans:
        Settings > Configuration > Payment Notification URL
        URL: https://your-odoo-domain.com/pos/midtrans/notification
        """
        try:
            data = request.jsonrequest
            _logger.info(
                "Midtrans notification received: %s", json.dumps(data),
            )

            order_id = data.get('order_id', '')
            transaction_status = data.get('transaction_status', '')
            payment_type = data.get('payment_type', '')
            transaction_id = data.get('transaction_id', '')
            status_message = data.get('status_message', '')

            # Cari transaksi di database
            tx = request.env['midtrans.transaction'].sudo().search(
                [('order_id', '=', order_id)], limit=1,
            )

            if tx:
                valid_statuses = [
                    'pending', 'capture', 'settlement', 'deny',
                    'cancel', 'expire', 'failure', 'refund',
                ]
                if transaction_status not in valid_statuses:
                    transaction_status = 'error'

                tx.write({
                    'transaction_status': transaction_status,
                    'payment_type': payment_type,
                    'midtrans_transaction_id': transaction_id,
                    'status_message': status_message,
                    'response_data': json.dumps(data, indent=2),
                })

                _logger.info(
                    "Transaksi %s diupdate: status=%s, payment=%s",
                    order_id, transaction_status, payment_type,
                )
            else:
                _logger.warning(
                    "Transaksi %s tidak ditemukan di database!", order_id,
                )

            return {'status': 'ok'}

        except Exception as e:
            _logger.exception("Error memproses notifikasi Midtrans")
            return {'status': 'error', 'message': str(e)}