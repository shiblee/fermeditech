const mongoose = require("mongoose");

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
    console.log(`MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    // DB na mile tab bhi server chalta rahe; DB wale routes tab tak kaam nahi karenge
    console.warn(`MongoDB not connected: ${error.message}`);
  }
};

module.exports = connectDB;
