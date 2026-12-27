import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PART_URLS = [
  "https://kfvquhtylkhzenuvdmdz.supabase.co/storage/v1/object/public/app-releases/KIET-Healthcare-latest.part1",
  "https://kfvquhtylkhzenuvdmdz.supabase.co/storage/v1/object/public/app-releases/KIET-Healthcare-latest.part2",
];

export async function GET() {
  const version = process.env.APP_LATEST_VERSION || "1.1.1";
  const fileName = `KIET-Healthcare-v${version}.apk`;

  try {
    const customSingleUrl = process.env.KIET_APK_STORAGE_URL;
    if (customSingleUrl) {
      const upstream = await fetch(customSingleUrl, { cache: "no-store" });
      if (!upstream.ok || !upstream.body) {
        return NextResponse.json({ error: "APK not available" }, { status: 404 });
      }
      const headers = new Headers();
      headers.set("Content-Type", "application/vnd.android.package-archive");
      headers.set("Content-Disposition", `attachment; filename="${fileName}"`);
      const len = upstream.headers.get("content-length");
      if (len) headers.set("Content-Length", len);
      headers.set("Cache-Control", "no-store");
      return new NextResponse(upstream.body, { status: 200, headers });
    }

    const responses = await Promise.all(PART_URLS.map((u) => fetch(u, { cache: "no-store" })));
    if (responses.some((r) => !r.ok || !r.body)) {
      return NextResponse.json(
        { error: "APK release is not available yet. Please try again shortly." },
        { status: 404 }
      );
    }

    const totalLen = responses.reduce(
      (sum, r) => sum + Number(r.headers.get("content-length") || 0),
      0
    );

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for (const res of responses) {
            const reader = res.body!.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) controller.enqueue(value);
            }
          }
          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    const headers = new Headers();
    headers.set("Content-Type", "application/vnd.android.package-archive");
    headers.set("Content-Disposition", `attachment; filename="${fileName}"`);
    if (totalLen > 0) headers.set("Content-Length", String(totalLen));
    headers.set("Cache-Control", "no-store");

    return new NextResponse(stream, { status: 200, headers });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to download APK" },
      { status: 500 }
    );
  }
}
