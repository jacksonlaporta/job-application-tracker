import type { Metadata } from "next";
import { Suspense } from "react";
import { readSession } from "@/app/lib/session";
import Landing from "@/app/ui/landing/landing";
import SiteHeader from "@/app/ui/site-header";
import Tracker from "@/app/ui/tracker";

export const metadata: Metadata = {
  title: "Job Application Tracker",
  description:
    "Track job applications in one place: which roles are saved, applied for, at interview or closed.",
};

async function HomeContent() {
  const session = await readSession();

  if (!session) {
    return <Landing />;
  }

  return <Tracker session={session} />;
}

export default function Home() {
  return (
    <Suspense fallback={<SiteHeader />}>
      <HomeContent />
    </Suspense>
  );
}
