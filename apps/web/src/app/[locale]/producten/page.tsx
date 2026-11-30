import { listingRoute } from "@/components/catalogue/routes";
const r = listingRoute("producten");
export const generateMetadata = r.generateMetadata;
export default r.Page;
