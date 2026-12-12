"use client";

import { Fragment, useLayoutEffect, useState, type ReactNode } from "react";

export default function ResetWhenHidden({ children }: { children: ReactNode }) {
    const [visit, setVisit] = useState(0);

    useLayoutEffect(() => {
        return () => setVisit((current) => current + 1);
    }, []);

    return <Fragment key={visit}>{children}</Fragment>;
}
