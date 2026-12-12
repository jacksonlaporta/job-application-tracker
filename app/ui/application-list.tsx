import Link from "next/link";
import DeleteApplicationForm from "./delete-form";
import { listApplications } from "@/app/lib/applications";
import { parseHttpUrl } from "@/app/lib/http-url";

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
        <ul className="mt-4 divide-y divide-rule/30 border border-rule/40 bg-sheet">
            {applications.map((application) => {
                const link = application.url === null ? null : parseHttpUrl(application.url);

                return (
                    <li
                        key={application.id}
                        className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6"
                    >
                        <div className="min-w-0">
                            <p className="font-semibold wrap-break-word">{application.title}</p>
                            <p className="text-sm text-graphite wrap-break-word">{application.company}</p>
                            <p className="mt-1 text-sm text-graphite">
                                Stage: <span className="font-semibold text-ink">{application.stage}</span>
                            </p>
                            {link && (
                                <p className="mt-1 text-sm">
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
                        </div>
                        <div className="flex items-start gap-x-3">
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
    );
}
