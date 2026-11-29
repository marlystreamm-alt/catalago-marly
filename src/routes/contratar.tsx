import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/contratar")({
  beforeLoad: () => { throw redirect({ to: "/" }); },
});
