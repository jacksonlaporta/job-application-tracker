"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const ReportDeletedContext = createContext<(message: string) => void>(() => {});

export function useReportDeleted() {
    return useContext(ReportDeletedContext);
}

export default function DeleteStatusProvider({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<{ message: string } | null>(null);
    const statusRef = useRef<HTMLParagraphElement>(null);

    useEffect(() => {
        if (status) {
            statusRef.current?.focus();
        }
    }, [status]);

    function reportDeleted(message: string) {
        setStatus({ message });
    }

    return (
        <ReportDeletedContext value={reportDeleted}>
            {status && (
                <p
                    ref={statusRef}
                    tabIndex={-1}
                    className="focus-ring mt-4 border-l-4 border-mark bg-sheet px-4 py-3 text-sm"
                >
                    {status.message}
                </p>
            )}
            {children}
        </ReportDeletedContext>
    );
}
