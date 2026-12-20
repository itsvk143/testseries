import { MongoClient } from 'mongodb';

if (!process.env.MONGODB_URI) {
    console.warn('Please add your Mongo URI to .env.local');
}

const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/fallback';
const options = {
    maxPoolSize: 10,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 10000,
    maxIdleTimeMS: 60000,
};

let client;
let clientPromise;

if (!global._mongoClientPromise) {
    client = new MongoClient(uri, options);
    global._mongoClientPromise = client.connect();
}
clientPromise = global._mongoClientPromise;

export default clientPromise;
