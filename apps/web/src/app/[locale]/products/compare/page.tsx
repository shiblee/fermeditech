import { compareRoute } from "@/components/catalogue/routes";
const r = compareRoute("products", "compare");
export const generateMetadata = r.generateMetadata;
export default r.Page;
