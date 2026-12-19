import { Suspense } from "react";
import McpAuthorize from "@/components/auth/McpAuthorize";

export const metadata = {
  title: "Authorize access — AnswerFlow",
};

export default function McpAuthorizePage() {
  return (
    <Suspense>
      <McpAuthorize />
    </Suspense>
  );
}
