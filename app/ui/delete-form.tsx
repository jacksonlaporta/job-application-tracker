"use client";

import { useActionState } from "react";
import { deleteApplication, type DeleteFormState } from "@/app/lib/actions";
import { useReportDeleted } from "./delete-status";

const initialState: DeleteFormState = { message: null };

type DeleteApplicationFormProps = {
    id: number;
    title: string;
    company: string;
};

export default function DeleteApplicationForm({ id, title, company }: DeleteApplicationFormProps) {
    const reportDeleted = useReportDeleted();
    const [state, formAction, pending] = useActionState(
        async (previousState: DeleteFormState, formData: FormData) => {
            if (!window.confirm(`Delete ${title} at ${company}? It cannot be restored.`)) {
                return previousState;
            }

            const result = await deleteApplication(previousState, formData);

            if (result.message === null) {
                reportDeleted(`Deleted ${title} at ${company}.`);
            }

            return result;
        },
        initialState,
    );

    return (
        <form action={formAction} className="contents">
            <input type="hidden" name="id" value={id} />

            <button
                type="submit"
                disabled={pending}
                className="focus-ring border border-rule px-3 py-1.5 text-sm font-semibold text-alert hover:border-alert disabled:opacity-60"
            >
                {pending ? "Deleting…" : "Delete"}
                <span className="sr-only"> {title} at {company}</span>
            </button>

            <p aria-live="polite" className="basis-full text-sm text-alert not-empty:mt-1 sm:text-right">{state.message}</p>
        </form>
    );
}
