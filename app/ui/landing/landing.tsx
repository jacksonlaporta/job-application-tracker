import SiteFooter from "../site-footer";
import SiteHeader from "../site-header";
import StagePreview from "./stage-preview";

const sectionClass =
    "grid gap-4 border-t border-rule/40 py-10 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-12";

export default function Landing() {
    return (
        <>
            <SiteHeader />

            <main className="mx-auto w-full max-w-5xl flex-1 px-5 sm:px-8">
                <div className="pt-14 pb-12 sm:pt-20 sm:pb-14">
                    <h1 className="max-w-[18ch] text-[2.25rem] leading-[1.1] font-semibold tracking-tight sm:text-[3.25rem]">
                        Track job applications in one place.
                    </h1>
                    <p className="mt-5 max-w-[44ch] text-lg text-graphite sm:text-xl">
                        See which roles are saved, applied for, at interview or closed.
                    </p>
                    <a
                        href="/auth/sign-in"
                        className="focus-ring mt-8 inline-block bg-mark px-5 py-3 font-semibold text-paper hover:bg-ink"
                    >
                        Sign in or create an account
                    </a>
                </div>

                <StagePreview />

                <div className="mt-10 sm:mt-14">
                    <section aria-labelledby="what-you-can-do" className={sectionClass}>
                        <h2 id="what-you-can-do" className="text-lg font-semibold">
                            What you can do
                        </h2>
                        <ul className="max-w-[68ch] list-disc space-y-2 pl-5 marker:text-rule">
                            <li>Add an application with a job title, a company and an optional link.</li>
                            <li>Change its stage as it moves on: Saved, Applied, Interview or Closed.</li>
                            <li>Edit its details, or delete it when you no longer need it.</li>
                            <li>See only your own applications. No other account can see or change them.</li>
                        </ul>
                    </section>

                    <section aria-labelledby="trying-it" className={sectionClass}>
                        <h2 id="trying-it" className="text-lg font-semibold">
                            Trying it
                        </h2>
                        <div className="max-w-[68ch] space-y-4">
                            <p>
                                Anyone can create an account with an email address. You confirm the address
                                with a code sent to it.
                            </p>
                            <p>
                                The app keeps your email address, the applications you add, and what it needs
                                to recognise you when you sign in.
                            </p>
                        </div>
                    </section>
                </div>
            </main>

            <SiteFooter />
        </>
    );
}
