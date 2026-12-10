"use client";

import { useActionState } from "react";
import { Stage } from "@/app/generated/prisma/enums";
import { changeApplicationStage, type StageFormState } from "@/app/lib/actions";

const initialState: StageFormState = { message: null };

type ApplicationStageFormProps = {
    id: number;
    stage: Stage;
};

export default function ApplicationStageForm({ id, stage }: ApplicationStageFormProps) {
    const [state, formAction, pending] = useActionState(
        changeApplicationStage,
        initialState,
    );

    return (
        <form action={formAction}>
            <input type="hidden" name="id" value={id} />

            <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={`stage-${id}`} className="text-sm text-graphite">Stage</label>
                <select
                    className="focus-ring border border-rule bg-sheet px-2 py-1.5 text-sm text-ink"
                    key={stage}
                    id={`stage-${id}`}
                    name="stage"
                    defaultValue={stage}
                >
                    {Object.values(Stage).map((option) => (
                        <option key={option} value={option}>
                            {option}
                        </option>
                    ))}
                </select>

                <button
                    type="submit"
                    disabled={pending}
                    className="focus-ring border border-rule px-3 py-1.5 text-sm font-semibold hover:border-ink disabled:opacity-60"
                >
                    {pending ? "Saving…" : "Update"}
                </button>
            </div>

            <p aria-live="polite" className="mt-1 text-sm text-alert">{state.message}</p>
        </form>
    );
}
