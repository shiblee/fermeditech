import { categoryRoute } from "@/components/catalogue/routes";
const r = categoryRoute("products");
export const generateMetadata = r.generateMetadata;
export default r.Page;
