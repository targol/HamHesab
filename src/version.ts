/**
 * HamHesab Application Versioning & Schema Migration Metadata
 * Synced with package.json and Google Play TWA (Trusted Web Activity) configuration.
 */
export const APP_VERSION_NAME = '1.2.0';
export const APP_VERSION_CODE = 3;
export const STORAGE_SCHEMA_VERSION = 2;

export function toPersianVersionText(
  versionName = APP_VERSION_NAME,
  versionCode = APP_VERSION_CODE
): string {
  return `نسخه ${versionName} (کد ${versionCode})`;
}
