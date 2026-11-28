<?php
/* ============================================================
   POS Sparepart Motor — Versi PHP
   Konfigurasi sederhana, semua di satu tempat.
   ============================================================ */

// Folder tempat file database SQLite disimpan.
// Folder ini dilindungi .htaccess (tidak bisa diakses dari web).
define('POS_DATA_DIR', __DIR__ . '/data');

// Nama file database di dalam folder data.
define('POS_DB_FILE', POS_DATA_DIR . '/pos.sqlite');

// Nama cookie session.
define('POS_SESSION_NAME', 'POSSESSID');

// Pengaturan default toko (dipakai sebelum pemilik mengubahnya di Pengaturan).
function pos_default_settings() {
    return [
        'storeName'   => 'Toko Sparepart Motor',
        'address'     => '',
        'phone'       => '',
        'footer'      => 'Terima kasih sudah berbelanja!',
        'logo'        => '',
        'paper'       => 58,          // 58 atau 80 (mm)
        'autoPrint'   => false,
        'printMethod' => 'system',    // system | bluetooth
    ];
}
