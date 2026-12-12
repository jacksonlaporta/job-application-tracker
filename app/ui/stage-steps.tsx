import { Stage } from "@/app/generated/prisma/enums";

export default function StageSteps({ stage }: { stage: Stage }) {
    return (
        <span
            aria-hidden="true"
            className="relative inline-flex items-center gap-1.5 before:absolute before:inset-x-1.5 before:top-1/2 before:h-px before:bg-rule/70 lg:grid lg:w-full lg:grid-cols-4 lg:gap-0 lg:before:inset-x-[12.5%]"
        >
            {Object.values(Stage).map((step) => (
                <span key={step} className="relative flex size-3 items-center justify-center lg:h-4 lg:w-auto">
                    {step === stage ? (
                        <span className="size-2.5 rounded-full bg-mark ring-2 ring-sheet lg:size-4 lg:ring-4" />
                    ) : (
                        <span className="size-1.75 rounded-full border-[1.5px] border-rule bg-sheet lg:size-2.5 lg:border-2" />
                    )}
                </span>
            ))}
        </span>
    );
}
