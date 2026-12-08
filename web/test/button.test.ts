import { expect, test } from "bun:test";
import { buttonVariants } from "@/components/ui/button";

// Links styled as buttons get their classes from buttonVariants() directly, without <Button>.
test("an outline link keeps its border instead of the base transparent one", () => {
  const classes = buttonVariants({ variant: "outline" }).split(" ");
  expect(classes).toContain("border-input");
  expect(classes).not.toContain("border-transparent");
});
