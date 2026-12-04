import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "axios";

import { ProductStateType, SingleProductType } from "../../types/product";

import { initialSingleProduct, products_url } from "../../utils/constants";

// ================= Product ID Validation =================

const validateProductId = (id: string) => {
  if (!/^[a-fA-F0-9]{24}$/.test(id)) {
    throw new Error("Invalid product ID.");
  }
};

// ================= Error Handling =================

const getProductError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    switch (error.response?.status) {
      case 400:
        return "Invalid product request.";

      case 401:
        return "Your session has expired. Please log in again.";

      case 403:
        return "You do not have permission to perform this action.";

      case 404:
        return "Product not found.";

      case 429:
        return "Too many requests. Please try again later.";

      default:
        return fallback;
    }
  }

  return fallback;
};

// ================= Fetch Products =================

export const fetchProducts = createAsyncThunk(
  "product/fetchProducts",
  async () => {
    try {
      const res = await axios.get(products_url);

      const products = res.data?.data;

      if (!Array.isArray(products)) {
        throw new Error("Invalid product response.");
      }

      return products as SingleProductType[];
    } catch (error) {
      throw new Error(getProductError(error, "Failed to fetch products."));
    }
  },
);

// ================= Fetch Single Product =================

export const fetchSingleProduct = createAsyncThunk(
  "product/fetchSingleProduct",
  async (id: string) => {
    validateProductId(id);

    try {
      const res = await axios.get(`${products_url}/${id}`);

      const product = res.data?.data?.data ?? res.data?.data;

      if (
        !product ||
        typeof product !== "object" ||
        product._id !== id ||
        !Array.isArray(product.images)
      ) {
        throw new Error("Invalid product response.");
      }

      return product as SingleProductType;
    } catch (error) {
      throw new Error(getProductError(error, "Unable to load product."));
    }
  },
);

// ================= Delete Product =================

export const deleteProduct = createAsyncThunk(
  "product/deleteProduct",
  async (id: string) => {
    validateProductId(id);

    const token = localStorage.getItem("token");

    if (!token) {
      throw new Error("Please log in again.");
    }

    try {
      await axios.delete(`${products_url}/${id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      return id;
    } catch (error) {
      throw new Error(getProductError(error, "Unable to delete product."));
    }
  },
);

// ================= Initial State =================

const initialState: ProductStateType = {
  isSidebarOpen: false,

  products_loading: false,
  products_error: "",

  products: [],
  featured_products: [],

  single_product_loading: false,
  single_product_error: "",

  showModal: false,

  single_product: { ...initialSingleProduct },
};

// ================= Product Slice =================

const productSlice = createSlice({
  name: "product",

  initialState,

  reducers: {
    openSidebar: (state) => {
      state.isSidebarOpen = true;
    },

    closeSidebar: (state) => {
      state.isSidebarOpen = false;
    },

    removeProduct: (state, action) => {
      state.products = state.products.filter(
        (product) => product._id !== action.payload,
      );

      state.featured_products = state.featured_products.filter(
        (product) => product._id !== action.payload,
      );

      if (state.single_product._id === action.payload) {
        state.single_product = {
          ...initialSingleProduct,
        };
      }
    },

    openModal: (state) => {
      state.showModal = true;
    },

    closeModal: (state) => {
      state.showModal = false;
    },
  },

  extraReducers: (builder) => {
    // ================= Fetch Products =================

    builder.addCase(fetchProducts.pending, (state) => {
      state.products_loading = true;
      state.products_error = "";
    });

    builder.addCase(fetchProducts.fulfilled, (state, action) => {
      state.products_loading = false;

      state.products = action.payload;

      state.featured_products = action.payload.filter(
        (product) => product.featured === true,
      );

      state.products_error = "";
    });

    builder.addCase(fetchProducts.rejected, (state, action) => {
      state.products_loading = false;

      state.products_error =
        action.error.message || "Failed to fetch products.";
    });

    // ================= Fetch Single Product =================

    builder.addCase(fetchSingleProduct.pending, (state) => {
      state.single_product_loading = true;
      state.single_product_error = "";

      state.single_product = {
        ...initialSingleProduct,
      };
    });

    builder.addCase(fetchSingleProduct.fulfilled, (state, action) => {
      state.single_product_loading = false;

      state.single_product = action.payload;

      state.single_product_error = "";
    });

    builder.addCase(fetchSingleProduct.rejected, (state, action) => {
      state.single_product_loading = false;

      state.single_product = {
        ...initialSingleProduct,
      };

      state.single_product_error =
        action.error.message || "Unable to load product.";
    });

    // ================= Delete Product =================

    builder.addCase(deleteProduct.fulfilled, (state, action) => {
      state.products = state.products.filter(
        (product) => product._id !== action.payload,
      );

      state.featured_products = state.featured_products.filter(
        (product) => product._id !== action.payload,
      );

      if (state.single_product._id === action.payload) {
        state.single_product = {
          ...initialSingleProduct,
        };
      }

      state.showModal = false;
    });
  },
});

// ================= Exports =================

export const {
  openSidebar,
  closeSidebar,
  removeProduct,
  openModal,
  closeModal,
} = productSlice.actions;

export default productSlice.reducer;
