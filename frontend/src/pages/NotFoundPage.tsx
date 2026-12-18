import { Link } from "react-router";
import { EmptyState } from "../components/states";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

export function NotFoundPage() {
  useDocumentTitle("Page not found");
  return <EmptyState title="Page not found" action={<Link className="button button-primary" to="/companies">Go to company discovery</Link>}>The address may be mistyped, or the page may have moved.</EmptyState>;
}
