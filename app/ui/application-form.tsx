"use client";

import { useActionState } from "react";
import { createApplication, type ApplicationFormState } from "@/app/lib/actions";

const initialState: ApplicationFormState = {
    errors: {},
    message: null,
    values: { title: "", company: "", url: "" },
};
const labelClass = "block text-sm font-semibold";
const inputClass =
    "focus-ring mt-1.5 block w-full border border-rule bg-sheet px-3 py-2 text-ink";
const errorClass = "mt-1.5 text-sm text-alert";

export default function ApplicationForm() {
    const [state, formAction, pending] = useActionState(createApplication, initialState);

    return (
        <form action={formAction}
            className="mt-4 grid gap-5 border border-rule/40 bg-sheet p-5 sm:grid-cols-2 sm:p-6"
        >
            <div>
                <label htmlFor="title" className={labelClass}>Job title</label>
                <input
                    id="title"
                    name="title"
                    type="text"
                    defaultValue={state.values.title}
                    className={inputClass}
                />
                {state.errors.title && <p className={errorClass}>{state.errors.title}</p>}
            </div>

            <div>
                <label htmlFor="company" className={labelClass}>Company</label>
                <input
                    id="company"
                    name="company"
                    type="text"
                    defaultValue={state.values.company}
                    className={inputClass}
                />
                {state.errors.company && <p className={errorClass}>{state.errors.company}</p>}
            </div>

            <div className="sm:col-span-2">
                <label htmlFor="url" className={labelClass}>URL (optional)</label>
                <input
                    id="url"
                    name="url"
                    type="text"
                    defaultValue={state.values.url}
                    className={inputClass}
                />
                {state.errors.url && <p className={errorClass}>{state.errors.url}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
                <button
                    type="submit"
                    disabled={pending}
                    className="focus-ring bg-mark px-5 py-2.5 font-semibold text-paper hover:bg-ink disabled:opacity-60"
                >
                    {pending ? "Saving…" : "Add application"}
                </button>

                <p aria-live="polite" className="text-sm text-alert">{state.message}</p>
            </div>
        </form>
    );
}
