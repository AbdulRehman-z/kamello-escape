import { useState } from "react";

type Values = Record<string, unknown>;

// In a form, a blank field and a missing value mean the same thing.
const same = (a: unknown, b: unknown) => (a ?? "") === (b ?? "");

export type ConflictChange = {
  field: string;
  // This person changed the same field to something else. The form keeps their value.
  alsoYours: boolean;
};

export type ConflictMerge<T> = {
  // What the form starts with: the latest version, plus every field this person had edited.
  defaults: T;
  // What this person sent when the save lost the race. Undefined until then.
  mine: Values | undefined;
  // Fields the other person changed, once their version is loaded. Undefined until then.
  changes: ConflictChange[] | undefined;
  // Call when a save comes back VERSION_CONFLICT, with the values that were sent.
  keepMine: (sent: Values) => void;
};

// Lets an edit form load someone else's newer version without losing what this person typed.
// Fields they edited keep their value; every other field takes the newer one. The form must be
// keyed on `record.version`, so loading the newer version remounts it with `defaults`.
export function useConflictMerge<T extends Values & { version: number }>(
  record: T,
): ConflictMerge<T> {
  const [lost, setLost] = useState<{ base: T; mine: Values } | null>(null);
  const keepMine = (sent: Values) => {
    // A field the form did not send (undefined) is not an edit.
    const mine = Object.fromEntries(
      Object.entries(sent).filter(([, value]) => value !== undefined),
    );
    setLost({ base: record, mine });
  };
  if (!lost || lost.base.version === record.version) {
    return { defaults: record, mine: lost?.mine, changes: undefined, keepMine };
  }

  const { base, mine } = lost;
  const edited: Values = {};
  const changes: ConflictChange[] = [];
  for (const [field, value] of Object.entries(mine)) {
    const editedHere = !same(value, base[field]);
    if (editedHere) edited[field] = value;
    if (field in record && !same(record[field], base[field])) {
      changes.push({ field, alsoYours: editedHere && !same(value, record[field]) });
    }
  }
  return { defaults: { ...record, ...edited }, mine, changes, keepMine };
}
