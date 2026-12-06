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

async function uploadToSupabaseStorage(params: {
  supabaseUrl: string;
  serviceRoleKey: string;
  bucket: string;
  objectPath: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const baseUrl = params.supabaseUrl.replace(/\/+$/, "");

  // Ensure public bucket exists (ignore 409 already exists)
  await fetch(`${baseUrl}/storage/v1/bucket`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.serviceRoleKey}`,
      apikey: params.serviceRoleKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id: params.bucket,
      name: params.bucket,
      public: true,
    }),
  }).catch(() => null);

  const uploadUrl = `${baseUrl}/storage/v1/object/${params.bucket}/${params.objectPath}`;
  const res = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.serviceRoleKey}`,
      apikey: params.serviceRoleKey,
      "Content-Type": params.contentType,
      "x-upsert": "true",
    },
    body: new Uint8Array(params.buffer),
  });

  if (!res.ok) {
    throw new Error(`Supabase Storage upload failed (${res.status}): ${await res.text()}`);
  }

  return `${baseUrl}/storage/v1/object/public/${params.bucket}/${params.objectPath}`;
}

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
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${mapped.ext}`;

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || "whatsapp-media";

    // Use Supabase Storage when configured (required for Vercel / live Meta Cloud API)
    if (supabaseUrl && supabaseServiceKey) {
      const objectPath = `${ctx.workspace.id}/${filename}`;
      const publicUrl = await uploadToSupabaseStorage({
        supabaseUrl,
        serviceRoleKey: supabaseServiceKey,
        bucket,
        objectPath,
        buffer,
        contentType: file.type,
      });

      return NextResponse.json(
        {
          url: publicUrl,
          publicUrl,
          storage: "supabase",
          mediaType: mapped.headerType,
          fileName: file.name,
          size: file.size,
        },
        { status: 201 }
      );
    }

    // Local disk fallback for localhost testing without Supabase Storage keys
    const relDir = path.join("uploads", "whatsapp", ctx.workspace.id);
    const absDir = path.join(process.cwd(), "public", relDir);
    await fs.mkdir(absDir, { recursive: true });
    await fs.writeFile(path.join(absDir, filename), buffer);

    const relativeUrl = `/${relDir}/${filename}`;
    const publicUrl = `${APP_CONFIG.appUrl}${relativeUrl}`;

    return NextResponse.json(
      {
        url: relativeUrl,
        publicUrl,
        storage: "local",
        mediaType: mapped.headerType,
        fileName: file.name,
        size: file.size,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("WhatsApp media upload error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to upload media" },
      { status: 500 }
    );
  }
}
