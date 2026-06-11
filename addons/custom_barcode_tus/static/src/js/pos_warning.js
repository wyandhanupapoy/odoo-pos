/** @odoo-module */

/**
 * POS Warning: Peringatan Pengemasan Khusus
 *
 * Menampilkan pop-up peringatan saat kasir men-scan atau memilih
 * produk yang ditandai sebagai "Butuh Pengemasan Khusus" (is_hazardous).
 *
 * Menggunakan field is_hazardous dari product.template, BUKAN
 * pengecekan nama produk secara hardcode.
 */

import { patch } from "@web/core/utils/patch";
import { ProductScreen } from "@point_of_sale/app/screens/product_screen/product_screen";

// DEBUG FLAG
const DEBUG = true;
function log(...args) {
    if (DEBUG) console.log("[POS Warning]", ...args);
}

console.log("[POS Warning] module loaded");

/**
 * Tampilkan popup peringatan pengemasan khusus
 * dengan desain modern yang sesuai style Odoo
 */
function showHazardousWarning(productName) {
    console.log("[POS Warning] Showing popup for:", productName);
    
    // Hapus popup lama jika ada
    const existing = document.getElementById("custom-warning-popup");
    if (existing) existing.remove();

    // Buat overlay background
    const overlay = document.createElement("div");
    overlay.id = "custom-warning-popup";
    overlay.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
        background: rgba(0,0,0,0.6); z-index: 99999;
        display: flex; justify-content: center; align-items: center;
        font-family: "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        backdrop-filter: blur(3px);
    `;

    // Buat kotak popup
    const popupBox = document.createElement("div");
    popupBox.style.cssText = `
        background: #ffffff; width: 460px; border-radius: 14px;
        box-shadow: 0 25px 50px rgba(0,0,0,0.3);
        overflow: hidden; animation: hazardSlideDown 0.3s forwards ease-out;
        transform: translateY(-20px); opacity: 0;
    `;

    // Tambahkan animasi CSS
    if (!document.getElementById("hazard-popup-style")) {
        const style = document.createElement("style");
        style.id = "hazard-popup-style";
        style.innerHTML = `
            @keyframes hazardSlideDown {
                to { transform: translateY(0); opacity: 1; }
            }
            @keyframes hazardShake {
                0%, 100% { transform: rotate(0deg); }
                25% { transform: rotate(-5deg); }
                75% { transform: rotate(5deg); }
            }
        `;
        document.head.appendChild(style);
    }

    // Isi konten Pop-Up
    popupBox.innerHTML = `
        <div style="
            background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%);
            color: white; padding: 20px; text-align: center;
        ">
            <div style="font-size: 42px; margin-bottom: 6px;
                        animation: hazardShake 0.5s ease-in-out 2;">
                ⚠️
            </div>
            <div style="font-size: 18px; font-weight: 700; letter-spacing: 1px;">
                PERINGATAN PENGEMASAN KHUSUS
            </div>
        </div>
        <div style="
            padding: 28px; font-size: 16px; color: #444;
            text-align: center; line-height: 1.7;
        ">
            Produk <b style="color: #e74c3c; font-size: 18px;">"${productName}"</b>
            ditandai sebagai barang yang membutuhkan
            <b>pengemasan khusus</b>.<br><br>
            <span style="color: #666;">
                Harap pastikan prosedur pengemasan sesuai standar
                keamanan toko sebelum diserahkan ke pelanggan!
            </span>
        </div>
        <div style="
            padding: 16px; background: #f8f9fa;
            text-align: center; border-top: 1px solid #eee;
        ">
            <button id="close-warning-btn" style="
                background: linear-gradient(135deg, #2c3e50 0%, #34495e 100%);
                color: white; border: none; padding: 13px 36px;
                font-size: 15px; border-radius: 8px; cursor: pointer;
                font-weight: 700; transition: all 0.2s ease;
                letter-spacing: 0.5px;
            ">
                ✓ SAYA MENGERTI
            </button>
        </div>
    `;

    overlay.appendChild(popupBox);
    document.body.appendChild(overlay);

    // Fungsi tombol tutup
    const closeBtn = document.getElementById("close-warning-btn");
    closeBtn.onmouseover = function () {
        this.style.background = "linear-gradient(135deg, #1a252f 0%, #2c3e50 100%)";
        this.style.transform = "scale(1.03)";
    };
    closeBtn.onmouseout = function () {
        this.style.background = "linear-gradient(135deg, #2c3e50 0%, #34495e 100%)";
        this.style.transform = "scale(1)";
    };
    closeBtn.addEventListener("click", () => overlay.remove());

    // Tutup juga jika klik di luar popup
    overlay.addEventListener("click", (e) => {
        if (e.target === overlay) overlay.remove();
    });
}

function getHazardousFlagFromVariantModel(pos, product) {
    try {
        const productModel = pos?.models?.["product.product"];
        if (!productModel || !product) {
            return false;
        }

        const productId = product.id;
        const templateId = product.product_tmpl_id?.id || product.product_tmpl_id;
        const allProducts = productModel.readAll();

        const matchedVariant = allProducts.find((variant) => {
            if (variant.id === productId) {
                return true;
            }
            if (templateId && variant.product_tmpl_id?.id === templateId) {
                return true;
            }
            return false;
        });

        return Boolean(matchedVariant?.is_hazardous);
    } catch (error) {
        log("❌ Error resolving hazardous flag:", error);
        return false;
    }
}

// =======================================================
// Patch ProductScreen untuk cek field is_hazardous
// =======================================================
patch(ProductScreen.prototype, {
    /**
     * Debug: log semua produk saat ProductScreen di-load
     */
    setup() {
        super.setup();
        log("✅ ProductScreen setup() called");
        
        // Cek produk di Odoo 19 models registry
        try {
            if (this.pos && this.pos.models && this.pos.models["product.product"]) {
                const allProducts = this.pos.models["product.product"].readAll();
                log(`📦 Total products loaded: ${allProducts.length}`);
                
                // Log 3 produk pertama
                const sampleProducts = allProducts.slice(0, 3);
                sampleProducts.forEach(p => {
                    log("Sample product:", {
                        id: p.id,
                        name: p.name,
                        barcode: p.barcode,
                        is_hazardous: p.is_hazardous,
                    });
                });
                
                // Cek produk dengan is_hazardous = true
                const hazardousProducts = allProducts.filter(p => p.is_hazardous);
                log(`⚠️ Hazardous products found: ${hazardousProducts.length}`);
                if (hazardousProducts.length > 0) {
                    hazardousProducts.forEach(p => {
                        log("  - ", p.name, "(is_hazardous:", p.is_hazardous, ")");
                    });
                }
            }
        } catch (error) {
            log("❌ Error logging products:", error);
        }
    },

    /**
     * Trigger saat produk di-klik di grid
     * Ini adalah method yang sebenarnya di-call di Odoo 19
     */
    async addProductToOrder(product) {
        log("🔍 addProductToOrder() called:", product?.name);
        log("   is_hazardous:", product?.is_hazardous);
        
        try {
            const isHazardous =
                Boolean(product?.is_hazardous) ||
                getHazardousFlagFromVariantModel(this.pos, product);

            log("   resolved is_hazardous:", isHazardous);

            if (isHazardous) {
                log("⚠️ HAZARDOUS PRODUCT DETECTED!");
                const productName = product.display_name || product.name || "Produk";
                showHazardousWarning(productName);
            }
        } catch (error) {
            log("❌ Error checking is_hazardous:", error);
        }
        
        // Panggil method parent
        return await super.addProductToOrder(product);
    },

    /**
     * Trigger saat barcode di-scan
     * Method yang sebenarnya di Odoo 19
     */
    async _barcodeProductAction(code) {
        log("🔍 _barcodeProductAction() called:", code?.base_code);
        
        try {
            // Cari produk berdasarkan barcode
            const product = this.pos.models["product.product"].getBy("barcode", code.base_code);
            
            if (product) {
                log("   Product found:", product.name);
                log("   is_hazardous:", product.is_hazardous);

                const isHazardous =
                    Boolean(product?.is_hazardous) ||
                    getHazardousFlagFromVariantModel(this.pos, product);

                log("   resolved is_hazardous:", isHazardous);

                if (isHazardous) {
                    log("⚠️ HAZARDOUS PRODUCT SCANNED!");
                    const productName = product.display_name || product.name || "Produk";
                    showHazardousWarning(productName);
                }
            } else {
                log("   Product not found in models registry");
            }
        } catch (error) {
            log("❌ Error in _barcodeProductAction:", error);
        }
        
        // Panggil method parent
        return await super._barcodeProductAction(code);
    },
});