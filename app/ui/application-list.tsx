import DeleteApplicationForm from "./delete-form";
import ApplicationStageForm from "./stage-form";
import { listApplications } from "@/app/lib/applications";

export async function ApplicationList({ userId }: { userId: number }) {
    const applications = await listApplications(userId);

    if (applications.length === 0) {
        return (
            <p className="mt-4 border border-rule/40 bg-sheet px-5 py-6 text-graphite">
                No applications yet. Add the first one with the form above.
            </p>
        );
    }

    return (
        <ul className="mt-4 divide-y divide-rule/30 border border-rule/40 bg-sheet">
            {applications.map((application) => (
                <li
                    key={application.id}
                    className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6"
                >
                    <div className="min-w-0">
                        <p className="font-semibold wrap-break-word">{application.title}</p>
                        <p className="text-sm text-graphite wrap-break-word">{application.company}</p>
                    </div>
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                        <ApplicationStageForm id={application.id} stage={application.stage} />
                        <DeleteApplicationForm
                            id={application.id}
                            title={application.title}
                            company={application.company}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}
