import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IMPORTS_UNAVAILABLE_MESSAGE, listImports } from "@/app/lib/imports";
import { importsBucket } from "@/app/lib/s3-upload";
import { readSession } from "@/app/lib/session";
import ImportAnnouncement from "@/app/ui/import-announcement";
import ImportList from "@/app/ui/import-list";
import ImportReadings from "@/app/ui/import-readings";
import SignedInLayout from "@/app/ui/signed-in-layout";
import SiteHeader from "@/app/ui/site-header";
import UploadForm from "@/app/ui/upload-form";

export const metadata: Metadata = {
  title: "Import applications - Job Application Tracker",
};

async function ImportsContent() {
  const session = await readSession();

  if (!session) {
    redirect("/");
  }

  const imports = await listImports(session.id);

  return (
    <ImportReadings key={randomUUID()} initialImports={imports}>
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

        <section aria-labelledby="recent-imports" className="mt-10">
          <h2 id="recent-imports" className="text-lg font-semibold">Recent imports</h2>
          <ImportList />
          <ImportAnnouncement />
        </section>
      </SignedInLayout>
    </ImportReadings>
  );
}

export default function ImportsPage() {
  return (
    <Suspense fallback={<SiteHeader />}>
      <ImportsContent />
    </Suspense>
  );
}
