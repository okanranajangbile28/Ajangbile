import CreateProductPage from "../../../../pages/CreateProductPage";
import type { SingleProductType } from "../../../../types/product";

interface AdminProductFormProps {
  type: "detail" | "create";
  product?: SingleProductType;
}

const AdminProductForm: React.FC<AdminProductFormProps> = () => {
  return <CreateProductPage />;
};

export default AdminProductForm;
