/** @odoo-module */

/**
 * Midtrans Payment Integration untuk Odoo 19 POS
 *
 * Menangani:
 * - Memuat Snap.js dari Midtrans
 * - Membuat transaksi Snap saat metode QRIS/Midtrans dipilih
 * - Menampilkan popup pembayaran Midtrans
 * - Polling status pembayaran
 * - Auto-fill payment line setelah pembayaran berhasil
 */

import { patch } from "@web/core/utils/patch";
import { PaymentScreen } from "@point_of_sale/app/screens/payment_screen/payment_screen";
import { useService } from "@web/core/utils/hooks";
import { _t } from "@web/core/l10n/translation";
import { rpc } from "@web/core/network/rpc";

// State global untuk Snap.js
let snapLoaded = false;
let snapLoading = false;
let midtransConfig = null;
let configLoaded = false;

/**
 * Memuat script Snap.js dari Midtrans secara dinamis.
 */
function loadSnapScript(snapUrl, clientKey) {
    return new Promise((resolve, reject) => {
        if (snapLoaded) {
            resolve();
            return;
        }
        if (snapLoading) {
            // Tunggu loading selesai
            const checkInterval = setInterval(() => {
                if (snapLoaded) {
                    clearInterval(checkInterval);
                    resolve();
                }
            }, 200);
            return;
        }

        snapLoading = true;

        const script = document.createElement("script");
        script.src = snapUrl;
        script.setAttribute("data-client-key", clientKey);
        script.onload = () => {
            snapLoaded = true;
            snapLoading = false;
            console.log("✅ Midtrans Snap.js berhasil dimuat");
            resolve();
        };
        script.onerror = () => {
            snapLoading = false;
            console.error("❌ Gagal memuat Midtrans Snap.js");
            reject(new Error("Gagal memuat Midtrans Snap.js"));
        };
        document.head.appendChild(script);
    });
}

/**
 * Cek apakah metode pembayaran adalah Midtrans/QRIS
 */
function isMidtransPayment(paymentMethod) {
    if (!paymentMethod || !paymentMethod.name) return false;
    const name = paymentMethod.name.toUpperCase();
    return (
        name.includes("QRIS") ||
        name.includes("MIDTRANS") ||
        name.includes("GOPAY") ||
        name.includes("SHOPEEPAY")
    );
}

/**
 * Membuat popup overlay untuk status pembayaran
 */
