import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { createQuestionnaire } from "@/modules/questionnaires/actions";
import { QuestionnaireForm } from "@/modules/questionnaires/components/simple-forms";
import { listThirdPartyTypes } from "@/modules/questionnaires/queries";

export const metadata = { title: "Nuevo cuestionario" };

export default async function NewQuestionnairePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "questionnaires");
  requirePermission(ctx, "questionnaires.create");
  const types = await listThirdPartyTypes(ctx.organization.id);
  return (
    <>
      <PageHeader
        title="Nuevo cuestionario"
        description="Nace como borrador (versión 1); agregue secciones y preguntas y luego publíquelo."
      />
      <Card>
        <CardContent className="pt-6">
          <QuestionnaireForm
            action={createQuestionnaire.bind(null, slug)}
            types={types}
            submitLabel="Crear cuestionario"
          />
        </CardContent>
      </Card>
    </>
  );
}
