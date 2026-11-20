export {
  changeProductStatus,
  createProduct,
  updateProduct,
} from "./commands.js";

export { ProductError } from "./errors.js";

export {
  findProductById,
  listProducts,
} from "./queries.js";

export type {
  ChangeProductStatusInput,
  CreateProductInput,
  ListProductsInput,
  Product,
  ProductPage,
  ProductScope,
  ProductTarget,
  UpdateProductInput,
} from "./types.js";
