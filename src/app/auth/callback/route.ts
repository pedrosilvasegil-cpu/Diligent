import { NextResponse, type NextRequest } from "next/server";
import { recordAuthEvent } from "@/lib/auth/events";
import { startSession } from "@/lib/auth/session-cookie";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/modules/auth/schemas";

/**
 * Intercambia el código PKCE de Supabase Auth (recuperación, invitación,
 * magic link) por una sesión y redirige a una ruta interna.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await supabase.rpc("accept_pending_invitations");
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        await startSession(user.id);
        await recordAuthEvent(supabase, "sign_in", { metadata: { method: "email_link" } });
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=enlace`);
}
