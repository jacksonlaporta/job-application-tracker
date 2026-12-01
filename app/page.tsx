import { Suspense } from "react";
import Tracker from "./ui/tracker";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 p-6">
      <h1 className="text-2xl font-bold">Job Application Tracker</h1>

      <Suspense fallback={<p className="text-green-700">Loading...</p>}>
        <Tracker />
      </Suspense>
    </main>
  );
}
