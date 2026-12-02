import { createFileRoute } from "@tanstack/react-router";
import { MAIN_STORE_VIEWS, type MainStoreView } from "@/lib/catalog/links";
import { CustomerStore } from "@/components/customer/customer-store";
export const Route = createFileRoute("/tienda/$slug")({
  ssr: false,
  validateSearch: (s:Record<string,unknown>) => ({ vista:MAIN_STORE_VIEWS.includes(s.vista as MainStoreView)?s.vista as MainStoreView:undefined,q:typeof s.q==="string"?s.q:"",sku:typeof s.sku==="string"?s.sku:"" }),
  head: ({ params }) => ({
    meta: [
      { title: params.slug === "ma2" ? "Mi cuenta y tienda · MA²" : "Mi cuenta y tienda · Martgor" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: () => {
    const { slug } = Route.useParams();
    const {vista,q,sku}=Route.useSearch();
    return <CustomerStore key={slug+vista+q+sku} slug={slug} initialView={vista} initialQuery={q} initialSku={sku}/>;
  },
});
