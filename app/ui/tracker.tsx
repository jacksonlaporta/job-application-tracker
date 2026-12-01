import { Suspense } from "react";
import { ApplicationList } from "./application-list";
import ApplicationForm from "./application-form";
import { readSession } from "../lib/session";
import { signOut } from "../lib/auth-actions";

export default async function Tracker() {
    const session = await readSession();

    if (!session) {
        return (
            <p>
                You need to sign in to see the applications.{" "}
                <a href="/auth/sign-in" className="underline">Sign in</a>
            </p>
        );
    }

    return (
        <>
            <p className="text-sm">Signed in as {session.email}</p>

            <form action={signOut}>
                <button type="submit" className="underline">Sign out</button>
            </form>

            <ApplicationForm />

            <section className="space-y-3">
                <h2 className="text-lg font-semibold">Applications</h2>

                <Suspense fallback={<p className="text-green-700">Loading applications…</p>}>
                    <ApplicationList userId={session.id} />
                </Suspense>
            </section>
        </>
    );
}


