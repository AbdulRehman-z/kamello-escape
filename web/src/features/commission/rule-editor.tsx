import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SearchXIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { ErrorState } from "@/components/query-states";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, isGone, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { appliesToText } from "./labels";
import {
  type CommissionRule,
  commissionRuleQuery,
  type RuleLevel,
  refreshCommission,
} from "./queries";
import { parseTerms, RuleTermsFields, termsInput } from "./rule-terms-fields";

type RuleEditorProps = { ruleId: string; onClose: () => void };

// A26's editor beside the rules table (stacked below it on narrow screens).
export function RuleEditor({ ruleId, onClose }: RuleEditorProps) {
  const query = useQuery(commissionRuleQuery(ruleId));
  if (query.isPending) {
    return (
      <Card className="h-fit" role="status">
        <span className="sr-only">Loading the rule</span>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-48" />
        </CardContent>
      </Card>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <Card className="h-fit">
        <ErrorState
          error={query.error}
          title="This rule didn't load"
          onRetry={() => query.refetch()}
          notFound={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchXIcon />
                </EmptyMedia>
                <EmptyTitle>This rule no longer exists</EmptyTitle>
                <EmptyDescription>It may have been archived. Choose another rule.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
              </EmptyContent>
            </Empty>
          }
        />
      </Card>
    );
  }
  // A new version, after a save or "Load their changes", starts the form from the saved terms.
  return (
    <RuleEditorForm
      key={query.data.version}
      rule={query.data}
      onClose={onClose}
      onReload={() => query.refetch()}
    />
  );
}

type RuleEditorFormProps = {
  rule: CommissionRule;
  onClose: () => void;
  onReload: () => void;
};

function RuleEditorForm({ rule, onClose, onReload }: RuleEditorFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [input, setInput] = useState(() => termsInput(rule.terms, rule.hostAgency?.id ?? null));
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  // Keyboard and screen reader users land in the editor they just opened.
  useEffect(() => headingRef.current?.focus(), []);
  const mutation = useMutation({
    mutationFn: async () => {
      const { body, problems } = parseTerms(input);
      if (Object.keys(problems).length > 0) throw validationError(problems);
      return readJson(
        client["commission-rules"][":id"].$patch({
          param: { id: rule.id },
          json: { ...body, version: rule.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshCommission(queryClient);
      toast.add({ type: "success", title: "Rule saved. It applies to new commission records." });
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);

  return (
    <Card className="h-fit" role="region" aria-labelledby="rule-editor-title">
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (saving.current) return;
          saving.current = true;
          mutation.mutate();
        }}
      >
        <CardHeader>
          <CardTitle>
            <h2 id="rule-editor-title" ref={headingRef} tabIndex={-1} className="outline-none">
              {appliesToText(rule)}
            </h2>
          </CardTitle>
          <CardDescription>
            Changes apply to new commission records only. Existing ones keep their rule.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <FormAlert error={mutation.error} conflict={{ subject: "rule", onReload }} />
          <RuleTermsFields
            idPrefix="edit-rule"
            value={input}
            onChange={setInput}
            error={error}
            currentAgency={rule.hostAgency}
          />
        </CardContent>
        <CardFooter className="flex-wrap justify-between gap-2 border-t">
          <ArchiveRuleButton rule={rule} onArchived={onClose} />
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Spinner data-icon="inline-start" />}
              Save rule
            </Button>
          </div>
        </CardFooter>
      </form>
    </Card>
  );
}

// What new records use once this rule is gone.
const fallbackText: Record<RuleLevel, string> = {
  booking: "This booking goes back to its supplier's rule.",
  supplier: "This supplier goes back to the default rule.",
  default: "Suppliers without a rule of their own have no rule until you add a new default.",
};

function ArchiveRuleButton({ rule, onArchived }: { rule: CommissionRule; onArchived: () => void }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () =>
      expectOk(client["commission-rules"][":id"].archive.$post({ param: { id: rule.id } })),
    onSuccess: async () => {
      await refreshCommission(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Rule archived." });
      onArchived();
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The rule wasn't archived", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button type="button" variant="outline" />}>
        Archive rule
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive the rule for {appliesToText(rule)}?</AlertDialogTitle>
          <AlertDialogDescription>
            {fallbackText[rule.level]} Existing commission records keep their numbers.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={archive.isPending}
            onClick={() => archive.mutate()}
          >
            {archive.isPending && <Spinner data-icon="inline-start" />}
            Archive rule
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
