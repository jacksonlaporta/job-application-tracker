import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { formatImportTime } from "@/app/lib/import-time";
import { findRefusedImport } from "@/app/lib/imports";
import { parseRecordId } from "@/app/lib/record-id";
import { readSession } from "@/app/lib/session";
import SignedInLayout from "@/app/ui/signed-in-layout";
import SiteHeader from "@/app/ui/site-header";

type RefusedImportPageProps = PageProps<"/imports/[id]">;

export const metadata: Metadata = {
  title: "Refused import - Job Application Tracker",
};

async function RefusedImportContent({ params }: Pick<RefusedImportPageProps, "params">) {
  const session = await readSession();

  if (!session) {
    redirect("/");
  }

  const id = parseRecordId((await params).id);
  const refused = id === null ? null : await findRefusedImport(id, session.id);

  if (!refused) {
    notFound();
  }

  return (
    <SignedInLayout session={session}>
      <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.5rem]">
        Refused import
      </h1>
      <p className="mt-5 text-graphite">
        The import of{" "}
        <time dateTime={refused.createdAt.toISOString()} className="text-ink">
          {formatImportTime(refused.createdAt)}
        </time>{" "}
        was refused, and no application was saved.
      </p>
      <p className="mt-5">
        <Link href="/imports" className="link">Back to your imports</Link>
      </p>

      <section aria-labelledby="reasons" className="mt-10">
        <h2 id="reasons" className="text-lg font-semibold">Reasons</h2>
        <ul className="mt-4 max-w-3xl divide-y divide-rule/30 border border-rule/40 bg-sheet">
          {refused.fileProblems.map((problem) => (
            <li key={problem} className="px-5 py-4 wrap-break-word">{problem}</li>
          ))}
          {refused.invalidRows.map(({ row, reasons }) => (
            <li key={row} className="px-5 py-4">
              <p className="font-semibold">Row {row}</p>
              <ul className="mt-1 space-y-1">
                {reasons.map(({ column, reason }) => (
                  <li key={column}>
                    {column && (
                      <>
                        <code className="font-mono">{column}</code>:{" "}
                      </>
                    )}
                    {reason}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </SignedInLayout>
  );
}

export default function RefusedImportPage({ params }: RefusedImportPageProps) {
  return (
    <Suspense fallback={<SiteHeader />}>
      <RefusedImportContent params={params} />
    </Suspense>
  );
}
