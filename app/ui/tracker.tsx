import Link from "next/link";
import { Suspense } from "react";
import type { Session } from "@/app/lib/session";
import { ApplicationList } from "./application-list";
import DeleteStatusProvider from "./delete-status";
import SignedInLayout from "./signed-in-layout";

export default function Tracker({ session }: { session: Session }) {
    return (
        <SignedInLayout session={session}>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.5rem]">
                    Your applications
                </h1>
                <Link
                    href="/applications/new"
                    className="focus-ring bg-mark px-5 py-2.5 font-semibold text-paper hover:bg-ink"
                >
                    Add an application
                </Link>
            </div>

            <div className="mt-8">
                <DeleteStatusProvider>
                    <Suspense fallback={<p className="mt-4 text-graphite">Loading applications…</p>}>
                        <ApplicationList userId={session.id} />
                    </Suspense>
                </DeleteStatusProvider>
            </div>
        </SignedInLayout>
    );
}
