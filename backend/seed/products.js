
const mongoose = require("mongoose");
require("dotenv").config();
const Product = require("../models/Product");

const products = [
  ["Wireless Headphones", "Good quality headphones", 1499, "Electronics", 10, "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600"],
  ["Smart Watch", "Smart watch for daily use", 1999, "Electronics", 15, "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600"],
  ["Bluetooth Speaker", "Portable Bluetooth speaker", 1299, "Electronics", 12, "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=600"],
  ["Mechanical Keyboard", "Keyboard for work and gaming", 2499, "Electronics", 8, "https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600"],
  ["Wireless Mouse", "Comfortable wireless mouse", 699, "Electronics", 20, "https://images.unsplash.com/photo-1527814050087-3793815479db?w=600"],
  ["Cotton T-Shirt", "Everyday cotton T-shirt", 499, "Fashion", 25, "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=600"],
  ["Blue Jeans", "Classic blue denim jeans", 1199, "Fashion", 14, "https://images.unsplash.com/photo-1542272604-787c3835535d?w=600"],
  ["Running Shoes", "Lightweight running shoes", 2499, "Fashion", 9, "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600"],
  ["Casual Hoodie", "Soft casual hoodie", 1299, "Fashion", 11, "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600"],
  ["Denim Jacket", "Everyday denim jacket", 1899, "Fashion", 7, "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600"],
  ["Water Bottle", "Reusable water bottle", 399, "Home & Kitchen", 30, "https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=600"],
  ["Coffee Mug", "Ceramic coffee mug", 299, "Home & Kitchen", 22, "https://images.unsplash.com/photo-1577937927133-66ef06acdf18?w=600"],
  ["Table Lamp", "Modern desk lamp", 999, "Home & Kitchen", 8, "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=600"],
  ["Storage Box", "Useful home storage box", 549, "Home & Kitchen", 16, "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=600"],
  ["Frying Pan", "Non-stick frying pan", 899, "Home & Kitchen", 10, "https://images.unsplash.com/photo-1590794056226-79ef3a8147e1?w=600"],
  ["Travel Backpack", "Spacious travel backpack", 999, "Accessories", 13, "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600"],
  ["Leather Wallet", "Compact everyday wallet", 599, "Accessories", 18, "https://images.unsplash.com/photo-1627123424574-724758594e93?w=600"],
  ["Sunglasses", "Classic sunglasses", 799, "Accessories", 12, "https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=600"],
  ["Baseball Cap", "Adjustable everyday cap", 349, "Accessories", 20, "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=600"],
  ["Classic Wrist Watch", "Classic wrist watch", 1599, "Accessories", 6, "https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=600"]
];

async function seedProducts() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected");

    for (const [name, description, price, category, stock, image] of products) {
      await Product.updateOne(
        { name },
        {
          $set: { description, price, category, stock, image },
          $setOnInsert: { name }
        },
        { upsert: true, runValidators: true }
      );
    }

    console.log("Success! 20 sample products are ready.");
  } catch (error) {
    console.error("Seed error:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedProducts();
