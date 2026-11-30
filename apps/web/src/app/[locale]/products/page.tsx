import { listingRoute } from "@/components/catalogue/routes";
const r = listingRoute("products");
export const generateMetadata = r.generateMetadata;
export default r.Page;
