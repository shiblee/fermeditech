import { compareRoute } from "@/components/catalogue/routes";
const r = compareRoute("producten", "vergelijken");
export const generateMetadata = r.generateMetadata;
export default r.Page;
