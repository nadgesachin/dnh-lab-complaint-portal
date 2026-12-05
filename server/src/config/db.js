const mongoose = require('mongoose');
const env = require('./env');

module.exports = async function connectDB() {
  mongoose.set('strictQuery', true);
  mongoose.set('bufferCommands', false);
  if (!env.MONGO_URI) {
    console.warn('MongoDB not connected — running in offline mode');
    return false;
  }
  try {
    await mongoose.connect(env.MONGO_URI, { dbName: env.DB_NAME, serverSelectionTimeoutMS: 3000, maxPoolSize: 20 });
    mongoose.connection.on('error', (e) => console.error('MongoDB error:', e.message));
    mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
    console.log('MongoDB connected');
    return true;
  } catch (err) {
    console.warn('MongoDB not connected — some features may not work:', err.message);
    return false;
  }
};
