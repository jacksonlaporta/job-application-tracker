import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createApplication } from "@/app/lib/actions";
import { readSession } from "@/app/lib/session";
import ApplicationForm from "@/app/ui/application-form";
import SignedInLayout from "@/app/ui/signed-in-layout";
import SiteHeader from "@/app/ui/site-header";

export const metadata: Metadata = {
  title: "Add an application - Job Application Tracker",
};

async function NewApplicationContent() {
  const session = await readSession();

  if (!session) {
    redirect("/");
  }

  return (
    <SignedInLayout session={session}>
      <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.5rem]">
        Add an application
      </h1>
      <ApplicationForm
        action={createApplication}
        initialValues={{
          title: "",
          company: "",
          url: "",
          appliedOn: "",
          notes: "",
        }}
        submitLabel="Add application"
      />
    </SignedInLayout>
  );
}

export default function NewApplicationPage() {
  return (
    <Suspense fallback={<SiteHeader />}>
      <NewApplicationContent />
    </Suspense>
  );
}
