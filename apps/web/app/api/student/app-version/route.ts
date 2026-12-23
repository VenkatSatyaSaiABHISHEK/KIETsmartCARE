import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  const latestVersion = process.env.APP_LATEST_VERSION || "1.0.1";
  const latestVersionCode = Number(process.env.APP_LATEST_VERSION_CODE || "2");
  const minSupportedVersionCode = Number(process.env.APP_MIN_VERSION_CODE || "1");
  const apkUrl =
    process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL ||
    "https://github.com/VenkatSatyaSaiABHISHEK/KIETsmartCARE/releases/latest/download/KHC2.apk";
  const downloadPageUrl = "https://kiet-smart-care.vercel.app/download";
  const releaseNotes =
    process.env.APP_RELEASE_NOTES ||
    "Exact-minute medicine reminders, tap-to-mark Taken notifications, and instant schedule sync.";

  return NextResponse.json(
    {
      latest_version: latestVersion,
      latest_version_code: Number.isFinite(latestVersionCode) ? latestVersionCode : 2,
      min_supported_version_code: Number.isFinite(minSupportedVersionCode)
        ? minSupportedVersionCode
        : 1,
      apk_url: apkUrl,
      download_page_url: downloadPageUrl,
      release_notes: releaseNotes,
      force_update: process.env.APP_FORCE_UPDATE === "true",
    },
    { status: 200, headers: CORS_HEADERS }
  );
}
