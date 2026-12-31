"use client";

import { useState } from "react";
import { describeChanges } from "@/app/lib/import-changes";
import { useImports } from "./import-readings";

export default function ImportAnnouncement() {
    const imports = useImports();
    const [announced, setAnnounced] = useState({ imports, number: 0, text: "" });

    if (imports !== announced.imports) {
        const text = describeChanges(announced.imports, imports);

        setAnnounced(
            text === ""
                ? { ...announced, imports }
                : { imports, number: announced.number + 1, text },
        );
    }

    return (
        <p aria-live="polite" className="sr-only">
            {announced.text && <span key={announced.number}>{announced.text}</span>}
        </p>
    );
}
