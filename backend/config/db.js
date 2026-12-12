const mongoose = require('mongoose');

async function connectDB(uri = process.env.MONGODB_URI) {
  const mongoUri = uri || 'mongodb://127.0.0.1:27017/incident-log-analyzer';

  mongoose.set('strictQuery', true);

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    throw error;
  }
}

module.exports = { connectDB };
