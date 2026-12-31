"use client";

import Link from "next/link";
import type { ListedImport } from "@/app/lib/listed-import";
import { useImports } from "./import-readings";

function ImportDetail({ listed }: { listed: ListedImport }) {
    switch (listed.state) {
        case "In progress":
            return null;
        case "Finished":
            return <p className="text-graphite">{listed.count}</p>;
        case "Refused":
            return (
                <p>
                    <Link href={`/imports/${listed.id}`} className="link">
                        See the reasons
                        <span className="sr-only"> for the import of {listed.name}</span>
                    </Link>
                </p>
            );
        case "Not finished":
            return <p className="text-graphite">Upload the file again.</p>;
    }
}

export default function ImportList() {
    const imports = useImports();

    if (imports.length === 0) {
        return (
            <p className="mt-4 max-w-3xl border border-rule/40 bg-sheet px-5 py-6 text-graphite">
                No imports yet.
            </p>
        );
    }

    return (
        <ul className="mt-4 max-w-3xl divide-y divide-rule/30 border border-rule/40 bg-sheet">
            {imports.map((listed) => (
                <li
                    key={listed.id}
                    className="grid gap-x-6 gap-y-1 px-5 py-4 md:grid-cols-[minmax(0,1fr)_7rem_10rem]"
                >
                    <time dateTime={listed.createdAt}>{listed.name}</time>
                    <p className="font-semibold">{listed.state}</p>
                    <ImportDetail listed={listed} />
                </li>
            ))}
        </ul>
    );
}
