import {
  PagesFunction,
  ensureAnalyticsSchema,
  ensureD1Schema,
  jsonResponse,
  verifyAdminRequest,
} from '../_types';

interface CountRow {
  total?: number | null;
  last24h?: number | null;
  last7d?: number | null;
  last30d?: number | null;
  active30d?: number | null;
  dau?: number | null;
  wau?: number | null;
  mau?: number | null;
}

interface PlatformRow {
  platform: string;
  count: number;
}

interface CounterRow {
  key: string;
  value: number;
  updated_at: string;
}

interface DailyCountRow {
  day: string;
  count: number;
}

function toSafeNumber(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function buildLastNDaysUtc(daysCount: number, now: Date): string[] {
  const result: string[] = [];
  const baseUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = 0; i < daysCount; i++) {
    const dt = new Date(baseUtc - i * 24 * 60 * 60 * 1000);
    result.push(dt.toISOString().slice(0, 10));
  }
  return result;
}

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const authError = verifyAdminRequest(request, env);
  if (authError) {
    return authError;
  }

  if (!env.DB) {
    return jsonResponse({ error: 'دیتابیس D1 به سرور متصل نیست.' }, 503);
  }

  try {
    await ensureD1Schema(env.DB);
    await ensureAnalyticsSchema(env.DB);

    const now = new Date();
    const nowMs = now.getTime();
    const since24h = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    const since7d = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
    const since30d = new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString();

    const last14Days = buildLastNDaysUtc(14, now);
    const earliestDay = last14Days[last14Days.length - 1];
    const since14dStart = `${earliestDay}T00:00:00.000Z`;

    const [
      groupStatsRow,
      activeGroupsRow,
      txStatsRow,
      deviceStatsRow,
      platformRowsRes,
      counterRowsRes,
      dailyGroupsRes,
      dailyTxRes,
      dailyDevicesRes,
    ] = await Promise.all([
      env.DB.prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last7d,
           SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last30d
         FROM groups`
      )
        .bind(since7d, since30d)
        .first<CountRow>(),
      env.DB.prepare(
        `SELECT COUNT(DISTINCT group_id) AS active30d
         FROM expenses
         WHERE is_deleted = 0 AND created_at >= ?`
      )
        .bind(since30d)
        .first<CountRow>(),
      env.DB.prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last24h,
           SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last7d,
           SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last30d
         FROM expenses
         WHERE is_deleted = 0`
      )
        .bind(since24h, since7d, since30d)
        .first<CountRow>(),
      env.DB.prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END) AS dau,
           SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END) AS wau,
           SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END) AS mau
         FROM analytics_devices`
      )
        .bind(since24h, since7d, since30d)
        .first<CountRow>(),
      env.DB.prepare(
        `SELECT platform, COUNT(*) AS count
         FROM analytics_devices
         GROUP BY platform`
      ).all<PlatformRow>(),
      env.DB.prepare(
        `SELECT key, value, updated_at
         FROM analytics_counters
         ORDER BY value DESC, key ASC`
      ).all<CounterRow>(),
      env.DB.prepare(
        `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
         FROM groups
         WHERE created_at >= ?
         GROUP BY substr(created_at, 1, 10)`
      )
        .bind(since14dStart)
        .all<DailyCountRow>(),
      env.DB.prepare(
        `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
         FROM expenses
         WHERE is_deleted = 0 AND created_at >= ?
         GROUP BY substr(created_at, 1, 10)`
      )
        .bind(since14dStart)
        .all<DailyCountRow>(),
      env.DB.prepare(
        `SELECT substr(last_seen_at, 1, 10) AS day, COUNT(*) AS count
         FROM analytics_devices
         WHERE last_seen_at >= ?
         GROUP BY substr(last_seen_at, 1, 10)`
      )
        .bind(since14dStart)
        .all<DailyCountRow>(),
    ]);

    const platformMap: Record<'twa_apk' | 'pwa' | 'web', number> = {
      twa_apk: 0,
      pwa: 0,
      web: 0,
    };
    for (const row of platformRowsRes.results || []) {
      if (row.platform === 'twa_apk' || row.platform === 'pwa' || row.platform === 'web') {
        platformMap[row.platform] = toSafeNumber(row.count);
      }
    }

    const totalDevices = toSafeNumber(deviceStatsRow?.total);
    const calcPercent = (count: number) =>
      totalDevices > 0 ? Math.round((count / totalDevices) * 1000) / 10 : 0;

    const groupsByDay = new Map<string, number>();
    for (const row of dailyGroupsRes.results || []) {
      groupsByDay.set(row.day, toSafeNumber(row.count));
    }

    const txByDay = new Map<string, number>();
    for (const row of dailyTxRes.results || []) {
      txByDay.set(row.day, toSafeNumber(row.count));
    }

    const devicesByDay = new Map<string, number>();
    for (const row of dailyDevicesRes.results || []) {
      devicesByDay.set(row.day, toSafeNumber(row.count));
    }

    const dailyTrend = last14Days.map((day) => ({
      date: day,
      newGroups: groupsByDay.get(day) ?? 0,
      transactions: txByDay.get(day) ?? 0,
      activeDevices: devicesByDay.get(day) ?? 0,
    }));

    const downloads = (counterRowsRes.results || []).map((row) => ({
      key: String(row.key),
      value: toSafeNumber(row.value),
      updatedAt: String(row.updated_at || ''),
    }));

    return jsonResponse({
      generatedAt: now.toISOString(),
      groups: {
        total: toSafeNumber(groupStatsRow?.total),
        newLast7d: toSafeNumber(groupStatsRow?.last7d),
        newLast30d: toSafeNumber(groupStatsRow?.last30d),
        activeLast30d: toSafeNumber(activeGroupsRow?.active30d),
      },
      transactions: {
        total: toSafeNumber(txStatsRow?.total),
        last24h: toSafeNumber(txStatsRow?.last24h),
        last7d: toSafeNumber(txStatsRow?.last7d),
        last30d: toSafeNumber(txStatsRow?.last30d),
      },
      devices: {
        total: totalDevices,
        dau: toSafeNumber(deviceStatsRow?.dau),
        wau: toSafeNumber(deviceStatsRow?.wau),
        mau: toSafeNumber(deviceStatsRow?.mau),
      },
      platforms: {
        twa_apk: {
          count: platformMap.twa_apk,
          percent: calcPercent(platformMap.twa_apk),
        },
        pwa: {
          count: platformMap.pwa,
          percent: calcPercent(platformMap.pwa),
        },
        web: {
          count: platformMap.web,
          percent: calcPercent(platformMap.web),
        },
      },
      downloads,
      dailyTrend,
    });
  } catch {
    return jsonResponse({ error: 'خطا در واکشی آمار از دیتابیس D1.' }, 500);
  }
};
