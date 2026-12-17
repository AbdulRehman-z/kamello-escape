import { CopyButton } from "@/components/copy-button";

// The public request form (C22), for staff to share. A28 and A29 offer it.
export function CopyFormLink() {
  return (
    <CopyButton
      text={`${window.location.origin}/transfer`}
      label="Copy public form link"
      copiedMessage="Form link copied."
    />
  );
}
