"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { ListedImport } from "@/app/lib/listed-import";

const READING_INTERVAL_MS = 5_000;

const ImportsContext = createContext<ListedImport[]>([]);
const ReadImportsAgainContext = createContext<() => void>(() => {});

export function useImports() {
    return useContext(ImportsContext);
}

export function useReadImportsAgain() {
    return useContext(ReadImportsAgainContext);
}

async function readImports(): Promise<ListedImport[] | null> {
    try {
        const response = await fetch("/api/imports", {
            cache: "no-store",
            signal: AbortSignal.timeout(READING_INTERVAL_MS),
        });

        return response.ok ? await response.json() : null;
    } catch {
        return null;
    }
}

type ImportReadingsProps = {
    initialImports: ListedImport[];
    children: ReactNode;
};

export default function ImportReadings({ initialImports, children }: ImportReadingsProps) {
    const [imports, setImports] = useState(initialImports);
    const [unreadChanges, setUnreadChanges] = useState(0);
    const isFollowing = imports.some(({ state }) => state === "In progress");

    useEffect(() => {
        if (unreadChanges === 0 && !isFollowing) {
            return;
        }

        let isCurrent = true;

        async function read() {
            const current = await readImports();

            if (current && isCurrent) {
                setImports(current);
                setUnreadChanges(0);
            }
        }

        if (unreadChanges > 0) {
            read();
        }

        const timer = setInterval(read, READING_INTERVAL_MS);

        return () => {
            isCurrent = false;
            clearInterval(timer);
        };
    }, [unreadChanges, isFollowing]);

    function readImportsAgain() {
        setUnreadChanges((count) => count + 1);
    }

    return (
        <ReadImportsAgainContext value={readImportsAgain}>
            <ImportsContext value={imports}>{children}</ImportsContext>
        </ReadImportsAgainContext>
    );
}
