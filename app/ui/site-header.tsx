import type { ReactNode } from "react";

export default function SiteHeader({ children }: { children?: ReactNode }) {
    return (
        <header className="border-b border-rule/40">
            <div className="mx-auto flex w-full max-w-5xl flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-5 py-4 sm:px-8">
                <p className="font-semibold">Job Application Tracker</p>
                {children}
            </div>
        </header>
    );
}
