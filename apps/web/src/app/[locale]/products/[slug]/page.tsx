import { productRoute } from "@/components/catalogue/routes";
const r = productRoute("products");
export const generateMetadata = r.generateMetadata;
export default r.Page;