function createStatusOverlay(message, type) {
    // Hapus overlay lama
    const existing = document.getElementById("midtrans-status-overlay");
    if (existing) existing.remove();

    const colors = {
        loading: {
            bg: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
            icon: "⏳",
        },
        success: {
            bg: "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)",
            icon: "✅",
        },
        error: {
            bg: "linear-gradient(135deg, #eb3349 0%, #f45c43 100%)",
            icon: "❌",
        },
        warning: {
            bg: "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)",
            icon: "⚠️",
        },
        info: {
            bg: "linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)",
            icon: "ℹ️",
        },
    };

    const style = colors[type] || colors.info;

    const overlay = document.createElement("div");
    overlay.id = "midtrans-status-overlay";
    overlay.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
        background: rgba(0,0,0,0.7); z-index: 99999;
        display: flex; justify-content: center; align-items: center;
        font-family: "Inter", "Segoe UI", Roboto, sans-serif;
        backdrop-filter: blur(5px);
    `;

    const popup = document.createElement("div");
    popup.style.cssText = `
        background: white; width: 420px; border-radius: 16px;
        box-shadow: 0 25px 60px rgba(0,0,0,0.4);
        overflow: hidden; animation: midtransSlideIn 0.3s ease-out;
    `;

    // Inject animation CSS
    if (!document.getElementById("midtrans-popup-style")) {
        const styleEl = document.createElement("style");
        styleEl.id = "midtrans-popup-style";
        styleEl.innerHTML = `
            @keyframes midtransSlideIn {
                from { transform: translateY(-30px) scale(0.95); opacity: 0; }
                to { transform: translateY(0) scale(1); opacity: 1; }
            }
            @keyframes midtransPulse {
                0%, 100% { opacity: 1; }
                50% { opacity: 0.5; }
            }
        `;
        document.head.appendChild(styleEl);
    }

    popup.innerHTML = `
        <div style="background: ${style.bg}; color: white; padding: 24px; text-align: center;">
            <div style="font-size: 48px; margin-bottom: 8px;">${style.icon}</div>
            <div style="font-size: 18px; font-weight: 700; letter-spacing: 0.5px;">
                MIDTRANS PAYMENT
            </div>
        </div>
        <div style="padding: 28px; font-size: 16px; color: #333; text-align: center; line-height: 1.7;">
            ${message}
        </div>
        ${
            type !== "loading"
                ? `<div style="padding: 16px 24px 24px; text-align: center;">
                    <button id="midtrans-close-btn" style="
                        background: #2c3e50; color: white; border: none;
                        padding: 12px 36px; font-size: 15px; border-radius: 8px;
                        cursor: pointer; font-weight: 600;
                        transition: all 0.2s ease;
                    ">TUTUP</button>
                </div>`
                : `<div style="padding: 16px 24px 24px; text-align: center;">
                    <div style="animation: midtransPulse 1.5s infinite; color: #999; font-size: 13px;">
                        Menunggu pembayaran...
                    </div>
                </div>`
        }
    `;

    overlay.appendChild(popup);
    document.body.appendChild(overlay);

    // Handler tombol close
    const closeBtn = document.getElementById("midtrans-close-btn");
    if (closeBtn) {
        closeBtn.onmouseover = function () {
            this.style.background = "#1a252f";
            this.style.transform = "scale(1.02)";
        };
        closeBtn.onmouseout = function () {
            this.style.background = "#2c3e50";
            this.style.transform = "scale(1)";
        };
        closeBtn.addEventListener("click", () => overlay.remove());
    }

    return overlay;
}

/**
 * Hapus status overlay
 */
function removeStatusOverlay() {
    const overlay = document.getElementById("midtrans-status-overlay");
    if (overlay) overlay.remove();
}

// =======================================================
// Patch PaymentScreen untuk integrasi Midtrans
// =======================================================
patch(PaymentScreen.prototype, {
    setup() {
        super.setup();
        this.orm = useService("orm");

        // Muat konfigurasi Midtrans saat screen diload
        this._loadMidtransConfig();
    },

    /**
     * Memuat konfigurasi Midtrans dari server (hanya sekali)
     */
    async _loadMidtransConfig() {
        if (configLoaded) return;

        try {
            const result = await rpc(
                "/pos/midtrans/config",
                {}
            );
            if (result && result.success) {
                midtransConfig = result.config;
                configLoaded = true;
                console.log("✅ Konfigurasi Midtrans dimuat:", midtransConfig);

                // Pre-load Snap.js
                if (midtransConfig.snap_url && midtransConfig.client_key) {
                    loadSnapScript(
                        midtransConfig.snap_url,
                        midtransConfig.client_key
                    ).catch((e) =>
                        console.warn("Snap.js pre-load gagal:", e)
                    );
                }
            } else {
                console.warn(
                    "⚠️ Konfigurasi Midtrans tidak tersedia:",
                    result?.error
                );
            }
        } catch (e) {
            console.warn("⚠️ Gagal memuat konfigurasi Midtrans:", e);
        }
    },

    /**
     * Override: Saat user memilih metode pembayaran
     */
    async addNewPaymentLine(paymentMethod) {
        const result = await super.addNewPaymentLine(...arguments);

        // Cek apakah ini pembayaran Midtrans/QRIS
        if (isMidtransPayment(paymentMethod)) {
            await this._handleMidtransPayment(paymentMethod);
        }

        return result;
    },

    /**
     * Handle flow pembayaran Midtrans
     */
    async _handleMidtransPayment(paymentMethod) {
        const order = this.currentOrder;

        if (!order) {
            createStatusOverlay(
                "Tidak ada order aktif!",
                "error"
            );
            return;
        }

        // Pastikan konfigurasi sudah dimuat
        if (!midtransConfig) {
            await this._loadMidtransConfig();
        }

        if (!midtransConfig) {
            createStatusOverlay(
                `<b>Konfigurasi Midtrans belum diatur!</b><br><br>
                Silakan buka:<br>
                <b>POS → Configuration → Midtrans Payment</b><br>
                dan masukkan Server Key & Client Key Anda.`,
                "error"
            );
            return;
        }

        // Ambil nominal dari baris pembayaran yang baru saja ditambahkan
        const selectedLine = order.getSelectedPaymentline();
        const dueAmount = selectedLine ? selectedLine.getAmount() : 0;

        if (dueAmount <= 0) {
            createStatusOverlay(
                "Tidak ada sisa pembayaran!",
                "warning"
            );
            return;
        }

        // Tampilkan loading
        createStatusOverlay(
            `<b>Membuat transaksi pembayaran...</b><br><br>
            Total: <b style="font-size: 22px; color: #2c3e50;">
                Rp ${dueAmount.toLocaleString("id-ID")}
            </b>`,
            "loading"
        );

        try {
            // Pastikan Snap.js sudah dimuat
            await loadSnapScript(
                midtransConfig.snap_url,
                midtransConfig.client_key
            );

            // Buat transaksi di server
            const orderName = order.name || order.uid || "POS-Order";
            const response = await rpc(
                "/pos/midtrans/create",
                {
                    order_id: orderName,
                    gross_amount: dueAmount,
                    pos_order_name: orderName,
                }
            );

            removeStatusOverlay();

            if (!response || !response.success) {
                createStatusOverlay(
                    `<b>Gagal membuat transaksi!</b><br><br>
                    ${response?.error || "Error tidak diketahui"}<br><br>
                    <small style="color: #999;">
                        Periksa Server Key di konfigurasi Midtrans
                    </small>`,
                    "error"
                );
                return;
            }

            // Buka popup pembayaran Midtrans Snap
            await this._openSnapPopup(
                response.token,
                response.order_id,
                paymentMethod,
                dueAmount
            );
        } catch (error) {
            removeStatusOverlay();
            console.error("Error Midtrans payment:", error);
            createStatusOverlay(
                `<b>Terjadi kesalahan!</b><br><br>
                ${error.message || "Koneksi ke server gagal"}<br><br>
                <small style="color: #999;">
                    Periksa koneksi internet dan coba lagi
                </small>`,
                "error"
            );
        }
    },

    /**
     * Buka popup Midtrans Snap untuk pembayaran
     */
    async _openSnapPopup(token, orderId, paymentMethod, amount) {
        return new Promise((resolve) => {
            if (typeof window.snap === "undefined") {
                createStatusOverlay(
                    `<b>Snap.js belum dimuat!</b><br><br>
                    Pastikan koneksi internet stabil dan
                    Client Key sudah benar.`,
                    "error"
                );
                resolve();
                return;
            }

            // Buka popup pembayaran Midtrans
            window.snap.pay(token, {
                // Callback: Pembayaran berhasil
                onSuccess: (result) => {
                    console.log("✅ Midtrans Payment SUCCESS:", result);
                    this._onPaymentSuccess(
                        result, orderId, paymentMethod, amount
                    );
                    resolve();
                },

                // Callback: Pembayaran pending (menunggu)
                onPending: (result) => {
                    console.log("⏳ Midtrans Payment PENDING:", result);
                    this._onPaymentPending(
                        result, orderId, paymentMethod, amount
                    );
                    resolve();
                },

                // Callback: Pembayaran error
                onError: (result) => {
                    console.error("❌ Midtrans Payment ERROR:", result);
                    this._onPaymentError(result, orderId);
                    resolve();
                },

                // Callback: User menutup popup
                onClose: () => {
                    console.log("🚪 Midtrans popup ditutup oleh user");
                    this._onPaymentClose(orderId);
                    resolve();
                },
            });
        });
    },

    /**
     * Callback: Pembayaran berhasil
     */
    _onPaymentSuccess(result, orderId, paymentMethod, amount) {
        // Set jumlah pembayaran di payment line
        this._setPaymentAmount(paymentMethod, amount);

        // Update status di server
        this._updateTransactionStatus(orderId);

        createStatusOverlay(
            `<div style="color: #27ae60; font-size: 24px; font-weight: 700; margin-bottom: 12px;">
                PEMBAYARAN BERHASIL! 🎉
            </div>
            <div style="margin-bottom: 8px;">
                <b>Order:</b> ${orderId}
            </div>
            <div style="margin-bottom: 8px;">
                <b>Total:</b> Rp ${amount.toLocaleString("id-ID")}
            </div>
            <div style="margin-bottom: 8px;">
                <b>Metode:</b> ${result.payment_type || "QRIS"}
            </div>
            <div style="color: #27ae60; font-weight: 600; margin-top: 12px;">
                Pembayaran telah dikonfirmasi oleh Midtrans
            </div>`,
            "success"
        );
    },

    /**
     * Callback: Pembayaran pending
     */
    _onPaymentPending(result, orderId, paymentMethod, amount) {
        // Untuk QRIS/e-wallet, pending biasanya berarti sudah dibayar
        // tapi belum dikonfirmasi. Kita auto-fill amount.
        this._setPaymentAmount(paymentMethod, amount);

        // Mulai polling status
        this._pollTransactionStatus(orderId, paymentMethod, amount);

        createStatusOverlay(
            `<div style="color: #f39c12; font-size: 20px; font-weight: 700; margin-bottom: 12px;">
                MENUNGGU KONFIRMASI ⏳
            </div>
            <div style="margin-bottom: 8px;">
                <b>Order:</b> ${orderId}
            </div>
            <div style="margin-bottom: 8px;">
                <b>Total:</b> Rp ${amount.toLocaleString("id-ID")}
            </div>
            <div style="color: #666; margin-top: 12px;">
                Pembayaran sedang diproses oleh Midtrans.<br>
                Status akan diperbarui otomatis.
            </div>`,
            "warning"
        );
    },

    /**
     * Callback: Pembayaran error
     */
    _onPaymentError(result, orderId) {
        this._updateTransactionStatus(orderId);

        createStatusOverlay(
            `<div style="color: #e74c3c; font-size: 20px; font-weight: 700; margin-bottom: 12px;">
                PEMBAYARAN GAGAL ❌
            </div>
            <div style="margin-bottom: 8px;">
                <b>Order:</b> ${orderId}
            </div>
            <div style="color: #666; margin-top: 12px;">
                ${result.status_message || "Pembayaran tidak berhasil diproses."}<br>
                Silakan coba kembali.
            </div>`,
            "error"
        );
    },

    /**
     * Callback: User menutup popup tanpa membayar
     */
    _onPaymentClose(orderId) {
        createStatusOverlay(
            `<div style="color: #7f8c8d; font-size: 20px; font-weight: 700; margin-bottom: 12px;">
                PEMBAYARAN DIBATALKAN
            </div>
            <div style="color: #666; margin-top: 8px;">
                Popup pembayaran ditutup.<br>
                Anda dapat memilih metode pembayaran lain<br>
                atau mencoba kembali.
            </div>`,
            "info"
        );
    },

    /**
     * Set jumlah pembayaran pada payment line
     */
    _setPaymentAmount(paymentMethod, amount) {
        try {
            const order = this.currentOrder;
            if (!order) return;

            const selectedLine = order.getSelectedPaymentline() || order.payment_ids.find(
                (line) => line.payment_method_id.id === paymentMethod.id
            );
            if (selectedLine) {
                selectedLine.setAmount(amount);
            }
        } catch (error) {
            console.error("Error setting payment amount:", error);
        }
    },

    /**
     * Update status transaksi di server
     */
    async _updateTransactionStatus(orderId) {
        try {
            await rpc("/pos/midtrans/status", {
                midtrans_order_id: orderId,
            });
        } catch (e) {
            console.warn("Gagal update status transaksi:", e);
        }
    },

    /**
     * Polling status transaksi setiap 5 detik (max 12 kali = 1 menit)
     */
    _pollTransactionStatus(orderId, paymentMethod, amount) {
        let pollCount = 0;
        const maxPolls = 12;

        const pollInterval = setInterval(async () => {
            pollCount++;

            if (pollCount > maxPolls) {
                clearInterval(pollInterval);
                console.log(
                    "Polling status selesai (timeout):",
                    orderId
                );
                return;
            }

            try {
                const result = await rpc(
                    "/pos/midtrans/status",
                    { midtrans_order_id: orderId }
                );

                if (result && result.success) {
                    const status = result.transaction_status;

                    if (status === "settlement" || status === "capture") {
                        clearInterval(pollInterval);
                        removeStatusOverlay();

                        this._setPaymentAmount(paymentMethod, amount);

                        createStatusOverlay(
                            `<div style="color: #27ae60; font-size: 24px; font-weight: 700;">
                                PEMBAYARAN BERHASIL! 🎉
                            </div>
                            <div style="margin-top: 12px;">
                                <b>Order:</b> ${orderId}<br>
                                <b>Total:</b> Rp ${amount.toLocaleString("id-ID")}<br>
                                <b>Metode:</b> ${result.payment_type || "QRIS"}
                            </div>`,
                            "success"
                        );
                    } else if (
                        ["deny", "cancel", "expire", "failure"].includes(
                            status
                        )
                    ) {
                        clearInterval(pollInterval);
                        removeStatusOverlay();
                        createStatusOverlay(
                            `<b>Pembayaran ${status}</b><br><br>
                            ${result.status_message || ""}`,
                            "error"
                        );
                    }
                }
            } catch (e) {
                console.warn("Polling error:", e);
            }
        }, 5000);
    },
});
