import IORedis from "ioredis";

const globalForRedis = globalThis as unknown as {
  redisConnection: IORedis | undefined;
};

export function getRedisConnectionOptions() {
  const url = process.env.REDIS_URL || "redis://localhost:6379";
  return {
    url,
    maxRetriesPerRequest: null as null,
    enableReadyCheck: false,
  };
}

export function getRedisClient(): IORedis {
  if (!globalForRedis.redisConnection) {
    const url = process.env.REDIS_URL || "redis://localhost:6379";
    globalForRedis.redisConnection = new IORedis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    });
  }
  return globalForRedis.redisConnection;
}

const globalForProducerRedis = globalThis as unknown as {
  producerRedisConnection: IORedis | undefined;
};

/**
 * Fail-fast Redis client for API route Queue producers so UI requests
 * don't hang if Redis is offline during local testing.
 */
export function getProducerRedisClient(): IORedis {
  if (!globalForProducerRedis.producerRedisConnection) {
    const url = process.env.REDIS_URL || "redis://localhost:6379";
    globalForProducerRedis.producerRedisConnection = new IORedis(url, {
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      enableOfflineQueue: false,
      enableReadyCheck: false,
      lazyConnect: true,
      retryStrategy: () => null,
    });
    globalForProducerRedis.producerRedisConnection.on("error", () => {
      // Handled gracefully by API route try/catch
    });
  }
  return globalForProducerRedis.producerRedisConnection;
}
