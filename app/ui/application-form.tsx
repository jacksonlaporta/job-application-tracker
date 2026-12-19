"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { Stage } from "@/app/generated/prisma/enums";
import type { ApplicationFormState, ApplicationFormValues } from "@/app/lib/actions";
import { NOTES_MAX_LENGTH } from "@/app/lib/notes-limit";

const initialState: ApplicationFormState = {
    errors: {},
    message: null,
    values: null,
};
const labelClass = "block text-sm font-semibold";
const inputClass =
    "focus-ring mt-1.5 block w-full border border-rule bg-sheet px-3 py-2 text-ink";
const errorClass = "mt-1.5 text-sm text-alert";

type ApplicationFormProps = {
    action: (
        previousState: ApplicationFormState,
        formData: FormData,
    ) => Promise<ApplicationFormState>;
    applicationId?: number;
    initialValues: ApplicationFormValues;
    submitLabel: string;
};

export default function ApplicationForm({
    action,
    applicationId,
    initialValues,
    submitLabel,
}: ApplicationFormProps) {
    const [state, formAction, pending] = useActionState(action, initialState);
    const fieldId = useId();
    const values = state.values ?? initialValues;

    return (
        <form action={formAction}
            className="mt-8 grid max-w-3xl gap-5 border border-rule/40 bg-sheet p-5 sm:grid-cols-2 sm:p-6"
        >
            {applicationId !== undefined && (
                <input type="hidden" name="id" value={applicationId} />
            )}

            <div>
                <label htmlFor={`${fieldId}-title`} className={labelClass}>Job title</label>
                <input
                    id={`${fieldId}-title`}
                    name="title"
                    type="text"
                    defaultValue={values.title}
                    className={inputClass}
                />
                {state.errors.title && <p className={errorClass}>{state.errors.title}</p>}
            </div>

            <div>
                <label htmlFor={`${fieldId}-company`} className={labelClass}>Company</label>
                <input
                    id={`${fieldId}-company`}
                    name="company"
                    type="text"
                    defaultValue={values.company}
                    className={inputClass}
                />
                {state.errors.company && <p className={errorClass}>{state.errors.company}</p>}
            </div>

            <div className="sm:col-span-2">
                <label htmlFor={`${fieldId}-url`} className={labelClass}>URL (optional)</label>
                <input
                    id={`${fieldId}-url`}
                    name="url"
                    type="text"
                    defaultValue={values.url}
                    className={inputClass}
                />
                {state.errors.url && <p className={errorClass}>{state.errors.url}</p>}
            </div>

            {values.stage !== undefined && (
                <div>
                    <label htmlFor={`${fieldId}-stage`} className={labelClass}>Stage</label>
                    <select
                        key={values.stage}
                        id={`${fieldId}-stage`}
                        name="stage"
                        defaultValue={values.stage}
                        className={inputClass}
                    >
                        {Object.values(Stage).map((option) => (
                            <option key={option} value={option}>{option}</option>
                        ))}
                    </select>
                    {state.errors.stage && <p className={errorClass}>{state.errors.stage}</p>}
                </div>
            )}

            <div>
                <label htmlFor={`${fieldId}-applied-on`} className={labelClass}>Date applied (optional)</label>
                <input
                    id={`${fieldId}-applied-on`}
                    name="appliedOn"
                    type="date"
                    defaultValue={values.appliedOn}
                    className={inputClass}
                />
                {state.errors.appliedOn && <p className={errorClass}>{state.errors.appliedOn}</p>}
            </div>

            <div className="sm:col-span-2">
                <label htmlFor={`${fieldId}-notes`} className={labelClass}>Notes (optional)</label>
                <textarea
                    id={`${fieldId}-notes`}
                    name="notes"
                    rows={6}
                    maxLength={NOTES_MAX_LENGTH}
                    defaultValue={values.notes}
                    className={inputClass}
                />
                {state.errors.notes && <p className={errorClass}>{state.errors.notes}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2">
                <button
                    type="submit"
                    disabled={pending}
                    className="focus-ring bg-mark px-5 py-2.5 font-semibold text-paper hover:bg-ink disabled:opacity-60"
                >
                    {pending ? "Saving…" : submitLabel}
                </button>

                <Link href="/" className="link">Cancel</Link>

                <p aria-live="polite" className="text-sm text-alert">{state.message}</p>
            </div>
        </form>
    );
}
