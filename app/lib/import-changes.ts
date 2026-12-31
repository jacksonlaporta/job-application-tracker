import type { ListedImport } from "./listed-import";

function describeState(listed: ListedImport): string[] {
  switch (listed.state) {
    case "In progress":
      return [];
    case "Finished":
      return [`The import of ${listed.name} is finished: ${listed.count}.`];
    case "Refused":
      return [`The import of ${listed.name} was refused. The list links to its reasons.`];
    case "Not finished":
      return [`The import of ${listed.name} did not finish. Upload the file again.`];
  }
}

export function describeChanges(previous: ListedImport[], current: ListedImport[]): string {
  const previousStates = new Map(previous.map(({ id, state }) => [id, state]));

  return current
    .filter(({ id, state }) => state !== previousStates.get(id))
    .flatMap(describeState)
    .join(" ");
}
