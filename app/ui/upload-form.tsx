"use client";

import { useId, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { beginUpload } from "@/app/lib/import-actions";
import { checkUploadFile } from "@/app/lib/upload-limit";
import { useReadImportsAgain } from "./import-readings";

type Status = { tone: "error" | "done"; message: string } | null;

function subscribe() {
    return () => {};
}

async function sendFile(url: string, fields: Record<string, string>, file: File) {
    const body = new FormData();

    for (const [name, value] of Object.entries(fields)) {
        body.append(name, value);
    }

    body.append("file", file);

    return fetch(url, { method: "POST", body }).then(
        (response) => response.status === 204,
        () => false,
    );
}

export default function UploadForm() {
    const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
    const [status, setStatus] = useState<Status>(null);
    const [pending, startTransition] = useTransition();
    const inputRef = useRef<HTMLInputElement>(null);
    const fieldId = useId();
    const readImportsAgain = useReadImportsAgain();

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        const check = checkUploadFile(inputRef.current?.files?.[0]);

        if (!check.ok) {
            setStatus({ tone: "error", message: check.message });
            return;
        }

        const { file } = check;

        setStatus(null);
        startTransition(async () => {
            const started = await beginUpload();

            if (!started.ok) {
                setStatus({ tone: "error", message: started.message });
                return;
            }

            readImportsAgain();

            const sent = await sendFile(started.url, started.fields, file);

            setStatus(
                sent
                    ? { tone: "done", message: `Received ${file.name}. The list below shows its import.` }
                    : { tone: "error", message: "The file could not be sent. Please try again." },
            );
        });
    }

    return (
        <form onSubmit={handleSubmit} className="mt-8 max-w-3xl border border-rule/40 bg-sheet p-5 sm:p-6">
            <label htmlFor={`${fieldId}-file`} className="block text-sm font-semibold">CSV file</label>
            <input
                ref={inputRef}
                id={`${fieldId}-file`}
                name="file"
                type="file"
                accept=".csv,text/csv"
                className="focus-ring mt-1.5 block w-full border border-rule bg-sheet px-3 py-2 text-ink"
            />

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                <button
                    type="submit"
                    disabled={!hydrated || pending}
                    className="focus-ring bg-mark px-5 py-2.5 font-semibold text-paper hover:bg-ink disabled:opacity-60"
                >
                    {pending ? "Uploading…" : "Upload file"}
                </button>

                <p aria-live="polite" className={status?.tone === "done" ? "text-sm" : "text-sm text-alert"}>
                    {status?.message}
                </p>
            </div>
        </form>
    );
}
