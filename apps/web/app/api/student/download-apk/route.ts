import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DEFAULT_APK_STORAGE_URL =
  "https://kfvquhtylkhzenuvdmdz.supabase.co/storage/v1/object/public/app-releases/KIET-Healthcare-latest.apk";

export async function GET() {
  const storageUrl = process.env.KIET_APK_STORAGE_URL || DEFAULT_APK_STORAGE_URL;
  const version = process.env.APP_LATEST_VERSION || "1.0.1";
  const fileName = `KIET-Healthcare-v${version}.apk`;

  try {
    const upstream = await fetch(storageUrl, { cache: "no-store" });
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: "APK release is not available yet. Please try again shortly." },
        { status: 404 }
      );
    }

    const headers = new Headers();
    headers.set("Content-Type", "application/vnd.android.package-archive");
    headers.set("Content-Disposition", `attachment; filename="${fileName}"`);
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }
    headers.set("Cache-Control", "no-store");

    return new NextResponse(upstream.body, {
      status: 200,
      headers,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to download APK" },
      { status: 500 }
    );
  }
}
