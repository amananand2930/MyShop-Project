
require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");

const createAdmin = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const adminEmail = "admin@myshop.com";
    const adminPassword = "AmanAnand@2005";

    let admin = await User.findOne({ email: adminEmail });

    if (admin) {
      admin.role = "admin";
      admin.password = await bcrypt.hash(adminPassword, 10);
      await admin.save();

      console.log("Existing account updated to admin.");
    } else {
      const hashedPassword = await bcrypt.hash(adminPassword, 10);

      admin = await User.create({
        name: "MyShop Admin",
        email: adminEmail,
        password: hashedPassword,
        role: "admin",
      });

      console.log("Admin account created successfully.");
    }

    console.log("Admin Email:", adminEmail);
    console.log("Admin Password:", adminPassword);

  } catch (error) {
    console.error("Admin creation failed:", error.message);
  } finally {
    await mongoose.connection.close();
  }
};

createAdmin();
