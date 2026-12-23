import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IMPORTS_UNAVAILABLE_MESSAGE } from "@/app/lib/imports";
import { importsBucket } from "@/app/lib/s3-upload";
import { readSession } from "@/app/lib/session";
import SignedInLayout from "@/app/ui/signed-in-layout";
import SiteHeader from "@/app/ui/site-header";
import UploadForm from "@/app/ui/upload-form";

export const metadata: Metadata = {
  title: "Import applications - Job Application Tracker",
};

async function NewImportContent() {
  const session = await readSession();

  if (!session) {
    redirect("/");
  }

  return (
    <SignedInLayout session={session}>
      <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.5rem]">
        Import applications
      </h1>
      {importsBucket() ? (
        <>
          <p className="mt-5 max-w-3xl text-graphite">
            The file must be a CSV file in UTF-8, such as &ldquo;CSV UTF-8 (Comma
            delimited)&rdquo; in Excel, of up to 1 MB and 1,000 rows, with commas
            between the columns.
          </p>
          <p className="mt-3 max-w-3xl text-graphite">
            Row 1 names the columns: <code className="font-mono">title</code> and{" "}
            <code className="font-mono">company</code>, and if needed{" "}
            <code className="font-mono">url</code>, <code className="font-mono">stage</code>,{" "}
            <code className="font-mono">applied_on</code>, written as 2026-12-19, and{" "}
            <code className="font-mono">notes</code>.
          </p>
          <UploadForm />
        </>
      ) : (
        <p className="mt-5 text-graphite">{IMPORTS_UNAVAILABLE_MESSAGE}</p>
      )}
    </SignedInLayout>
  );
}

export default function NewImportPage() {
  return (
    <Suspense fallback={<SiteHeader />}>
      <NewImportContent />
    </Suspense>
  );
}
