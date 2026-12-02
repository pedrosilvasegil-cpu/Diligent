import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { recordAuthEvent } from "@/lib/auth/events";
import { startSession } from "@/lib/auth/session-cookie";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/modules/auth/schemas";

const OTP_TYPES: EmailOtpType[] = [
  "invite",
  "recovery",
  "signup",
  "magiclink",
  "email_change",
  "email",
];

/**
 * Verifica enlaces de correo con token_hash (plantillas de email de Supabase
 * configuradas según README.md → "Plantillas de correo").
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeRedirectPath(searchParams.get("next"));

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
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
