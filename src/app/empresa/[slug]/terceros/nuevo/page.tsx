import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { createThirdParty } from "@/modules/third-parties/actions";
import { ThirdPartyForm } from "@/modules/third-parties/components/third-party-form";
import { getThirdPartyLookups } from "@/modules/third-parties/queries";

export const metadata = { title: "Nuevo tercero" };

export default async function NewThirdPartyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "third_party_dd");
  requirePermission(ctx, "third_parties.create");
  const lookups = await getThirdPartyLookups(ctx.organization.id);
  return (
    <>
      <PageHeader
        title="Nuevo tercero"
        description="El tercero nace en borrador. Luego podrá vincular personas, documentos y evaluarlo."
      />
      <Card>
        <CardContent className="pt-6">
          <ThirdPartyForm
            action={createThirdParty.bind(null, slug)}
            lookups={lookups}
            submitLabel="Registrar tercero"
          />
        </CardContent>
      </Card>
    </>
  );
}
