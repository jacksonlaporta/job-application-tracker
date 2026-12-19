import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { editApplication } from "@/app/lib/actions";
import { toDayInputValue } from "@/app/lib/application-day";
import { parseApplicationId } from "@/app/lib/application-id";
import { findApplication } from "@/app/lib/applications";
import { readSession } from "@/app/lib/session";
import ApplicationForm from "@/app/ui/application-form";
import SignedInLayout from "@/app/ui/signed-in-layout";
import SiteHeader from "@/app/ui/site-header";

type EditApplicationPageProps = PageProps<"/applications/[id]/edit">;

export const metadata: Metadata = {
  title: "Edit application - Job Application Tracker",
};

async function EditApplicationContent({ params }: Pick<EditApplicationPageProps, "params">) {
  const session = await readSession();

  if (!session) {
    redirect("/");
  }

  const id = parseApplicationId((await params).id);
  const application = id === null ? null : await findApplication(id, session.id);

  if (!application) {
    notFound();
  }

  return (
    <SignedInLayout session={session}>
      <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.5rem]">
        Edit application
      </h1>
      <ApplicationForm
        key={application.updatedAt.getTime()}
        action={editApplication}
        applicationId={application.id}
        initialValues={{
          title: application.title,
          company: application.company,
          url: application.url ?? "",
          stage: application.stage,
          appliedOn: toDayInputValue(application.appliedOn),
          notes: application.notes ?? "",
        }}
        submitLabel="Save changes"
      />
    </SignedInLayout>
  );
}

export default function EditApplicationPage({ params }: EditApplicationPageProps) {
  return (
    <Suspense fallback={<SiteHeader />}>
      <EditApplicationContent params={params} />
    </Suspense>
  );
}
