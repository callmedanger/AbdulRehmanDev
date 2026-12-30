import { MongoClient } from 'mongodb'

const globalForMongo = globalThis

/**
 * Returns a cached MongoDB database handle for Vercel serverless functions,
 * or null if MONGODB_URI is not configured yet.
 */
export async function getDb() {
  const uri = process.env.MONGODB_URI
  if (!uri) return null

  const dbName = process.env.MONGODB_DB || 'portfolio_analytics'

  if (!globalForMongo.__portfolioMongoPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
    })
    globalForMongo.__portfolioMongoPromise = client.connect().then(async (connected) => {
      const db = connected.db(dbName)
      try {
        const sessions = db.collection('sessions')
        await Promise.all([
          sessions.createIndex({ sessionId: 1 }, { unique: true }),
          sessions.createIndex({ accessedAt: -1 }),
          sessions.createIndex({ visitorId: 1 }),
          sessions.createIndex({ lastSeenAt: -1 }),
        ])
      } catch {
        // Index creation errors should not block tracking writes
      }
      return connected
    }).catch((err) => {
      globalForMongo.__portfolioMongoPromise = null
      throw err
    })
  }

  const client = await globalForMongo.__portfolioMongoPromise
  return client.db(dbName)
}
