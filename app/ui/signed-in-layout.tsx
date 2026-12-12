import type { ReactNode } from "react";
import { signOut } from "@/app/lib/auth-actions";
import type { Session } from "@/app/lib/session";
import ResetWhenHidden from "./reset-when-hidden";
import SiteFooter from "./site-footer";
import SiteHeader from "./site-header";

type SignedInLayoutProps = {
    session: Session;
    children: ReactNode;
};

export default function SignedInLayout({ session, children }: SignedInLayoutProps) {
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
                    <ResetWhenHidden>{children}</ResetWhenHidden>
                </div>
            </main>

            <SiteFooter />
        </>
    );
}
