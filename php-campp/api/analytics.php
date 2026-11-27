<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/auth_middleware.php';
require_once __DIR__ . '/../lib/rop.php';

initApiHeaders();

$user   = requireAuth();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = strtolower((string) ($_GET['action'] ?? 'dashboard'));

if ($method !== 'GET') {
    sendJson(['success' => false, 'message' => 'Method not allowed'], 405, $user['role']);
}

try {
    $pdo = getDbConnection();

    // ------------------------------------------------------------------------
    // GET api/analytics.php?action=dashboard
    // ------------------------------------------------------------------------
    if ($action === 'dashboard') {
        authorizeRoles($user, ['admin', 'inventory', 'sales']);
        $isAdmin = $user['role'] === 'admin';

        $invStats = $pdo->query("
            SELECT
              COUNT(*) AS total_skus,
              COALESCE(SUM(stock_qty), 0) AS total_stock_units,
              COALESCE(SUM(CASE WHEN stock_qty <= rop THEN 1 ELSE 0 END), 0) AS rop_alert_count,
              COALESCE(SUM(CASE WHEN stock_qty = 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_count,
              COALESCE(SUM(stock_qty * sale_price), 0) AS total_retail_value,
              COALESCE(SUM(stock_qty * cost_price), 0) AS total_cost_value
            FROM parts
        ")->fetch();

        $todaySales = $pdo->query("
            SELECT
              COUNT(*) AS today_sale_tx_count,
              COALESCE(SUM(ABS(t.qty_change)), 0) AS today_units_sold,
              COALESCE(SUM(ABS(t.qty_change) * p.sale_price), 0) AS today_revenue
            FROM stock_transactions t
            INNER JOIN parts p ON p.id = t.part_id
            WHERE t.tx_type = 'SALE' AND DATE(t.created_at) = CURDATE()
        ")->fetch();

        $last30d = $pdo->query("
            SELECT
              COALESCE(SUM(ABS(t.qty_change)), 0) AS units_sold_30d,
              COALESCE(SUM(ABS(t.qty_change) * p.sale_price), 0) AS revenue_30d
            FROM stock_transactions t
            INNER JOIN parts p ON p.id = t.part_id
            WHERE t.tx_type = 'SALE' AND t.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
        ")->fetch();

        $cols = $isAdmin
            ? 'id, sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at'
            : 'id, sku, part_name, car_model, rack_location, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at';

        $alertRows = $pdo->query("
            SELECT {$cols}
            FROM parts
            WHERE stock_qty <= rop
            ORDER BY (stock_qty = 0) DESC, (CAST(rop AS SIGNED) - CAST(stock_qty AS SIGNED)) DESC, part_name ASC
        ")->fetchAll();

        $kpis = [
            'total_skus'          => (int) $invStats['total_skus'],
            'total_stock_units'   => (int) $invStats['total_stock_units'],
            'rop_alert_count'     => (int) $invStats['rop_alert_count'],
            'out_of_stock_count'  => (int) $invStats['out_of_stock_count'],
            'today_sale_tx_count' => (int) $todaySales['today_sale_tx_count'],
            'today_units_sold'    => (int) $todaySales['today_units_sold'],
            'today_revenue'       => round((float) $todaySales['today_revenue'], 2),
            'units_sold_30d'      => (int) $last30d['units_sold_30d'],
            'revenue_30d'         => round((float) $last30d['revenue_30d'], 2),
            'total_retail_value'  => round((float) $invStats['total_retail_value'], 2),
        ];

        if ($isAdmin) {
            $kpis['total_cost_value']      = round((float) $invStats['total_cost_value'], 2);
            $kpis['estimated_stock_margin'] = round($kpis['total_retail_value'] - $kpis['total_cost_value'], 2);
        }

        sendJson([
            'success'    => true,
            'role'       => $user['role'],
            'kpis'       => $kpis,
            'rop_alerts' => array_map(static fn (array $r): array => sanitizePartForRole($r, $user['role']), $alertRows),
        ], 200, $user['role']);
    }

    // ------------------------------------------------------------------------
    // GET api/analytics.php?action=movement&days=30
    // Fast-Moving vs Slow-Moving classification (admin only)
    // ------------------------------------------------------------------------
    if ($action === 'movement') {
        authorizeRoles($user, ['admin']);
        $days = min(365, max(7, (int) ($_GET['days'] ?? 30)));

        $stmt = $pdo->prepare("
            SELECT
              p.id, p.sku, p.part_name, p.car_model, p.rack_location,
              p.cost_price, p.sale_price, p.stock_qty, p.avg_daily_demand, p.rop,
              COALESCE(SUM(CASE WHEN t.tx_type = 'SALE' THEN ABS(t.qty_change) ELSE 0 END), 0) AS total_sold_qty,
              COALESCE(SUM(CASE WHEN t.tx_type = 'SALE' THEN ABS(t.qty_change) * p.sale_price ELSE 0 END), 0) AS total_revenue,
              COALESCE(SUM(CASE WHEN t.tx_type = 'SALE' THEN ABS(t.qty_change) * (p.sale_price - p.cost_price) ELSE 0 END), 0) AS total_profit,
              COUNT(CASE WHEN t.tx_type = 'SALE' THEN 1 END) AS sale_order_count
            FROM parts p
            LEFT JOIN stock_transactions t
              ON t.part_id = p.id
             AND t.tx_type = 'SALE'
             AND t.created_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
            GROUP BY p.id
            ORDER BY total_sold_qty DESC, p.avg_daily_demand DESC
        ");
        $stmt->bindValue(':days', $days, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll();

        $items        = [];
        $fastMoving   = [];
        $mediumMoving = [];
        $slowMoving   = [];

        foreach ($rows as $row) {
            $totalSold      = (int) $row['total_sold_qty'];
            $actualDailyAvg = round($totalSold / $days, 2);
            $stockQty       = (int) $row['stock_qty'];
            $turnover       = $stockQty > 0 ? round($totalSold / $stockQty, 2) : (float) $totalSold;

            if ($totalSold >= 25 || $actualDailyAvg >= 1.0) {
                $cls   = 'FAST';
                $label = 'หมุนเร็ว (Fast Moving)';
            } elseif ($totalSold >= 10 || $actualDailyAvg >= 0.4) {
                $cls   = 'MEDIUM';
                $label = 'ปานกลาง (Medium Moving)';
            } else {
                $cls   = 'SLOW';
                $label = 'หมุนช้า (Slow Moving)';
            }

            $item = [
                'id'               => (int) $row['id'],
                'sku'              => (string) $row['sku'],
                'part_name'        => (string) $row['part_name'],
                'car_model'        => (string) $row['car_model'],
                'rack_location'    => (string) $row['rack_location'],
                'cost_price'       => (float) $row['cost_price'],
                'sale_price'       => (float) $row['sale_price'],
                'stock_qty'        => $stockQty,
                'rop'              => (int) $row['rop'],
                'is_rop_alert'     => $stockQty <= (int) $row['rop'],
                'avg_daily_demand' => (float) $row['avg_daily_demand'],
                'actual_daily_avg' => $actualDailyAvg,
                'total_sold_qty'   => $totalSold,
                'total_revenue'    => round((float) $row['total_revenue'], 2),
                'total_profit'     => round((float) $row['total_profit'], 2),
                'sale_order_count' => (int) $row['sale_order_count'],
                'turnover_rate'    => $turnover,
                'movement_class'   => $cls,
                'movement_label'   => $label,
            ];

            $items[] = $item;
            if ($cls === 'FAST') {
                $fastMoving[] = $item;
            } elseif ($cls === 'MEDIUM') {
                $mediumMoving[] = $item;
            } else {
                $slowMoving[] = $item;
            }
        }

        sendJson([
            'success'       => true,
            'period_days'   => $days,
            'summary'       => [
                'total_skus'        => count($items),
                'total_units_sold'  => array_sum(array_column($items, 'total_sold_qty')),
                'fast_count'        => count($fastMoving),
                'medium_count'      => count($mediumMoving),
                'slow_count'        => count($slowMoving),
                'fast_units_sold'   => array_sum(array_column($fastMoving, 'total_sold_qty')),
                'medium_units_sold' => array_sum(array_column($mediumMoving, 'total_sold_qty')),
                'slow_units_sold'   => array_sum(array_column($slowMoving, 'total_sold_qty')),
            ],
            'fast_moving'   => $fastMoving,
            'medium_moving' => $mediumMoving,
            'slow_moving'   => $slowMoving,
            'data'          => $items,
        ]);
    }

    sendJson(['success' => false, 'message' => 'Unknown analytics action'], 400, $user['role']);
} catch (Throwable $e) {
    sendJson(['success' => false, 'message' => $e->getMessage()], 500, $user['role']);
}
