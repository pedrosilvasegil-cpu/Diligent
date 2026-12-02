import { NextResponse } from "next/server";
import { isPlatformConfigured, isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Verificación de salud para monitoreo (no expone secretos). */
export function GET() {
  return NextResponse.json({
    status: "ok",
    supabaseConfigured: isSupabaseConfigured(),
    platformConfigured: isPlatformConfigured(),
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    time: new Date().toISOString(),
  });
}
