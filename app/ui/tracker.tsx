import { Suspense } from "react";
import { ApplicationList } from "./application-list";
import ApplicationForm from "./application-form";
import DeleteStatusProvider from "./delete-status";
import SiteFooter from "./site-footer";
import SiteHeader from "./site-header";
import { signOut } from "../lib/auth-actions";
import type { readSession } from "../lib/session";

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;

export default function Tracker({ session }: { session: Session }) {
    return (
        <>
            <SiteHeader>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                    <p className="text-graphite">
                        Signed in as <span className="break-all text-ink">{session.email}</span>
                    </p>
                    <form action={signOut}>
                        <button type="submit" className="link">Sign out</button>
                    </form>
                </div>
            </SiteHeader>

            <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
                <div className="max-w-3xl">
                    <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.5rem]">
                        Your applications
                    </h1>

                    <section aria-labelledby="add-application" className="mt-8">
                        <h2 id="add-application" className="text-lg font-semibold">
                            Add an application
                        </h2>
                        <ApplicationForm />
                    </section>

                    <section aria-labelledby="applications" className="mt-12">
                        <h2 id="applications" className="text-lg font-semibold">
                            Applications
                        </h2>
                        <DeleteStatusProvider>
                            <Suspense fallback={<p className="mt-4 text-graphite">Loading applications…</p>}>
                                <ApplicationList userId={session.id} />
                            </Suspense>
                        </DeleteStatusProvider>
                    </section>
                </div>
            </main>

            <SiteFooter />
        </>
    );
}
