import { productRoute } from "@/components/catalogue/routes";
const r = productRoute("producten");
export const generateMetadata = r.generateMetadata;
export default r.Page;
