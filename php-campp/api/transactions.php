<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/auth_middleware.php';
require_once __DIR__ . '/../lib/rop.php';

initApiHeaders();

$user   = requireAuth();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = strtolower((string) ($_GET['action'] ?? ''));

try {
    $pdo = getDbConnection();

    // ------------------------------------------------------------------------
    // POST api/transactions.php?action=sale
    // Atomic stock deduction using PDO beginTransaction() / commit() / rollBack()
    // RBAC: admin, sales (cost_price stripped automatically for sales)
    // ------------------------------------------------------------------------
    if ($method === 'POST' && $action === 'sale') {
        authorizeRoles($user, ['admin', 'sales']);
        $body = getJsonBody();

        $rawItems = [];
        if (isset($body['items']) && is_array($body['items']) && count($body['items']) > 0) {
            $rawItems = $body['items'];
        } elseif (isset($body['part_id'], $body['qty'])) {
            $rawItems = [['part_id' => $body['part_id'], 'qty' => $body['qty']]];
        } else {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ part_id และ qty หรือ items[]'], 400, $user['role']);
        }

        // Merge duplicate part_ids and sort ascending to prevent deadlocks
        $merged = [];
        foreach ($rawItems as $item) {
            $pid = (int) ($item['part_id'] ?? 0);
            $qty = (int) ($item['qty'] ?? 0);
            if ($pid <= 0 || $qty <= 0) {
                sendJson(['success' => false, 'message' => 'part_id และ qty ต้องเป็นจำนวนเต็มมากกว่า 0'], 400, $user['role']);
            }
            $merged[$pid] = ($merged[$pid] ?? 0) + $qty;
        }
        ksort($merged);

        $pdo->beginTransaction();
        try {
            $receiptItems = [];
            $grandTotal   = 0.0;

            $lockStmt = $pdo->prepare('SELECT * FROM parts WHERE id = :id FOR UPDATE');
            $updStmt  = $pdo->prepare('UPDATE parts SET stock_qty = :stock_after, rop = :rop WHERE id = :id');
            $txStmt   = $pdo->prepare(
                "INSERT INTO stock_transactions (part_id, user_id, tx_type, qty_change, stock_before, stock_after)
                 VALUES (:part_id, :user_id, 'SALE', :qty_change, :stock_before, :stock_after)"
            );

            foreach ($merged as $pid => $qty) {
                $lockStmt->execute(['id' => $pid]);
                $part = $lockStmt->fetch();
                if (!$part) {
                    throw new RuntimeException("ไม่พบอะไหล่รหัส ID: {$pid}", 404);
                }

                $stockBefore = (int) $part['stock_qty'];
                $stockAfter  = $stockBefore - $qty;
                if ($stockAfter < 0) {
                    throw new RuntimeException(
                        "สต็อกไม่เพียงพอสำหรับ {$part['sku']} ({$part['part_name']}) — คงเหลือ {$stockBefore} ชิ้น ต้องการขาย {$qty} ชิ้น",
                        409
                    );
                }

                $rop = calculateROP(
                    (float) $part['avg_daily_demand'],
                    (int) $part['lead_time_days'],
                    (int) $part['safety_stock']
                );

                $updStmt->execute([
                    'stock_after' => $stockAfter,
                    'rop'         => $rop,
                    'id'          => $pid,
                ]);

                $txStmt->execute([
                    'part_id'      => $pid,
                    'user_id'      => $user['userId'],
                    'qty_change'   => -$qty,
                    'stock_before' => $stockBefore,
                    'stock_after'  => $stockAfter,
                ]);

                $txId      = (int) $pdo->lastInsertId();
                $lineTotal = round((float) $part['sale_price'] * $qty, 2);
                $grandTotal += $lineTotal;

                $part['stock_qty'] = $stockAfter;
                $part['rop']       = $rop;
                $updatedPart       = sanitizePartForRole($part, $user['role']);
                $isAlert           = $stockAfter <= $rop;

                $receiptItems[] = [
                    'transaction_id'      => $txId,
                    'part'                => $updatedPart,
                    'qty_sold'            => $qty,
                    'unit_sale_price'     => (float) $part['sale_price'],
                    'line_total'          => $lineTotal,
                    'stock_before'        => $stockBefore,
                    'stock_after'         => $stockAfter,
                    'rop'                 => $rop,
                    'alert'               => $isAlert,
                    'rop_alert_triggered' => $isAlert,
                ];
            }

            $pdo->commit();

            $triggeredAlerts = array_filter($receiptItems, static fn (array $i): bool => (bool) $i['alert']);
            $anyAlert        = count($triggeredAlerts) > 0;
            $response        = [
                'success' => true,
                'message' => $anyAlert
                    ? 'บันทึกการขายและตัดสต็อกสำเร็จ (แจ้งเตือน: สินค้าถึงจุดสั่งซื้อซ้ำ ROP)'
                    : 'บันทึกการขายและตัดสต็อกสำเร็จ',
                'alert'   => $anyAlert,
                'summary' => [
                    'sold_by'              => $user['full_name'] ?: $user['username'],
                    'total_items'          => array_sum(array_column($receiptItems, 'qty_sold')),
                    'grand_total'          => round($grandTotal, 2),
                    'rop_alerts_triggered' => count($triggeredAlerts),
                    'timestamp'            => date(DATE_ATOM),
                ],
                'items'   => $receiptItems,
            ];

            if (count($receiptItems) === 1) {
                $single = $receiptItems[0];
                $response['part_id']      = $single['part']['id'];
                $response['sku']          = $single['part']['sku'];
                $response['stock_before'] = $single['stock_before'];
                $response['stock_after']  = $single['stock_after'];
                $response['rop']          = $single['rop'];
            }

            sendJson($response, 201, $user['role']);
        } catch (Throwable $txErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            $rawCode = $txErr->getCode();
            $code = (is_int($rawCode) && $rawCode >= 400 && $rawCode < 600) ? $rawCode : 500;
            sendJson(['success' => false, 'message' => $txErr->getMessage()], $code, $user['role']);
        }
    }

    // ------------------------------------------------------------------------
    // POST api/transactions.php?action=restock
    // Atomic restock + optional lead_time_days update + ROP recalculation
    // RBAC: admin, inventory
    // ------------------------------------------------------------------------
    if ($method === 'POST' && $action === 'restock') {
        authorizeRoles($user, ['admin', 'inventory']);
        $body   = getJsonBody();
        $partId = (int) ($body['part_id'] ?? 0);
        $qty    = (int) ($body['qty'] ?? 0);

        if ($partId <= 0 || $qty <= 0) {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ part_id และจำนวนรับเข้า (qty) ที่มากกว่า 0'], 400, $user['role']);
        }

        $rawLt = $body['lead_time_days'] ?? ($body['actual_lead_time_days'] ?? null);
        $parsedLeadTime = null;
        if ($rawLt !== null && $rawLt !== '') {
            $parsedLeadTime = (int) $rawLt;
            if ($parsedLeadTime < 0) {
                sendJson(['success' => false, 'message' => 'lead_time_days ต้องไม่ติดลบ'], 400, $user['role']);
            }
        }

        $pdo->beginTransaction();
        try {
            $lockStmt = $pdo->prepare('SELECT * FROM parts WHERE id = :id FOR UPDATE');
            $lockStmt->execute(['id' => $partId]);
            $part = $lockStmt->fetch();
            if (!$part) {
                throw new RuntimeException('ไม่พบข้อมูลอะไหล่', 404);
            }

            $stockBefore   = (int) $part['stock_qty'];
            $stockAfter    = $stockBefore + $qty;
            $finalLeadTime = $parsedLeadTime !== null ? $parsedLeadTime : (int) $part['lead_time_days'];
            $newRop        = calculateROP((float) $part['avg_daily_demand'], $finalLeadTime, (int) $part['safety_stock']);

            $updStmt = $pdo->prepare(
                'UPDATE parts SET stock_qty = :stock_after, lead_time_days = :lt, rop = :rop WHERE id = :id'
            );
            $updStmt->execute([
                'stock_after' => $stockAfter,
                'lt'          => $finalLeadTime,
                'rop'         => $newRop,
                'id'          => $partId,
            ]);

            $txStmt = $pdo->prepare(
                "INSERT INTO stock_transactions (part_id, user_id, tx_type, qty_change, stock_before, stock_after)
                 VALUES (:part_id, :user_id, 'RESTOCK', :qty_change, :stock_before, :stock_after)"
            );
            $txStmt->execute([
                'part_id'      => $partId,
                'user_id'      => $user['userId'],
                'qty_change'   => $qty,
                'stock_before' => $stockBefore,
                'stock_after'  => $stockAfter,
            ]);
            $txId = (int) $pdo->lastInsertId();

            $pdo->commit();

            $part['stock_qty']      = $stockAfter;
            $part['lead_time_days'] = $finalLeadTime;
            $part['rop']            = $newRop;
            $updatedPart            = sanitizePartForRole($part, $user['role']);

            sendJson([
                'success'        => true,
                'message'        => "รับเข้าสต็อก {$part['sku']} จำนวน +{$qty} ชิ้นสำเร็จ (Lead Time: {$finalLeadTime} วัน, ROP ใหม่: {$newRop} ชิ้น)",
                'alert'          => $stockAfter <= $newRop,
                'rop'            => $newRop,
                'lead_time_days' => $finalLeadTime,
                'transaction'    => [
                    'id'           => $txId,
                    'part_id'      => $partId,
                    'tx_type'      => 'RESTOCK',
                    'qty_change'   => $qty,
                    'stock_before' => $stockBefore,
                    'stock_after'  => $stockAfter,
                ],
                'part'           => $updatedPart,
            ], 201, $user['role']);
        } catch (Throwable $txErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            $rawCode = $txErr->getCode();
            $code = (is_int($rawCode) && $rawCode >= 400 && $rawCode < 600) ? $rawCode : 500;
            sendJson(['success' => false, 'message' => $txErr->getMessage()], $code, $user['role']);
        }
    }

    // ------------------------------------------------------------------------
    // GET api/transactions.php (?type=SALE|RESTOCK&limit=50)
    // ------------------------------------------------------------------------
    if ($method === 'GET') {
        authorizeRoles($user, ['admin', 'inventory', 'sales']);

        $type   = strtoupper((string) ($_GET['type'] ?? ''));
        $partId = isset($_GET['part_id']) ? (int) $_GET['part_id'] : 0;
        $limit  = min(200, max(1, (int) ($_GET['limit'] ?? 50)));

        $conditions = [];
        $params     = [];

        if ($type === 'SALE' || $type === 'RESTOCK') {
            $conditions[] = 't.tx_type = :tx_type';
            $params['tx_type'] = $type;
        }
        if ($partId > 0) {
            $conditions[] = 't.part_id = :part_id';
            $params['part_id'] = $partId;
        }
        if ($user['role'] === 'sales') {
            $conditions[] = "t.tx_type = 'SALE'";
        }

        $where = count($conditions) > 0 ? 'WHERE ' . implode(' AND ', $conditions) : '';
        $sql   = "
            SELECT
              t.id, t.part_id, p.sku, p.part_name, p.rack_location, p.sale_price,
              t.user_id, u.username, u.full_name AS actor_name, u.role AS actor_role,
              t.tx_type, t.qty_change, t.stock_before, t.stock_after, t.created_at
            FROM stock_transactions t
            INNER JOIN parts p ON p.id = t.part_id
            INNER JOIN users u ON u.id = t.user_id
            {$where}
            ORDER BY t.created_at DESC, t.id DESC
            LIMIT {$limit}
        ";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        sendJson([
            'success' => true,
            'count'   => count($rows),
            'data'    => $rows,
        ], 200, $user['role']);
    }

    sendJson(['success' => false, 'message' => 'Unsupported method or action'], 405, $user['role']);
} catch (Throwable $e) {
    sendJson(['success' => false, 'message' => $e->getMessage()], 500, $user['role']);
}
