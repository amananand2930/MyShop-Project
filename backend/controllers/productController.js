
const mongoose = require("mongoose");
const Product = require("../models/Product");

// Get all products
const getProducts = async (req, res) => {
  try {
    const products = await Product.find().sort({ createdAt: -1 });
    return res.status(200).json(products);
  } catch (error) {
    console.error("Get products error:", error.message);
    return res.status(500).json({ message: "Failed to fetch products." });
  }
};

// Get single product
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid product ID." });
    }

    const product = await Product.findById(id);

    if (!product) {
      return res.status(404).json({ message: "Product not found." });
    }

    return res.status(200).json(product);
  } catch (error) {
    console.error("Get product error:", error.message);
    return res.status(500).json({ message: "Failed to fetch product." });
  }
};

// Validate product fields
const validateProduct = (data, isUpdate = false) => {
  const allowedFields = [
    "name",
    "description",
    "price",
    "image",
    "category",
    "stock",
  ];

  const keys = Object.keys(data);

  if (keys.some((key) => !allowedFields.includes(key))) {
    return "Unexpected product field provided.";
  }

  if (!isUpdate) {
    for (const field of ["name", "description", "price", "category"]) {
      if (data[field] === undefined || data[field] === null || data[field] === "") {
        return `${field} is required.`;
      }
    }
  }

  for (const field of ["name", "description", "category"]) {
    if (data[field] !== undefined) {
      if (typeof data[field] !== "string" || !data[field].trim()) {
        return `${field} must be a non-empty string.`;
      }
    }
  }

  for (const field of ["price", "stock"]) {
    if (data[field] !== undefined) {
      if (
        typeof data[field] !== "number" ||
        !Number.isFinite(data[field]) ||
        data[field] < 0
      ) {
        return `${field} must be a valid non-negative number.`;
      }

      if (field === "stock" && !Number.isInteger(data[field])) {
        return "stock must be a whole number.";
      }
    }
  }

  if (data.image !== undefined && typeof data.image !== "string") {
    return "image must be a string.";
  }

  return null;
};

// Create product
const createProduct = async (req, res) => {
  try {
    const validationError = validateProduct(req.body);

    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const product = await Product.create({
      name: req.body.name.trim(),
      description: req.body.description.trim(),
      price: req.body.price,
      image: req.body.image || "",
      category: req.body.category.trim(),
      stock: req.body.stock === undefined ? 0 : req.body.stock,
    });

    return res.status(201).json({
      message: "Product created successfully.",
      product,
    });
  } catch (error) {
    console.error("Create product error:", error.message);
    return res.status(400).json({ message: "Could not create product." });
  }
};

// Update product
const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid product ID." });
    }

    const validationError = validateProduct(req.body, true);

    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    if (Object.keys(req.body).length === 0) {
      return res.status(400).json({ message: "No fields provided to update." });
    }

    const updates = { ...req.body };

    for (const field of ["name", "description", "category"]) {
      if (updates[field] !== undefined) {
        updates[field] = updates[field].trim();
      }
    }

    const product = await Product.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    });

    if (!product) {
      return res.status(404).json({ message: "Product not found." });
    }

    return res.status(200).json({
      message: "Product updated successfully.",
      product,
    });
  } catch (error) {
    console.error("Update product error:", error.message);
    return res.status(400).json({ message: "Could not update product." });
  }
};

// Delete product
const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid product ID." });
    }

    const product = await Product.findByIdAndDelete(id);

    if (!product) {
      return res.status(404).json({ message: "Product not found." });
    }

    return res.status(200).json({
      message: "Product deleted successfully.",
    });
  } catch (error) {
    console.error("Delete product error:", error.message);
    return res.status(500).json({ message: "Failed to delete product." });
  }
};

module.exports = {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
