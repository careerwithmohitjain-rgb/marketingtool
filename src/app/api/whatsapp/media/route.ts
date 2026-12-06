import { NextRequest, NextResponse } from "next/server";
import path from "path";
import fs from "fs/promises";
import crypto from "crypto";
import { getAuthContext } from "@/lib/auth";
import { APP_CONFIG } from "@/lib/config";

const MAX_BYTES = 16 * 1024 * 1024; // 16 MB (Meta WhatsApp Cloud API standard limit)

const ALLOWED_MIME: Record<string, { headerType: "IMAGE" | "VIDEO" | "DOCUMENT"; ext: string }> = {
  "image/jpeg": { headerType: "IMAGE", ext: "jpg" },
  "image/png": { headerType: "IMAGE", ext: "png" },
  "image/webp": { headerType: "IMAGE", ext: "webp" },
  "video/mp4": { headerType: "VIDEO", ext: "mp4" },
  "video/quicktime": { headerType: "VIDEO", ext: "mov" },
  "video/webm": { headerType: "VIDEO", ext: "webm" },
  "application/pdf": { headerType: "DOCUMENT", ext: "pdf" },
};

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No media file uploaded" }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "File exceeds 16 MB WhatsApp Cloud API limit" },
        { status: 400 }
      );
    }

    const mapped = ALLOWED_MIME[file.type];
    if (!mapped) {
      return NextResponse.json(
        {
          error: `Unsupported file type "${file.type}". Allowed: JPG, PNG, WEBP, MP4, MOV, WEBM, PDF.`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const relDir = path.join("uploads", "whatsapp", ctx.workspace.id);
    const absDir = path.join(process.cwd(), "public", relDir);
    await fs.mkdir(absDir, { recursive: true });

    const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${mapped.ext}`;
    await fs.writeFile(path.join(absDir, filename), buffer);

    const relativeUrl = `/${relDir}/${filename}`;
    const publicUrl = `${APP_CONFIG.appUrl}${relativeUrl}`;

    return NextResponse.json(
      {
        url: relativeUrl,
        publicUrl,
        mediaType: mapped.headerType,
        fileName: file.name,
        size: file.size,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("WhatsApp media upload error:", error);
    return NextResponse.json({ error: "Failed to upload media" }, { status: 500 });
  }
}
