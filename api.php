<?php
/* ============================================================
   POS Sparepart Motor — API (PHP murni + SQLite via PDO)
   Semua aksi dipanggil dari app.js lewat fetch:
     api.php?action=<aksi>   (GET untuk baca, POST JSON untuk tulis)
   ============================================================ */
require __DIR__ . '/config.php';

/* ---------- Session (cookie httponly) ---------- */
session_name(POS_SESSION_NAME);
session_set_cookie_params([
    'httponly' => true,
    'samesite' => 'Lax',
    'secure'   => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
]);
session_start();

header('Content-Type: application/json; charset=utf-8');

/* ---------- Database ---------- */
function db() {
    static $pdo = null;
    if ($pdo !== null) return $pdo;
    if (!is_dir(POS_DATA_DIR)) mkdir(POS_DATA_DIR, 0775, true);
    $pdo = new PDO('sqlite:' . POS_DB_FILE, null, null, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA busy_timeout = 5000');
    pos_migrate($pdo);
    return $pdo;
}

function pos_migrate(PDO $pdo) {
    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT DEFAULT '',
        name TEXT NOT NULL,
        category TEXT DEFAULT '',
        brand TEXT DEFAULT '',
        cost INTEGER NOT NULL DEFAULT 0,
        sell INTEGER NOT NULL DEFAULT 0,
        stock INTEGER NOT NULL DEFAULT 0,
        unit TEXT DEFAULT 'pcs'
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice TEXT NOT NULL,
        date TEXT NOT NULL,
        customer TEXT DEFAULT '',
        subtotal INTEGER NOT NULL DEFAULT 0,
        discount INTEGER NOT NULL DEFAULT 0,
        total INTEGER NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'Tunai',
        paid INTEGER NOT NULL DEFAULT 0,
        change_amount INTEGER NOT NULL DEFAULT 0
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS transaction_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        product_id INTEGER NULL,
        name TEXT NOT NULL,
        sell INTEGER NOT NULL DEFAULT 0,
        cost INTEGER NOT NULL DEFAULT 0,
        qty INTEGER NOT NULL DEFAULT 1,
        manual INTEGER NOT NULL DEFAULT 0
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS kasbon (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer TEXT NOT NULL,
        phone TEXT DEFAULT '',
        amount INTEGER NOT NULL DEFAULT 0,
        paid INTEGER NOT NULL DEFAULT 0,
        date TEXT NOT NULL,
        due TEXT DEFAULT '',
        note TEXT DEFAULT ''
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS kasbon_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kasbon_id INTEGER NOT NULL REFERENCES kasbon(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        amount INTEGER NOT NULL DEFAULT 0
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
    )");
}

/* ---------- Util ---------- */
function out($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function fail($msg, $code = 400) { out(['ok' => false, 'error' => $msg], $code); }
function body() {
    $raw = file_get_contents('php://input');
    $d = json_decode($raw ?: '', true);
    return is_array($d) ? $d : [];
}
function require_login() {
    if (empty($_SESSION['user_id'])) fail('Belum login.', 401);
}
function valid_username($u) {
    return is_string($u) && preg_match('/^[a-z0-9._-]{3,}$/', $u);
}
function settings_all(PDO $pdo) {
    $s = pos_default_settings();
    foreach ($pdo->query("SELECT key, value FROM settings") as $row) {
        $v = json_decode($row['value'], true);
        $s[$row['key']] = $v === null && $row['value'] !== 'null' ? $row['value'] : $v;
    }
    return $s;
}
function settings_set(PDO $pdo, array $pairs) {
    $allowed = array_keys(pos_default_settings());
    $st = $pdo->prepare("INSERT INTO settings(key, value) VALUES(?, ?)
                         ON CONFLICT(key) DO UPDATE SET value = excluded.value");
    foreach ($pairs as $k => $v) {
        if (!in_array($k, $allowed, true)) continue;
        $st->execute([$k, json_encode($v)]);
    }
}
function product_row($r) {
    return [
        'id' => (string)$r['id'], 'code' => $r['code'] ?? '', 'name' => $r['name'],
        'category' => $r['category'] ?? '', 'brand' => $r['brand'] ?? '',
        'cost' => (int)$r['cost'], 'sell' => (int)$r['sell'],
        'stock' => (int)$r['stock'], 'unit' => $r['unit'] ?: 'pcs',
    ];
}
function products_all(PDO $pdo) {
    return array_map('product_row', $pdo->query("SELECT * FROM products ORDER BY name")->fetchAll());
}
function transactions_all(PDO $pdo) {
    $items = [];
    foreach ($pdo->query("SELECT * FROM transaction_items ORDER BY id") as $it) {
        $items[$it['transaction_id']][] = [
            'productId' => $it['product_id'] === null ? null : (string)$it['product_id'],
            'name' => $it['name'], 'sell' => (int)$it['sell'], 'cost' => (int)$it['cost'],
            'qty' => (int)$it['qty'], 'manual' => (bool)$it['manual'],
        ];
    }
    $res = [];
    foreach ($pdo->query("SELECT * FROM transactions ORDER BY id") as $t) {
        $res[] = [
            'id' => (string)$t['id'], 'invoice' => $t['invoice'], 'date' => $t['date'],
            'customer' => $t['customer'] ?? '', 'items' => $items[$t['id']] ?? [],
            'subtotal' => (int)$t['subtotal'], 'discount' => (int)$t['discount'],
            'total' => (int)$t['total'], 'paymentMethod' => $t['payment_method'],
            'paid' => (int)$t['paid'], 'change' => (int)$t['change_amount'],
        ];
    }
    return $res;
}
function kasbon_all(PDO $pdo) {
    $pays = [];
    foreach ($pdo->query("SELECT * FROM kasbon_payments ORDER BY id") as $p) {
        $pays[$p['kasbon_id']][] = ['date' => $p['date'], 'amount' => (int)$p['amount']];
    }
    $res = [];
    foreach ($pdo->query("SELECT * FROM kasbon ORDER BY id") as $k) {
        $res[] = [
            'id' => (string)$k['id'], 'customer' => $k['customer'], 'phone' => $k['phone'] ?? '',
            'amount' => (int)$k['amount'], 'paid' => (int)$k['paid'], 'date' => $k['date'],
            'due' => $k['due'] ?? '', 'note' => $k['note'] ?? '',
            'payments' => $pays[$k['id']] ?? [],
        ];
    }
    return $res;
}

/* ---------- Router ---------- */
$action = $_GET['action'] ?? '';
try {
    $pdo = db();
    switch ($action) {

    /* ===== AUTH ===== */
    case 'status': {
        $count = (int)$pdo->query("SELECT COUNT(*) c FROM users")->fetch()['c'];
        out(['ok' => true, 'configured' => $count > 0,
             'logged_in' => !empty($_SESSION['user_id']),
             'username' => $_SESSION['username'] ?? null]);
    }
    case 'setup': {
        $count = (int)$pdo->query("SELECT COUNT(*) c FROM users")->fetch()['c'];
        if ($count > 0) fail('Akun pemilik sudah dibuat. Silakan login.');
        $b = body();
        $u = strtolower(trim($b['username'] ?? ''));
        $p = (string)($b['password'] ?? '');
        if (!valid_username($u)) fail('Username minimal 3 karakter (huruf kecil, angka, titik, _ atau -).');
        if (strlen($p) < 4) fail('Kata sandi minimal 4 karakter.');
        $st = $pdo->prepare("INSERT INTO users(username, password_hash) VALUES(?, ?)");
        $st->execute([$u, password_hash($p, PASSWORD_DEFAULT)]);
        $_SESSION['user_id'] = (int)$pdo->lastInsertId();
        $_SESSION['username'] = $u;
        session_regenerate_id(true);
        out(['ok' => true, 'username' => $u]);
    }
    case 'login': {
        $b = body();
        $u = strtolower(trim($b['username'] ?? ''));
        $p = (string)($b['password'] ?? '');
        $st = $pdo->prepare("SELECT * FROM users WHERE username = ?");
        $st->execute([$u]);
        $user = $st->fetch();
        if (!$user || !password_verify($p, $user['password_hash'])) fail('Username atau kata sandi salah.', 401);
        $_SESSION['user_id'] = (int)$user['id'];
        $_SESSION['username'] = $user['username'];
        session_regenerate_id(true);
        out(['ok' => true, 'username' => $user['username']]);
    }
    case 'logout': {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $pr = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $pr['path'], $pr['domain'], $pr['secure'], $pr['httponly']);
        }
        session_destroy();
        out(['ok' => true]);
    }
    case 'change_account': {
        require_login();
        $b = body();
        $st = $pdo->prepare("SELECT * FROM users WHERE id = ?");
        $st->execute([$_SESSION['user_id']]);
        $user = $st->fetch();
        if (!$user || !password_verify((string)($b['currentPassword'] ?? ''), $user['password_hash'])) {
            fail('Kata sandi saat ini salah.');
        }
        $nu = strtolower(trim($b['newUsername'] ?? ''));
        if (!valid_username($nu)) fail('Username minimal 3 karakter (huruf kecil, angka, titik, _ atau -).');
        $chk = $pdo->prepare("SELECT COUNT(*) c FROM users WHERE username = ? AND id != ?");
        $chk->execute([$nu, $_SESSION['user_id']]);
        if ((int)$chk->fetch()['c'] > 0) fail('Username sudah dipakai.');
        $np = (string)($b['newPassword'] ?? '');
        if ($np !== '' && strlen($np) < 4) fail('Kata sandi baru minimal 4 karakter.');
        if ($np !== '') {
            $pdo->prepare("UPDATE users SET username = ?, password_hash = ? WHERE id = ?")
                ->execute([$nu, password_hash($np, PASSWORD_DEFAULT), $_SESSION['user_id']]);
        } else {
            $pdo->prepare("UPDATE users SET username = ? WHERE id = ?")
                ->execute([$nu, $_SESSION['user_id']]);
        }
        $_SESSION['username'] = $nu;
        out(['ok' => true, 'username' => $nu]);
    }

    /* ===== BOOTSTRAP ===== */
    case 'bootstrap': {
        require_login();
        out(['ok' => true, 'username' => $_SESSION['username'],
             'settings' => settings_all($pdo), 'products' => products_all($pdo),
             'transactions' => transactions_all($pdo), 'kasbon' => kasbon_all($pdo)]);
    }

    /* ===== PRODUK ===== */
    case 'product_create':
    case 'product_update': {
        require_login();
        $b = body();
        $name = trim($b['name'] ?? '');
        if ($name === '') fail('Nama produk wajib diisi.');
        $data = [
            'code' => trim($b['code'] ?? ''), 'name' => $name,
            'category' => trim($b['category'] ?? ''), 'brand' => trim($b['brand'] ?? ''),
            'cost' => max(0, (int)($b['cost'] ?? 0)), 'sell' => max(0, (int)($b['sell'] ?? 0)),
            'stock' => (int)($b['stock'] ?? 0), 'unit' => trim($b['unit'] ?? '') ?: 'pcs',
        ];
        if ($action === 'product_create') {
            $pdo->prepare("INSERT INTO products(code,name,category,brand,cost,sell,stock,unit) VALUES(:code,:name,:category,:brand,:cost,:sell,:stock,:unit)")
                ->execute($data);
            $id = $pdo->lastInsertId();
        } else {
            $id = (int)($b['id'] ?? 0);
            $pdo->prepare("UPDATE products SET code=:code,name=:name,category=:category,brand=:brand,cost=:cost,sell=:sell,stock=:stock,unit=:unit WHERE id=:id")
                ->execute($data + ['id' => $id]);
        }
        $st = $pdo->prepare("SELECT * FROM products WHERE id = ?");
        $st->execute([$id]);
        $row = $st->fetch();
        if (!$row) fail('Produk tidak ditemukan.', 404);
        out(['ok' => true, 'product' => product_row($row)]);
    }
    case 'product_delete': {
        require_login();
        $b = body();
        $pdo->prepare("DELETE FROM products WHERE id = ?")->execute([(int)($b['id'] ?? 0)]);
        out(['ok' => true]);
    }
    case 'products_import': {
        require_login();
        $b = body();
        $rows = $b['rows'] ?? [];
        if (!is_array($rows)) fail('Format data import tidak valid.');
        $rows = array_slice($rows, 0, 2000);
        $added = 0; $updated = 0;
        $find = $pdo->prepare("SELECT id FROM products WHERE code = ? AND code != ''");
        $ins = $pdo->prepare("INSERT INTO products(code,name,category,brand,cost,sell,stock,unit) VALUES(?,?,?,?,?,?,?,?)");
        $upd = $pdo->prepare("UPDATE products SET name=?,category=?,brand=?,cost=?,sell=?,stock=?,unit=? WHERE id=?");
        $pdo->beginTransaction();
        foreach ($rows as $r) {
            $name = trim($r['name'] ?? '');
            if ($name === '') continue;
            $code = trim($r['code'] ?? '');
            $vals = [$code, $name, trim($r['category'] ?? ''), trim($r['brand'] ?? ''),
                     max(0, (int)($r['cost'] ?? 0)), max(0, (int)($r['sell'] ?? 0)),
                     (int)($r['stock'] ?? 0), trim($r['unit'] ?? '') ?: 'pcs'];
            $exId = null;
            if ($code !== '') { $find->execute([$code]); $f = $find->fetch(); if ($f) $exId = $f['id']; }
            if ($exId) { $upd->execute([$vals[1], $vals[2], $vals[3], $vals[4], $vals[5], $vals[6], $vals[7], $exId]); $updated++; }
            else { $ins->execute($vals); $added++; }
        }
        $pdo->commit();
        out(['ok' => true, 'added' => $added, 'updated' => $updated, 'products' => products_all($pdo)]);
    }

    /* ===== TRANSAKSI ===== */
    case 'transaction_create': {
        require_login();
        $b = body();
        $itemsIn = $b['items'] ?? [];
        if (!is_array($itemsIn) || count($itemsIn) === 0) fail('Keranjang masih kosong.');
        $method = (string)($b['paymentMethod'] ?? 'Tunai');
        $customer = trim($b['customer'] ?? '');
        if ($method === 'Kasbon' && $customer === '') fail('Nama pelanggan wajib diisi untuk kasbon.');
        $discountReq = max(0, (int)($b['discount'] ?? 0));
        $paidReq = (int)($b['paid'] ?? 0);

        $pdo->beginTransaction();
        $items = []; $subtotal = 0;
        $getP = $pdo->prepare("SELECT * FROM products WHERE id = ?");
        $dec = $pdo->prepare("UPDATE products SET stock = stock - ? WHERE id = ?");
        $insManual = $pdo->prepare("INSERT INTO products(code,name,category,brand,cost,sell,stock,unit) VALUES('',?, '', '', ?, ?, 0, 'pcs')");
        foreach ($itemsIn as $it) {
            $qty = max(1, (int)($it['qty'] ?? 1));
            $manual = !empty($it['manual']);
            if ($manual) {
                $name = trim($it['name'] ?? '');
                $sell = (int)($it['sell'] ?? 0);
                $cost = max(0, (int)($it['cost'] ?? 0));
                if ($name === '') { $pdo->rollBack(); fail('Nama barang manual wajib diisi.'); }
                if ($sell <= 0) { $pdo->rollBack(); fail('Harga jual ' . $name . ' harus lebih dari 0.'); }
                if (!empty($it['saveToCatalog'])) $insManual->execute([$name, $cost, $sell]);
                $items[] = ['product_id' => null, 'name' => $name, 'sell' => $sell, 'cost' => $cost, 'qty' => $qty, 'manual' => 1];
                $subtotal += $sell * $qty;
            } else {
                $getP->execute([(int)($it['productId'] ?? 0)]);
                $p = $getP->fetch();
                if (!$p) { $pdo->rollBack(); fail('Produk tidak ditemukan.'); }
                if ((int)$p['stock'] < $qty) { $pdo->rollBack(); fail('Stok ' . $p['name'] . ' tidak mencukupi (sisa ' . (int)$p['stock'] . ').'); }
                $sell = isset($it['sell']) ? max(0, (int)$it['sell']) : (int)$p['sell'];
                $dec->execute([$qty, $p['id']]);
                $items[] = ['product_id' => (int)$p['id'], 'name' => $p['name'], 'sell' => $sell, 'cost' => (int)$p['cost'], 'qty' => $qty, 'manual' => 0];
                $subtotal += $sell * $qty;
            }
        }
        $discount = min($discountReq, $subtotal);
        $total = $subtotal - $discount;
        $paid = $method === 'Kasbon' ? 0 : $paidReq;
        if ($method !== 'Kasbon' && $paid < $total) { $pdo->rollBack(); fail('Uang diterima kurang dari total.'); }
        $change = $method === 'Kasbon' ? 0 : $paid - $total;
        $invoice = 'INV-' . preg_replace('/[^0-9]/', '', date('YmdHis'));
        $date = date('Y-m-d H:i:s');
        $pdo->prepare("INSERT INTO transactions(invoice,date,customer,subtotal,discount,total,payment_method,paid,change_amount) VALUES(?,?,?,?,?,?,?,?,?)")
            ->execute([$invoice, $date, $customer, $subtotal, $discount, $total, $method, $paid, $change]);
        $txId = (int)$pdo->lastInsertId();
        $insItem = $pdo->prepare("INSERT INTO transaction_items(transaction_id,product_id,name,sell,cost,qty,manual) VALUES(?,?,?,?,?,?,?)");
        foreach ($items as $i) $insItem->execute([$txId, $i['product_id'], $i['name'], $i['sell'], $i['cost'], $i['qty'], $i['manual']]);
        if ($method === 'Kasbon') {
            $pdo->prepare("INSERT INTO kasbon(customer,phone,amount,paid,date,due,note) VALUES(?, '', ?, 0, ?, '', ?)")
                ->execute([$customer, $total, date('Y-m-d'), 'Dari transaksi ' . $invoice]);
        }
        $pdo->commit();
        $txs = transactions_all($pdo);
        $tx = null; foreach ($txs as $t) if ((int)$t['id'] === $txId) $tx = $t;
        out(['ok' => true, 'transaction' => $tx, 'products' => products_all($pdo), 'kasbon' => kasbon_all($pdo)]);
    }
    case 'transaction_delete': {
        require_login();
        $b = body();
        $id = (int)($b['id'] ?? 0);
        $pdo->beginTransaction();
        $st = $pdo->prepare("SELECT product_id, qty, manual FROM transaction_items WHERE transaction_id = ?");
        $st->execute([$id]);
        $inc = $pdo->prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
        foreach ($st->fetchAll() as $it) {
            if (!$it['manual'] && $it['product_id'] !== null) $inc->execute([(int)$it['qty'], (int)$it['product_id']]);
        }
        $pdo->prepare("DELETE FROM transaction_items WHERE transaction_id = ?")->execute([$id]);
        $pdo->prepare("DELETE FROM transactions WHERE id = ?")->execute([$id]);
        $pdo->commit();
        out(['ok' => true, 'products' => products_all($pdo)]);
    }

    /* ===== KASBON ===== */
    case 'kasbon_create': {
        require_login();
        $b = body();
        $customer = trim($b['customer'] ?? '');
        $amount = (int)($b['amount'] ?? 0);
        if ($customer === '' || $amount <= 0) fail('Nama pelanggan dan jumlah (> 0) wajib diisi.');
        $pdo->prepare("INSERT INTO kasbon(customer,phone,amount,paid,date,due,note) VALUES(?,?,?,0,?,?,?)")
            ->execute([$customer, trim($b['phone'] ?? ''), $amount, ($b['date'] ?? '') ?: date('Y-m-d'),
                       trim($b['due'] ?? ''), trim($b['note'] ?? '')]);
        $id = (int)$pdo->lastInsertId();
        $row = null; foreach (kasbon_all($pdo) as $k) if ((int)$k['id'] === $id) $row = $k;
        out(['ok' => true, 'kasbon' => $row, 'kasbon_list' => kasbon_all($pdo)]);
    }
    case 'kasbon_pay': {
        require_login();
        $b = body();
        $id = (int)($b['id'] ?? 0);
        $amount = (int)($b['amount'] ?? 0);
        if ($amount <= 0) fail('Jumlah bayar harus lebih dari 0.');
        $pdo->beginTransaction();
        $st = $pdo->prepare("SELECT * FROM kasbon WHERE id = ?");
        $st->execute([$id]);
        $k = $st->fetch();
        if (!$k) { $pdo->rollBack(); fail('Catatan kasbon tidak ditemukan.', 404); }
        $newPaid = min((int)$k['amount'], (int)$k['paid'] + $amount);
        $applied = $newPaid - (int)$k['paid'];
        if ($applied > 0) {
            $pdo->prepare("INSERT INTO kasbon_payments(kasbon_id,date,amount) VALUES(?,?,?)")
                ->execute([$id, date('Y-m-d'), $applied]);
        }
        $pdo->prepare("UPDATE kasbon SET paid = ? WHERE id = ?")->execute([$newPaid, $id]);
        $pdo->commit();
        out(['ok' => true, 'kasbon_list' => kasbon_all($pdo)]);
    }
    case 'kasbon_delete': {
        require_login();
        $b = body();
        $id = (int)($b['id'] ?? 0);
        $pdo->prepare("DELETE FROM kasbon_payments WHERE kasbon_id = ?")->execute([$id]);
        $pdo->prepare("DELETE FROM kasbon WHERE id = ?")->execute([$id]);
        out(['ok' => true]);
    }

    /* ===== LAPORAN ===== */
    case 'report': {
        require_login();
        $from = $_GET['from'] ?? date('Y-m-d');
        $to = $_GET['to'] ?? date('Y-m-d');
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) $from = date('Y-m-d');
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) $to = date('Y-m-d');
        $st = $pdo->prepare("SELECT * FROM transactions WHERE substr(date,1,10) BETWEEN ? AND ? ORDER BY id");
        $st->execute([$from, $to]);
        $txs = $st->fetchAll();
        $txIds = array_column($txs, 'id');
        $itemsByTx = [];
        if ($txIds) {
            $in = implode(',', array_fill(0, count($txIds), '?'));
            $ist = $pdo->prepare("SELECT * FROM transaction_items WHERE transaction_id IN ($in)");
            $ist->execute($txIds);
            foreach ($ist->fetchAll() as $it) $itemsByTx[$it['transaction_id']][] = $it;
        }
        $total = 0; $profit = 0; $perDay = []; $agg = []; $txList = [];
        foreach ($txs as $t) {
            $total += (int)$t['total'];
            $p = -(int)$t['discount'];
            foreach ($itemsByTx[$t['id']] ?? [] as $it) {
                $p += ((int)$it['sell'] - (int)$it['cost']) * (int)$it['qty'];
                $agg[$it['name']] = $agg[$it['name']] ?? ['qty' => 0, 'total' => 0];
                $agg[$it['name']]['qty'] += (int)$it['qty'];
                $agg[$it['name']]['total'] += (int)$it['sell'] * (int)$it['qty'];
            }
            $profit += $p;
            $d = substr($t['date'], 0, 10);
            $perDay[$d] = ($perDay[$d] ?? 0) + (int)$t['total'];
            $txList[] = ['date' => $d, 'invoice' => $t['invoice'], 'customer' => $t['customer'] ?? '',
                         'paymentMethod' => $t['payment_method'], 'total' => (int)$t['total']];
        }
        ksort($perDay);
        $perDayList = []; foreach ($perDay as $d => $v) $perDayList[] = ['date' => $d, 'total' => $v];
        uasort($agg, fn($a, $b) => $b['qty'] <=> $a['qty']);
        $top = []; foreach (array_slice($agg, 0, 10, true) as $name => $v) $top[] = ['name' => $name, 'qty' => $v['qty'], 'total' => $v['total']];
        out(['ok' => true, 'from' => $from, 'to' => $to, 'total' => $total, 'profit' => $profit,
             'count' => count($txs), 'perDay' => $perDayList, 'top' => $top, 'transactions' => $txList]);
    }

    /* ===== PENGATURAN ===== */
    case 'settings_update': {
        require_login();
        $b = body();
        $pairs = $b['settings'] ?? [];
        if (!is_array($pairs)) fail('Format pengaturan tidak valid.');
        // Normalisasi tipe
        if (isset($pairs['paper'])) $pairs['paper'] = (int)$pairs['paper'] === 80 ? 80 : 58;
        if (isset($pairs['autoPrint'])) $pairs['autoPrint'] = (bool)$pairs['autoPrint'];
        if (isset($pairs['printMethod']) && !in_array($pairs['printMethod'], ['system', 'bluetooth'], true)) $pairs['printMethod'] = 'system';
        settings_set($pdo, $pairs);
        out(['ok' => true, 'settings' => settings_all($pdo)]);
    }

    /* ===== BACKUP & RESTORE ===== */
    case 'backup': {
        require_login();
        $users = [];
        foreach ($pdo->query("SELECT username, password_hash FROM users") as $u) {
            $users[] = ['username' => $u['username'], 'password_hash' => $u['password_hash']];
        }
        out(['ok' => true, 'backup' => [
            'app' => 'pos-sparepart-php', 'version' => 1,
            'exported_at' => date('c'),
            'users' => $users, 'settings' => settings_all($pdo),
            'products' => products_all($pdo), 'transactions' => transactions_all($pdo),
            'kasbon' => kasbon_all($pdo),
        ]]);
    }
    case 'restore': {
        require_login();
        $b = body();
        $d = $b['data'] ?? null;
        if (!is_array($d) || !isset($d['products'], $d['transactions'], $d['kasbon'])
            || !is_array($d['products']) || !is_array($d['transactions']) || !is_array($d['kasbon'])) {
            fail('Format file backup tidak dikenal (harus backup dari versi PHP ini).');
        }
        $pdo->beginTransaction();
        foreach (['transaction_items', 'transactions', 'kasbon_payments', 'kasbon', 'products'] as $t) {
            $pdo->exec("DELETE FROM $t");
        }
        // Produk: petakan id lama (string) -> id baru
        $insP = $pdo->prepare("INSERT INTO products(code,name,category,brand,cost,sell,stock,unit) VALUES(?,?,?,?,?,?,?,?)");
        $idMap = [];
        foreach ($d['products'] as $p) {
            $insP->execute([trim($p['code'] ?? ''), trim($p['name'] ?? 'Tanpa Nama'), trim($p['category'] ?? ''),
                            trim($p['brand'] ?? ''), (int)($p['cost'] ?? 0), (int)($p['sell'] ?? 0),
                            (int)($p['stock'] ?? 0), trim($p['unit'] ?? '') ?: 'pcs']);
            if (isset($p['id'])) $idMap[(string)$p['id']] = (int)$pdo->lastInsertId();
        }
        // Transaksi + item
        $insT = $pdo->prepare("INSERT INTO transactions(invoice,date,customer,subtotal,discount,total,payment_method,paid,change_amount) VALUES(?,?,?,?,?,?,?,?,?)");
        $insI = $pdo->prepare("INSERT INTO transaction_items(transaction_id,product_id,name,sell,cost,qty,manual) VALUES(?,?,?,?,?,?,?)");
        foreach ($d['transactions'] as $t) {
            $insT->execute([$t['invoice'] ?? ('INV-' . time()), $t['date'] ?? date('Y-m-d H:i:s'), $t['customer'] ?? '',
                            (int)($t['subtotal'] ?? 0), (int)($t['discount'] ?? 0), (int)($t['total'] ?? 0),
                            $t['paymentMethod'] ?? 'Tunai', (int)($t['paid'] ?? 0), (int)($t['change'] ?? 0)]);
            $txId = (int)$pdo->lastInsertId();
            foreach ($t['items'] ?? [] as $it) {
                $pid = null;
                if (!empty($it['productId']) && isset($idMap[(string)$it['productId']])) $pid = $idMap[(string)$it['productId']];
                $insI->execute([$txId, $pid, $it['name'] ?? '', (int)($it['sell'] ?? 0), (int)($it['cost'] ?? 0),
                                (int)($it['qty'] ?? 1), !empty($it['manual']) ? 1 : 0]);
            }
        }
        // Kasbon + pembayaran
        $insK = $pdo->prepare("INSERT INTO kasbon(customer,phone,amount,paid,date,due,note) VALUES(?,?,?,?,?,?,?)");
        $insKP = $pdo->prepare("INSERT INTO kasbon_payments(kasbon_id,date,amount) VALUES(?,?,?)");
        foreach ($d['kasbon'] as $k) {
            $insK->execute([$k['customer'] ?? '', $k['phone'] ?? '', (int)($k['amount'] ?? 0), (int)($k['paid'] ?? 0),
                            $k['date'] ?? date('Y-m-d'), $k['due'] ?? '', $k['note'] ?? '']);
            $kId = (int)$pdo->lastInsertId();
            foreach ($k['payments'] ?? [] as $pay) {
                $insKP->execute([$kId, $pay['date'] ?? date('Y-m-d'), (int)($pay['amount'] ?? 0)]);
            }
        }
        // Pengaturan
        if (isset($d['settings']) && is_array($d['settings'])) settings_set($pdo, $d['settings']);
        // Akun (hanya format backup versi PHP: users berisi password_hash)
        if (!empty($d['users']) && is_array($d['users'])) {
            $pdo->exec("DELETE FROM users");
            $insU = $pdo->prepare("INSERT INTO users(username, password_hash) VALUES(?, ?)");
            $firstId = null;
            foreach ($d['users'] as $u) {
                if (empty($u['username']) || empty($u['password_hash'])) continue;
                $insU->execute([$u['username'], $u['password_hash']]);
                if ($firstId === null) { $firstId = (int)$pdo->lastInsertId(); $_SESSION['username'] = $u['username']; }
            }
            if ($firstId !== null) $_SESSION['user_id'] = $firstId;
        }
        $pdo->commit();
        out(['ok' => true]);
    }

    default:
        fail('Aksi tidak dikenal: ' . $action, 404);
    }
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) $pdo->rollBack();
    fail('Kesalahan server: ' . $e->getMessage(), 500);
}
