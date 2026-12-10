const stages = [
    { number: 1, name: "Saved" },
    { number: 2, name: "Applied" },
    { number: 3, name: "Interview" },
    { number: 4, name: "Closed" },
] as const;

type StageName = (typeof stages)[number]["name"];

type SampleApplication = {
    title: string;
    company: string;
    stage: StageName;
};

const samples: SampleApplication[] = [
    { title: "Backend engineer", company: "Tollbridge Freight", stage: "Applied" },
    { title: "Product designer", company: "Quillmoor Health", stage: "Interview" },
    { title: "Data analyst", company: "Brackenfield Rail", stage: "Saved" },
    { title: "Site reliability engineer", company: "Oxlade Energy", stage: "Applied" },
    { title: "Frontend developer", company: "Fernley Maps", stage: "Closed" },
];

const trackClasses = [
    "before:left-1/2 before:right-0",
    "before:inset-x-0",
    "before:inset-x-0",
    "before:left-0 before:right-1/2",
];

export default function StagePreview() {
    return (
        <div className="border border-rule/40 bg-sheet px-3 py-5 sm:px-8 sm:py-7">
            <table className="w-full table-fixed">
                <caption className="mb-5 text-left text-sm text-graphite">
                    Sample applications. The companies are invented.
                    <span
                        aria-hidden="true"
                        className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-ink md:hidden"
                    >
                        {stages.map((stage) => (
                            <span key={stage.name}>
                                <span className="font-mono text-graphite">{stage.number}</span>{" "}
                                {stage.name}
                            </span>
                        ))}
                    </span>
                </caption>

                <colgroup>
                    <col />
                    {stages.map((stage) => (
                        <col key={stage.name} className="w-9 md:w-24 lg:w-32" />
                    ))}
                </colgroup>

                <thead>
                    <tr className="border-b-[3px] border-double border-rule">
                        <th scope="col" className="pb-3 text-left">
                            <span className="sr-only">Application</span>
                        </th>
                        {stages.map((stage) => (
                            <th
                                key={stage.name}
                                scope="col"
                                className="pb-3 text-center text-sm font-semibold"
                            >
                                <span className="font-mono font-normal text-graphite">
                                    {stage.number}
                                </span>
                                <span className="sr-only md:not-sr-only md:ml-1.5">
                                    {stage.name}
                                </span>
                            </th>
                        ))}
                    </tr>
                </thead>

                <tbody>
                    {samples.map((sample) => (
                        <tr key={sample.title} className="border-b border-rule/30 last:border-b-0">
                            <th scope="row" className="py-3.5 pr-3 text-left font-normal">
                                <span className="block font-semibold">{sample.title}</span>
                                <span className="block text-sm text-graphite">{sample.company}</span>
                            </th>
                            {stages.map((stage, index) => (
                                <td key={stage.name} className="p-0">
                                    <div
                                        className={`relative flex items-center justify-center py-2 before:absolute before:top-1/2 before:h-px before:bg-rule/70 ${trackClasses[index]}`}
                                    >
                                        {stage.name === sample.stage ? (
                                            <>
                                                <span
                                                    aria-hidden="true"
                                                    className="relative size-4 rounded-full bg-mark ring-4 ring-sheet"
                                                />
                                                <span className="sr-only">Current stage</span>
                                            </>
                                        ) : (
                                            <span
                                                aria-hidden="true"
                                                className="relative size-2.5 rounded-full border-2 border-rule bg-sheet"
                                            />
                                        )}
                                    </div>
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
