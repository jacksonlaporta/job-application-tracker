import Link from "next/link";
import SiteFooter from "@/app/ui/site-footer";
import SiteHeader from "@/app/ui/site-header";

export default function ApplicationNotFound() {
  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.5rem]">
          Application not found
        </h1>
        <p className="mt-5 text-graphite">It may have been removed.</p>
        <p className="mt-5">
          <Link href="/" className="link">Back to your applications</Link>
        </p>
      </main>

      <SiteFooter />
    </>
  );
}
