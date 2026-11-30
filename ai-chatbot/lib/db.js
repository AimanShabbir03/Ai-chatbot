import mongoose from 'mongoose';

// The connection promise is stored on the mongoose instance itself, so it is
// reused across hot reloads and never mixed between two copies of mongoose.
export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  if (!mongoose.__chatbotConn) {
    mongoose.__chatbotConn = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 8000 })
      .catch((err) => {
        mongoose.__chatbotConn = null;
        throw err;
      });
  }
  return mongoose.__chatbotConn;
}
