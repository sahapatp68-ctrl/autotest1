<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/auth_middleware.php';
require_once __DIR__ . '/../lib/rop.php';

initApiHeaders();

$user   = requireAuth();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$partId = isset($_GET['id']) ? (int) $_GET['id'] : 0;

try {
    $pdo = getDbConnection();

    // ------------------------------------------------------------------------
    // GET api/parts.php (?search=&rack=&alertOnly=true&id=)
    // RBAC: admin, inventory, sales (cost_price strictly omitted for non-admin)
    // ------------------------------------------------------------------------
    if ($method === 'GET') {
        authorizeRoles($user, ['admin', 'inventory', 'sales']);
        $isAdmin = $user['role'] === 'admin';

        $columns = $isAdmin
            ? 'id, sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at'
            : 'id, sku, part_name, car_model, rack_location, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at';

        if ($partId > 0) {
            $stmt = $pdo->prepare("SELECT {$columns} FROM parts WHERE id = :id LIMIT 1");
            $stmt->execute(['id' => $partId]);
            $row = $stmt->fetch();
            if (!$row) {
                sendJson(['success' => false, 'message' => 'ไม่พบข้อมูลอะไหล่'], 404, $user['role']);
            }
            sendJson([
                'success' => true,
                'data'    => sanitizePartForRole($row, $user['role']),
            ], 200, $user['role']);
        }

        $search    = trim((string) ($_GET['search'] ?? ''));
        $rack      = trim((string) ($_GET['rack'] ?? ''));
        $alertOnly = strtolower((string) ($_GET['alertOnly'] ?? 'false')) === 'true';

        $conditions = [];
        $params     = [];

        if ($search !== '') {
            $like = "%{$search}%";
            $conditions[] = '(sku LIKE :s1 OR part_name LIKE :s2 OR car_model LIKE :s3 OR rack_location LIKE :s4)';
            $params['s1'] = $like;
            $params['s2'] = $like;
            $params['s3'] = $like;
            $params['s4'] = $like;
        }
        if ($rack !== '') {
            $conditions[] = 'rack_location LIKE :rack';
            $params['rack'] = "%{$rack}%";
        }
        if ($alertOnly) {
            $conditions[] = 'stock_qty <= rop';
        }

        $where = count($conditions) > 0 ? 'WHERE ' . implode(' AND ', $conditions) : '';
        $sql   = "SELECT {$columns} FROM parts {$where} ORDER BY (stock_qty <= rop) DESC, (CAST(rop AS SIGNED) - CAST(stock_qty AS SIGNED)) DESC, part_name ASC";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        $data       = array_map(static fn (array $r): array => sanitizePartForRole($r, $user['role']), $rows);
        $alertCount = count(array_filter($data, static fn (array $p): bool => (bool) $p['is_rop_alert']));

        sendJson([
            'success'     => true,
            'count'       => count($data),
            'alert_count' => $alertCount,
            'data'        => $data,
        ], 200, $user['role']);
    }

    // ------------------------------------------------------------------------
    // POST api/parts.php (admin only)
    // ------------------------------------------------------------------------
    if ($method === 'POST') {
        authorizeRoles($user, ['admin']);
        $body = getJsonBody();

        $sku          = strtoupper(trim((string) ($body['sku'] ?? '')));
        $partName     = trim((string) ($body['part_name'] ?? ''));
        $carModel     = trim((string) ($body['car_model'] ?? ''));
        $rackLocation = strtoupper(trim((string) ($body['rack_location'] ?? '')));
        $costPrice    = (float) ($body['cost_price'] ?? 0);
        $salePrice    = (float) ($body['sale_price'] ?? 0);
        $stockQty     = (int) ($body['stock_qty'] ?? 0);
        $avgDemand    = (float) ($body['avg_daily_demand'] ?? 0);
        $leadTime     = (int) ($body['lead_time_days'] ?? 1);
        $safetyStock  = (int) ($body['safety_stock'] ?? 0);

        if ($sku === '' || $partName === '' || $carModel === '' || $rackLocation === '') {
            sendJson(['success' => false, 'message' => 'กรุณากรอก sku, part_name, car_model และ rack_location'], 400);
        }
        if ($costPrice < 0 || $salePrice < 0 || $stockQty < 0 || $avgDemand < 0 || $leadTime < 0 || $safetyStock < 0) {
            sendJson(['success' => false, 'message' => 'ค่าตัวเลขราคา สต็อก และ ROP ต้องไม่ติดลบ'], 400);
        }

        $rop = calculateROP($avgDemand, $leadTime, $safetyStock);

        $stmt = $pdo->prepare(
            'INSERT INTO parts
              (sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop)
             VALUES
              (:sku, :part_name, :car_model, :rack_location, :cost_price, :sale_price, :stock_qty, :avg_daily_demand, :lead_time_days, :safety_stock, :rop)'
        );
        $stmt->execute([
            'sku'              => $sku,
            'part_name'        => $partName,
            'car_model'        => $carModel,
            'rack_location'    => $rackLocation,
            'cost_price'       => $costPrice,
            'sale_price'       => $salePrice,
            'stock_qty'        => $stockQty,
            'avg_daily_demand' => $avgDemand,
            'lead_time_days'   => $leadTime,
            'safety_stock'     => $safetyStock,
            'rop'              => $rop,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $row   = $pdo->query("SELECT * FROM parts WHERE id = {$newId}")->fetch();

        sendJson([
            'success' => true,
            'message' => 'เพิ่มรายการอะไหล่สำเร็จ',
            'data'    => sanitizePartForRole($row, $user['role']),
        ], 201, $user['role']);
    }

    // ------------------------------------------------------------------------
    // PUT api/parts.php?id=... (admin only)
    // ------------------------------------------------------------------------
    if ($method === 'PUT') {
        authorizeRoles($user, ['admin']);
        if ($partId <= 0) {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ id ของอะไหล่'], 400);
        }

        $stmt = $pdo->prepare('SELECT * FROM parts WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $partId]);
        $current = $stmt->fetch();
        if (!$current) {
            sendJson(['success' => false, 'message' => 'ไม่พบข้อมูลอะไหล่'], 404);
        }

        $body         = getJsonBody();
        $sku          = isset($body['sku']) ? strtoupper(trim((string) $body['sku'])) : (string) $current['sku'];
        $partName     = isset($body['part_name']) ? trim((string) $body['part_name']) : (string) $current['part_name'];
        $carModel     = isset($body['car_model']) ? trim((string) $body['car_model']) : (string) $current['car_model'];
        $rackLocation = isset($body['rack_location']) ? strtoupper(trim((string) $body['rack_location'])) : (string) $current['rack_location'];
        $costPrice    = isset($body['cost_price']) ? (float) $body['cost_price'] : (float) $current['cost_price'];
        $salePrice    = isset($body['sale_price']) ? (float) $body['sale_price'] : (float) $current['sale_price'];
        $avgDemand    = isset($body['avg_daily_demand']) ? (float) $body['avg_daily_demand'] : (float) $current['avg_daily_demand'];
        $leadTime     = isset($body['lead_time_days']) ? (int) $body['lead_time_days'] : (int) $current['lead_time_days'];
        $safetyStock  = isset($body['safety_stock']) ? (int) $body['safety_stock'] : (int) $current['safety_stock'];

        if ($costPrice < 0 || $salePrice < 0 || $avgDemand < 0 || $leadTime < 0 || $safetyStock < 0) {
            sendJson(['success' => false, 'message' => 'ค่าตัวเลขต้องไม่ติดลบ'], 400);
        }

        $rop = calculateROP($avgDemand, $leadTime, $safetyStock);

        $upd = $pdo->prepare(
            'UPDATE parts
             SET sku = :sku, part_name = :part_name, car_model = :car_model, rack_location = :rack_location,
                 cost_price = :cost_price, sale_price = :sale_price, avg_daily_demand = :avg_daily_demand,
                 lead_time_days = :lead_time_days, safety_stock = :safety_stock, rop = :rop
             WHERE id = :id'
        );
        $upd->execute([
            'sku'              => $sku,
            'part_name'        => $partName,
            'car_model'        => $carModel,
            'rack_location'    => $rackLocation,
            'cost_price'       => $costPrice,
            'sale_price'       => $salePrice,
            'avg_daily_demand' => $avgDemand,
            'lead_time_days'   => $leadTime,
            'safety_stock'     => $safetyStock,
            'rop'              => $rop,
            'id'               => $partId,
        ]);

        $updated = $pdo->query("SELECT * FROM parts WHERE id = {$partId}")->fetch();

        sendJson([
            'success' => true,
            'message' => 'อัปเดตข้อมูลอะไหล่และคำนวณ ROP ใหม่สำเร็จ',
            'data'    => sanitizePartForRole($updated, $user['role']),
        ], 200, $user['role']);
    }

    // ------------------------------------------------------------------------
    // PATCH api/parts.php?id=... (admin, inventory) -> Update Lead Time & Rack
    // ------------------------------------------------------------------------
    if ($method === 'PATCH') {
        authorizeRoles($user, ['admin', 'inventory']);
        if ($partId <= 0) {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ id ของอะไหล่'], 400, $user['role']);
        }

        $body = getJsonBody();
        if (!isset($body['lead_time_days']) || (int) $body['lead_time_days'] < 0) {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ lead_time_days ที่ไม่ติดลบ'], 400, $user['role']);
        }

        $stmt = $pdo->prepare('SELECT * FROM parts WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $partId]);
        $current = $stmt->fetch();
        if (!$current) {
            sendJson(['success' => false, 'message' => 'ไม่พบข้อมูลอะไหล่'], 404, $user['role']);
        }

        $leadTime = (int) $body['lead_time_days'];
        $rack     = isset($body['rack_location']) && trim((string) $body['rack_location']) !== ''
            ? strtoupper(trim((string) $body['rack_location']))
            : (string) $current['rack_location'];
        $newRop   = calculateROP((float) $current['avg_daily_demand'], $leadTime, (int) $current['safety_stock']);

        $upd = $pdo->prepare('UPDATE parts SET lead_time_days = :lt, rack_location = :rack, rop = :rop WHERE id = :id');
        $upd->execute(['lt' => $leadTime, 'rack' => $rack, 'rop' => $newRop, 'id' => $partId]);

        $updated = $pdo->query("SELECT * FROM parts WHERE id = {$partId}")->fetch();

        sendJson([
            'success' => true,
            'message' => "อัปเดต Lead Time เป็น {$leadTime} วัน และคำนวณ ROP ใหม่เป็น {$newRop} ชิ้น",
            'data'    => sanitizePartForRole($updated, $user['role']),
        ], 200, $user['role']);
    }

    // ------------------------------------------------------------------------
    // DELETE api/parts.php?id=... (admin only)
    // ------------------------------------------------------------------------
    if ($method === 'DELETE') {
        authorizeRoles($user, ['admin']);
        if ($partId <= 0) {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ id ของอะไหล่'], 400);
        }

        $stmt = $pdo->prepare('DELETE FROM parts WHERE id = :id');
        $stmt->execute(['id' => $partId]);
        if ($stmt->rowCount() === 0) {
            sendJson(['success' => false, 'message' => 'ไม่พบข้อมูลอะไหล่'], 404);
        }

        sendJson(['success' => true, 'message' => 'ลบรายการอะไหล่สำเร็จ']);
    }

    sendJson(['success' => false, 'message' => 'Method not allowed'], 405, $user['role']);
} catch (PDOException $e) {
    if ($e->getCode() === '23000') {
        sendJson([
            'success' => false,
            'message' => 'ข้อมูลซ้ำ (SKU ซ้ำ) หรือไม่สามารถลบอะไหล่ที่มีประวัติการซื้อ-ขายแล้วได้',
        ], 409, $user['role']);
    }
    sendJson(['success' => false, 'message' => 'Database error: ' . $e->getMessage()], 500, $user['role']);
} catch (Throwable $e) {
    sendJson(['success' => false, 'message' => $e->getMessage()], 500, $user['role']);
}
