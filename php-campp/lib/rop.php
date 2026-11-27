<?php
declare(strict_types=1);

/**
 * Reorder Point (ROP) Formula:
 * ROP = ceil((avg_daily_demand * lead_time_days) + safety_stock)
 */
function calculateROP(float $avgDailyDemand, int $leadTimeDays, int $safetyStock): int
{
    $demand = max(0.0, $avgDailyDemand);
    $lt     = max(0, $leadTimeDays);
    $ss     = max(0, $safetyStock);
    return (int) ceil(($demand * $lt) + $ss);
}

/**
 * Enrich a part row with ROP alert metadata.
 * Alert triggers whenever stock_qty <= rop.
 *
 * @param array<string, mixed> $part
 * @return array<string, mixed>
 */
function evaluateRopAlert(array $part): array
{
    $stockQty       = (int) ($part['stock_qty'] ?? 0);
    $avgDailyDemand = (float) ($part['avg_daily_demand'] ?? 0);
    $leadTimeDays   = (int) ($part['lead_time_days'] ?? 0);
    $safetyStock    = (int) ($part['safety_stock'] ?? 0);
    $rop            = isset($part['rop'])
        ? (int) $part['rop']
        : calculateROP($avgDailyDemand, $leadTimeDays, $safetyStock);

    $isRopAlert    = $stockQty <= $rop;
    $nearThreshold = (int) ceil($rop * 1.25);

    if ($stockQty === 0) {
        $alertLevel = 'OUT_OF_STOCK';
        $alertLabel = 'สั่งซื้อด่วน (หมดสต็อก)';
    } elseif ($isRopAlert) {
        $alertLevel = 'ROP_ALERT';
        $alertLabel = 'สั่งซื้อด่วน';
    } elseif ($stockQty <= $nearThreshold) {
        $alertLevel = 'NEAR_ROP';
        $alertLabel = 'ใกล้ถึงจุด ROP';
    } else {
        $alertLevel = 'NORMAL';
        $alertLabel = 'ปกติ';
    }

    $targetStock = (int) ceil($rop + ($avgDailyDemand * max($leadTimeDays, 7)));
    $recommendedOrderQty = $isRopAlert ? max(1, $targetStock - $stockQty) : 0;

    $result = $part;
    $result['id']                    = (int) ($part['id'] ?? 0);
    $result['sale_price']            = (float) ($part['sale_price'] ?? 0);
    if (array_key_exists('cost_price', $part)) {
        $result['cost_price'] = (float) $part['cost_price'];
    }
    $result['stock_qty']             = $stockQty;
    $result['avg_daily_demand']      = $avgDailyDemand;
    $result['lead_time_days']        = $leadTimeDays;
    $result['safety_stock']          = $safetyStock;
    $result['rop']                   = $rop;
    $result['is_rop_alert']          = $isRopAlert;
    $result['alert']                 = $isRopAlert;
    $result['alert_level']           = $alertLevel;
    $result['alert_label']           = $alertLabel;
    $result['rop_deficit']           = $isRopAlert ? max(0, $rop - $stockQty) : 0;
    $result['recommended_order_qty'] = $recommendedOrderQty;

    return $result;
}

/**
 * Strip `cost_price` for non-admin roles (especially `sales`).
 *
 * @param array<string, mixed> $part
 * @return array<string, mixed>
 */
function sanitizePartForRole(array $part, string $role): array
{
    $enriched = evaluateRopAlert($part);
    if ($role !== 'admin') {
        unset($enriched['cost_price']);
    }
    return $enriched;
}
