import Link from "next/link";
import DeleteApplicationForm from "./delete-form";
import StageSteps from "./stage-steps";
import { Stage } from "@/app/generated/prisma/enums";
import { formatDay, toDayInputValue } from "@/app/lib/application-day";
import { listApplications } from "@/app/lib/applications";
import { parseHttpUrl } from "@/app/lib/http-url";

const columnsClass = "lg:grid-cols-[minmax(0,1fr)_24rem_10rem] lg:gap-x-6";

export async function ApplicationList({ userId }: { userId: number }) {
    const applications = await listApplications(userId);

    if (applications.length === 0) {
        return (
            <p className="mt-4 border border-rule/40 bg-sheet px-5 py-6 text-graphite">
                No applications yet.{" "}
                <Link href="/applications/new" className="link">Add the first one</Link>.
            </p>
        );
    }

    return (
        <div className="mt-4 border border-rule/40 bg-sheet lg:px-8 lg:pt-6 lg:pb-2">
            <div
                aria-hidden="true"
                className={`hidden border-b-[3px] border-double border-rule pb-3 lg:grid ${columnsClass}`}
            >
                <div className="col-start-2 grid grid-cols-4 text-center text-sm font-semibold">
                    {Object.values(Stage).map((stage, index) => (
                        <p key={stage}>
                            <span className="mr-1.5 font-mono font-normal text-graphite">{index + 1}</span>
                            {stage}
                        </p>
                    ))}
                </div>
            </div>

            <ul className="divide-y divide-rule/30">
                {applications.map((application) => {
                    const link = application.url === null ? null : parseHttpUrl(application.url);

                    return (
                        <li
                            key={application.id}
                            className={`grid px-5 py-4 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-center sm:gap-x-6 lg:px-0 ${columnsClass}`}
                        >
                            <div className="min-w-0">
                                <p className="font-semibold wrap-break-word">{application.title}</p>
                                <p className="text-sm text-graphite wrap-break-word">{application.company}</p>
                                {application.appliedOn && (
                                    <p className="text-sm text-graphite">
                                        Applied on{" "}
                                        <time dateTime={toDayInputValue(application.appliedOn)}>
                                            {formatDay(application.appliedOn)}
                                        </time>
                                    </p>
                                )}
                            </div>
                            <p className="mt-1 flex items-center text-sm text-graphite lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
                                <span className="min-w-28 lg:sr-only lg:min-w-0">
                                    Stage: <span className="font-semibold text-ink">{application.stage}</span>
                                </span>
                                <StageSteps stage={application.stage} />
                            </p>
                            {link && (
                                <p className="mt-1 min-w-0 text-sm lg:col-start-1 lg:row-start-2">
                                    <a
                                        href={link.href}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="link wrap-break-word"
                                    >
                                        {link.hostname}
                                        <svg
                                            aria-hidden="true"
                                            viewBox="0 0 12 12"
                                            className="ml-1 inline-block size-3 align-baseline"
                                        >
                                            <path
                                                d="M4.5 2.5h5v5M9.5 2.5l-7 7"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="1.5"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </svg>
                                        <span className="sr-only">
                                            , job posting for {application.title} at {application.company}, opens in a new tab
                                        </span>
                                    </a>
                                </p>
                            )}
                            <div className="mt-3 flex flex-wrap gap-x-3 sm:col-start-2 sm:row-span-3 sm:row-start-1 sm:mt-0 sm:justify-end lg:col-start-3 lg:row-span-2">
                                <Link
                                    href={`/applications/${application.id}/edit`}
                                    className="focus-ring border border-rule px-3 py-1.5 text-sm font-semibold hover:border-ink"
                                >
                                    Edit
                                    <span className="sr-only"> {application.title} at {application.company}</span>
                                </Link>
                                <DeleteApplicationForm
                                    id={application.id}
                                    title={application.title}
                                    company={application.company}
                                />
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
